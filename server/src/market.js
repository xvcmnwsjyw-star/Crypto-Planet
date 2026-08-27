import { Router } from 'express';
import { Pair, Candle, Alert, Notification, Asset } from './models.js';
import { ah, ok, notFound, round, listPaged } from './lib.js';

/* ============================================================ price feed
 * Deterministic-ish random walk so the whole app has live data with no
 * external market-data provider. Every tick updates pairs, folds into the
 * current 1m candle, and fires matching price alerts.
 * ---------------------------------------------------------------------- */

const TICK_MS = Number(process.env.TICK_MS || 3000);
const subscribers = new Set();
let timer = null;
let ticker = {}; // symbol -> { price, change24h, high24h, low24h, volume24h, open24h }

export const getTicker = () => ticker;
export const getPrice = (symbol) => ticker[symbol]?.price ?? null;

function drift(price) {
  // ~0.35% std-dev per tick, mean-reverting enough to stay realistic
  const shock = (Math.random() - 0.5) * 0.007;
  const next = price * (1 + shock);
  return round(next, next > 100 ? 2 : next > 1 ? 4 : 6);
}

async function tick() {
  const pairs = await Pair.find({ status: 'trading' });
  const now = new Date();
  const minute = new Date(Math.floor(now.getTime() / 60000) * 60000);
  const bulkPairs = [];
  const bulkCandles = [];

  for (const p of pairs) {
    const price = drift(p.price);
    const open24h = p.open24h || price;
    const high24h = Math.max(p.high24h || price, price);
    const low24h = Math.min(p.low24h || price, price);
    const volume24h = round((p.volume24h || 0) + Math.random() * (price > 1000 ? 3 : 900), 4);
    const change24h = round(((price - open24h) / open24h) * 100, 2);

    bulkPairs.push({
      updateOne: {
        filter: { _id: p._id },
        update: { $set: { price, high24h, low24h, change24h, volume24h } },
      },
    });

    bulkCandles.push({
      updateOne: {
        filter: { pair: p.symbol, interval: '1m', openTime: minute },
        update: {
          $setOnInsert: { open: price },
          $max: { high: price },
          $min: { low: price },
          $set: { close: price },
          $inc: { volume: round(Math.random() * 5, 4) },
        },
        upsert: true,
      },
    });

    ticker[p.symbol] = { symbol: p.symbol, base: p.base, quote: p.quote, price, open24h, high24h, low24h, change24h, volume24h };
  }

  if (bulkPairs.length) await Pair.bulkWrite(bulkPairs);
  if (bulkCandles.length) await Candle.bulkWrite(bulkCandles);

  await fireAlerts();
  broadcast({ type: 'ticker', at: now.toISOString(), data: Object.values(ticker) });
}

async function fireAlerts() {
  const active = await Alert.find({ status: 'active' });
  for (const a of active) {
    const price = getPrice(a.pair);
    if (price == null) continue;
    const hit = a.direction === 'above' ? price >= a.targetPrice : price <= a.targetPrice;
    if (!hit) continue;

    a.lastPrice = price;
    a.triggeredAt = new Date();
    if (!a.repeat) a.status = 'triggered';
    await a.save();

    await Notification.create({
      user: a.user,
      audience: 'user',
      title: `${a.pair} is ${a.direction} ${a.targetPrice}`,
      body: `Price alert triggered at ${price}.`,
      level: 'warning',
    });
    broadcast({ type: 'alert', data: { pair: a.pair, price, direction: a.direction, target: a.targetPrice, user: String(a.user) } });
  }
}

export function startPriceEngine() {
  if (timer) return;
  tick().catch((e) => console.error('[market] first tick failed', e.message));
  timer = setInterval(() => tick().catch((e) => console.error('[market] tick failed', e.message)), TICK_MS);
}
export function stopPriceEngine() {
  if (timer) clearInterval(timer);
  timer = null;
}

/* ------------------------------------------------------- SSE broadcasting */
function broadcast(payload) {
  const frame = `data: ${JSON.stringify(payload)}\n\n`;
  for (const res of subscribers) {
    try {
      res.write(frame);
    } catch {
      subscribers.delete(res);
    }
  }
}

/** Backfill candle history so charts have something to draw immediately. */
export async function seedCandles(pairSymbol, basePrice, minutes = 240) {
  const now = Math.floor(Date.now() / 60000) * 60000;
  let price = basePrice * (0.94 + Math.random() * 0.05);
  const docs = [];
  for (let i = minutes; i > 0; i--) {
    const open = price;
    const close = drift(open);
    docs.push({
      pair: pairSymbol,
      interval: '1m',
      openTime: new Date(now - i * 60000),
      open,
      high: Math.max(open, close) * (1 + Math.random() * 0.002),
      low: Math.min(open, close) * (1 - Math.random() * 0.002),
      close,
      volume: round(Math.random() * 40, 4),
    });
    price = close;
  }
  await Candle.insertMany(docs, { ordered: false }).catch(() => {});
  return price;
}

/* ================================================================ routes
 * VWR-VEW01 market info, VWR-CHRT01 / TRD-CHRT01 chart analysis
 * -------------------------------------------------------------------- */
export const marketRouter = Router();

// GET /api/market/pairs  — market info page (screens 02/03/04)
marketRouter.get(
  '/pairs',
  ah(async (req, res) => {
    const filter = { };
    if (req.query.status) filter.status = req.query.status;
    if (req.query.quote) filter.quote = String(req.query.quote).toUpperCase();
    if (req.query.q) filter.symbol = { $regex: String(req.query.q).toUpperCase() };
    if (req.query.featured === 'true') filter.featured = true;
    const sortKey = { change: { change24h: -1 }, volume: { volume24h: -1 }, price: { price: -1 } }[req.query.sort] || {
      volume24h: -1,
    };
    const { items, meta } = await listPaged(Pair, filter, { limit: req.query.limit || 50, page: req.query.page }, { sort: sortKey });
    ok(res, items, meta);
  })
);

marketRouter.get(
  '/ticker',
  ah(async (_req, res) => {
    const t = Object.values(ticker);
    if (t.length) return ok(res, t);
    ok(res, await Pair.find({ status: 'trading' }).lean());
  })
);

marketRouter.get(
  '/pairs/:symbol',
  ah(async (req, res) => {
    const symbol = req.params.symbol.toUpperCase();
    const pair = await Pair.findOne({ symbol });
    if (!pair) throw notFound('Trading pair not found');
    const [baseAsset, quoteAsset] = await Promise.all([
      Asset.findOne({ symbol: pair.base }),
      Asset.findOne({ symbol: pair.quote }),
    ]);
    ok(res, { pair, baseAsset, quoteAsset });
  })
);

// GET /api/market/candles/:symbol?interval=1m&limit=200
marketRouter.get(
  '/candles/:symbol',
  ah(async (req, res) => {
    const symbol = req.params.symbol.toUpperCase();
    const limit = Math.min(1000, parseInt(req.query.limit || '240', 10));
    const raw = await Candle.find({ pair: symbol, interval: '1m' }).sort({ openTime: -1 }).limit(limit).lean();
    const oneMinute = raw.reverse();
    const interval = String(req.query.interval || '1m');
    ok(res, aggregate(oneMinute, interval), { interval, count: oneMinute.length });
  })
);

const INTERVAL_MINUTES = { '1m': 1, '5m': 5, '15m': 15, '1h': 60, '4h': 240, '1d': 1440 };

function aggregate(candles, interval) {
  const size = INTERVAL_MINUTES[interval] || 1;
  if (size === 1) return candles;
  const out = [];
  for (let i = 0; i < candles.length; i += size) {
    const slice = candles.slice(i, i + size);
    if (!slice.length) break;
    out.push({
      pair: slice[0].pair,
      interval,
      openTime: slice[0].openTime,
      open: slice[0].open,
      high: Math.max(...slice.map((c) => c.high)),
      low: Math.min(...slice.map((c) => c.low)),
      close: slice.at(-1).close,
      volume: round(slice.reduce((s, c) => s + (c.volume || 0), 0), 4),
    });
  }
  return out;
}

// GET /api/market/depth/:symbol — synthetic order book for the trade screen
marketRouter.get(
  '/depth/:symbol',
  ah(async (req, res) => {
    const symbol = req.params.symbol.toUpperCase();
    const pair = await Pair.findOne({ symbol });
    if (!pair) throw notFound('Trading pair not found');
    const mid = getPrice(symbol) || pair.price;
    const levels = Math.min(40, parseInt(req.query.levels || '14', 10));
    const step = mid * 0.0006;
    const build = (dir) =>
      Array.from({ length: levels }, (_, i) => {
        const price = round(mid + dir * step * (i + 1), mid > 100 ? 2 : 5);
        const amount = round(Math.random() * (mid > 1000 ? 2 : 900) + 0.01, 5);
        return { price, amount, total: round(price * amount, 2) };
      });
    ok(res, { symbol, mid, asks: build(1), bids: build(-1) });
  })
);

// GET /api/market/stream — server-sent events, live prices + alerts
marketRouter.get('/stream', (req, res) => {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders?.();
  res.write(`data: ${JSON.stringify({ type: 'ticker', data: Object.values(ticker) })}\n\n`);
  subscribers.add(res);
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  req.on('close', () => {
    clearInterval(ping);
    subscribers.delete(res);
  });
});

marketRouter.get(
  '/assets',
  ah(async (_req, res) => ok(res, await Asset.find({ status: 'listed' }).sort({ symbol: 1 }).lean()))
);
