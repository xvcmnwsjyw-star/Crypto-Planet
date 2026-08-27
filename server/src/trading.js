import { Router } from 'express';
import { Order, Pair, WalletTx, Balance, Alert, Fee, Notification } from './models.js';
import {
  ah, ok, bad, notFound, forbidden, requireAuth, requireRole, listPaged,
  credit, debit, getBalance, round, audit,
} from './lib.js';
import { getPrice } from './market.js';

export const tradeRouter = Router();
tradeRouter.use(requireAuth);

/** Viewers may read everything here but never mutate. */
const traderOnly = requireRole('trader', 'admin');

async function feeBps(kind) {
  const tier = await Fee.findOne({ tier: 'VIP0', active: true });
  if (!tier) return kind === 'instant' ? 50 : 15;
  return kind === 'instant' ? tier.instantBps : tier.takerBps;
}

async function loadPair(symbol) {
  const pair = await Pair.findOne({ symbol: String(symbol || '').toUpperCase() });
  if (!pair) throw notFound('Trading pair not found');
  if (pair.status !== 'trading') throw bad(`${pair.symbol} is halted`);
  return pair;
}

/* ===================================== TRD-TRD01 buy / TRD-TRD02 sell */
tradeRouter.post(
  '/orders',
  traderOnly,
  ah(async (req, res) => {
    const { pair: symbol, side, type = 'market', quantity, price, kind = 'spot' } = req.body || {};
    if (!['buy', 'sell'].includes(side)) throw bad("side must be 'buy' or 'sell'");
    if (!['market', 'limit'].includes(type)) throw bad("type must be 'market' or 'limit'");
    const qty = Number(quantity);
    if (!qty || qty <= 0) throw bad('quantity must be greater than 0');

    const pair = await loadPair(symbol);
    const mark = getPrice(pair.symbol) || pair.price;
    const limitPrice = type === 'limit' ? Number(price) : null;
    if (type === 'limit' && (!limitPrice || limitPrice <= 0)) throw bad('limit orders require a price');

    const execPrice = type === 'market' ? mark : limitPrice;
    const notional = round(qty * execPrice, 8);
    if (notional < pair.minNotional) throw bad(`Order value must be at least ${pair.minNotional} ${pair.quote}`);

    const bps = await feeBps(kind);
    const fee = round((notional * bps) / 10000, 8);

    // A limit order that is not immediately executable rests as `open`
    const immediate =
      type === 'market' ||
      (side === 'buy' && limitPrice >= mark) ||
      (side === 'sell' && limitPrice <= mark);

    // Lock funds up front
    if (side === 'buy') await debit(req.user._id, pair.quote, round(notional + fee, 8));
    else await debit(req.user._id, pair.base, qty);

    const order = await Order.create({
      user: req.user._id,
      pair: pair.symbol,
      side,
      type,
      kind,
      price: limitPrice || undefined,
      quantity: qty,
      fee,
      feeAsset: pair.quote,
      total: notional,
      status: immediate ? 'filled' : 'open',
      filledQuantity: immediate ? qty : 0,
      avgFillPrice: immediate ? execPrice : undefined,
    });

    if (immediate) {
      if (side === 'buy') await credit(req.user._id, pair.base, qty);
      else await credit(req.user._id, pair.quote, round(notional - fee, 8));

      await WalletTx.create({
        user: req.user._id,
        type: 'trade',
        asset: side === 'buy' ? pair.base : pair.quote,
        amount: side === 'buy' ? qty : round(notional - fee, 8),
        fee,
        status: 'completed',
        method: 'internal',
        reference: `${side.toUpperCase()} ${pair.symbol} @ ${execPrice}`,
        order: order._id,
      });
      await Notification.create({
        user: req.user._id,
        title: `${side === 'buy' ? 'Bought' : 'Sold'} ${qty} ${pair.base}`,
        body: `Filled at ${execPrice} ${pair.quote}. Fee ${fee} ${pair.quote}.`,
        level: 'success',
      });
    } else {
      // funds stay locked while the order rests
      const b = await getBalance(req.user._id, side === 'buy' ? pair.quote : pair.base);
      b.locked = round(b.locked + (side === 'buy' ? notional + fee : qty), 8);
      await b.save();
    }

    await audit(req, 'order.create', order._id, { pair: pair.symbol, side, type, qty });
    ok(res.status(201), order);
  })
);

/* ============================================== TRD-TRD03 swap / exchange */
tradeRouter.post(
  '/swap',
  traderOnly,
  ah(async (req, res) => {
    const { fromAsset, toAsset, fromAmount } = req.body || {};
    const from = String(fromAsset || '').toUpperCase();
    const to = String(toAsset || '').toUpperCase();
    const amount = Number(fromAmount);
    if (!from || !to) throw bad('fromAsset and toAsset are required');
    if (from === to) throw bad('Cannot swap an asset into itself');
    if (!amount || amount <= 0) throw bad('fromAmount must be greater than 0');

    const rate = await crossRate(from, to);
    const bps = await feeBps('instant');
    const gross = round(amount * rate, 8);
    const fee = round((gross * bps) / 10000, 8);
    const net = round(gross - fee, 8);

    await debit(req.user._id, from, amount);
    await credit(req.user._id, to, net);

    const order = await Order.create({
      user: req.user._id,
      pair: `${from}${to}`,
      side: 'sell',
      type: 'market',
      kind: 'swap',
      quantity: amount,
      filledQuantity: amount,
      avgFillPrice: rate,
      status: 'filled',
      fee,
      feeAsset: to,
      total: gross,
      fromAsset: from,
      toAsset: to,
      fromAmount: amount,
      toAmount: net,
      rate,
    });

    await WalletTx.create({
      user: req.user._id,
      type: 'trade',
      asset: to,
      amount: net,
      fee,
      status: 'completed',
      method: 'internal',
      reference: `SWAP ${amount} ${from} -> ${net} ${to}`,
      order: order._id,
    });

    await audit(req, 'order.swap', order._id, { from, to, amount, rate });
    ok(res.status(201), order);
  })
);

/** USD-pivoted cross rate, so any listed asset can swap into any other. */
async function crossRate(from, to) {
  const usd = async (asset) => {
    if (['USDT', 'USDC', 'USD'].includes(asset)) return 1;
    const direct = getPrice(`${asset}USDT`);
    if (direct) return direct;
    const pair = await Pair.findOne({ base: asset, quote: 'USDT' });
    if (pair) return pair.price;
    throw bad(`No USD market for ${asset}`);
  };
  const [fromUsd, toUsd] = await Promise.all([usd(from), usd(to)]);
  return round(fromUsd / toUsd, 8);
}

tradeRouter.get(
  '/swap/quote',
  ah(async (req, res) => {
    const from = String(req.query.fromAsset || '').toUpperCase();
    const to = String(req.query.toAsset || '').toUpperCase();
    const amount = Number(req.query.fromAmount || 1);
    const rate = await crossRate(from, to);
    const bps = await feeBps('instant');
    const gross = round(amount * rate, 8);
    const fee = round((gross * bps) / 10000, 8);
    ok(res, { fromAsset: from, toAsset: to, fromAmount: amount, rate, gross, fee, feeBps: bps, toAmount: round(gross - fee, 8) });
  })
);

/* ======================================================= TRD-TRD04 cancel */
tradeRouter.delete(
  '/orders/:id',
  traderOnly,
  ah(async (req, res) => {
    const order = await Order.findById(req.params.id);
    if (!order) throw notFound('Order not found');
    if (String(order.user) !== String(req.user._id) && req.user.role !== 'admin') throw forbidden();
    if (!['open', 'partially_filled'].includes(order.status)) throw bad(`Cannot cancel an order that is ${order.status}`);

    const pair = await Pair.findOne({ symbol: order.pair });
    const asset = order.side === 'buy' ? pair.quote : pair.base;
    const amount = order.side === 'buy' ? round(order.total + order.fee, 8) : order.quantity;

    const b = await getBalance(order.user, asset);
    b.locked = round(Math.max(0, b.locked - amount), 8);
    b.available = round(b.available + amount, 8);
    await b.save();

    order.status = 'cancelled';
    await order.save();
    await audit(req, 'order.cancel', order._id);
    ok(res, order);
  })
);

/* ================================== TRD-TRD05 history (screens 12/13/14) */
tradeRouter.get(
  '/orders',
  ah(async (req, res) => {
    const filter = { user: req.user._id };
    if (req.query.status) filter.status = req.query.status;
    if (req.query.pair) filter.pair = String(req.query.pair).toUpperCase();
    if (req.query.side) filter.side = req.query.side;
    if (req.query.kind) filter.kind = req.query.kind;
    if (req.query.from || req.query.to) {
      filter.createdAt = {};
      if (req.query.from) filter.createdAt.$gte = new Date(req.query.from);
      if (req.query.to) filter.createdAt.$lte = new Date(req.query.to);
    }
    const { items, meta } = await listPaged(Order, filter, req.query);
    ok(res, items, meta);
  })
);

tradeRouter.get(
  '/orders/open',
  ah(async (req, res) => {
    const items = await Order.find({ user: req.user._id, status: { $in: ['open', 'partially_filled'] } }).sort({
      createdAt: -1,
    });
    ok(res, items);
  })
);

/* ======================================= TRD-ASST01 portfolio (screen 07) */
tradeRouter.get(
  '/portfolio',
  ah(async (req, res) => {
    const balances = await Balance.find({ user: req.user._id }).lean();
    const pairs = await Pair.find().lean();
    const priceOf = (asset) => {
      if (['USDT', 'USDC', 'USD'].includes(asset)) return 1;
      return getPrice(`${asset}USDT`) || pairs.find((p) => p.base === asset && p.quote === 'USDT')?.price || 0;
    };

    const holdings = balances
      .map((b) => {
        const price = priceOf(b.asset);
        const total = round(b.available + b.locked, 8);
        return { asset: b.asset, available: b.available, locked: b.locked, total, price, valueUsd: round(total * price, 2) };
      })
      .filter((h) => h.total > 0)
      .sort((a, b) => b.valueUsd - a.valueUsd);

    const totalValueUsd = round(holdings.reduce((s, h) => s + h.valueUsd, 0), 2);
    const withAllocation = holdings.map((h) => ({
      ...h,
      allocation: totalValueUsd ? round((h.valueUsd / totalValueUsd) * 100, 2) : 0,
    }));

    const [orderCount, filled] = await Promise.all([
      Order.countDocuments({ user: req.user._id }),
      Order.countDocuments({ user: req.user._id, status: 'filled' }),
    ]);

    ok(res, { totalValueUsd, holdings: withAllocation, stats: { orders: orderCount, filled } });
  })
);

/* ============================================= watchlist (screen 06) */
tradeRouter.get(
  '/watchlist',
  ah(async (req, res) => {
    const symbols = req.user.watchlist || [];
    const pairs = await Pair.find({ symbol: { $in: symbols } }).lean();
    ok(res, pairs.map((p) => ({ ...p, price: getPrice(p.symbol) || p.price })));
  })
);

tradeRouter.post(
  '/watchlist',
  ah(async (req, res) => {
    const symbol = String(req.body?.symbol || '').toUpperCase();
    await loadPair(symbol);
    if (!req.user.watchlist.includes(symbol)) req.user.watchlist.push(symbol);
    await req.user.save();
    ok(res, req.user.watchlist);
  })
);

tradeRouter.delete(
  '/watchlist/:symbol',
  ah(async (req, res) => {
    const symbol = req.params.symbol.toUpperCase();
    req.user.watchlist = req.user.watchlist.filter((s) => s !== symbol);
    await req.user.save();
    ok(res, req.user.watchlist);
  })
);

/* ============================ TRD-ALRT01 / VWR-ALRT01 price alerts (26) */
export const alertRouter = Router();
alertRouter.use(requireAuth);

alertRouter.get(
  '/',
  ah(async (req, res) => {
    const filter = { user: req.user._id };
    if (req.query.status) filter.status = req.query.status;
    const { items, meta } = await listPaged(Alert, filter, req.query);
    ok(res, items, meta);
  })
);

alertRouter.post(
  '/',
  ah(async (req, res) => {
    const { pair, direction, targetPrice, repeat = false } = req.body || {};
    const symbol = String(pair || '').toUpperCase();
    const found = await Pair.findOne({ symbol });
    if (!found) throw notFound('Trading pair not found');
    if (!['above', 'below'].includes(direction)) throw bad("direction must be 'above' or 'below'");
    const target = Number(targetPrice);
    if (!target || target <= 0) throw bad('targetPrice must be greater than 0');

    const alert = await Alert.create({ user: req.user._id, pair: symbol, direction, targetPrice: target, repeat: !!repeat });
    ok(res.status(201), alert);
  })
);

alertRouter.patch(
  '/:id',
  ah(async (req, res) => {
    const alert = await Alert.findOne({ _id: req.params.id, user: req.user._id });
    if (!alert) throw notFound('Alert not found');
    for (const key of ['direction', 'targetPrice', 'repeat', 'status']) {
      if (req.body[key] !== undefined) alert[key] = req.body[key];
    }
    await alert.save();
    ok(res, alert);
  })
);

alertRouter.delete(
  '/:id',
  ah(async (req, res) => {
    const alert = await Alert.findOneAndDelete({ _id: req.params.id, user: req.user._id });
    if (!alert) throw notFound('Alert not found');
    ok(res, { deleted: true });
  })
);
