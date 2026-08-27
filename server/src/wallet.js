import { Router } from 'express';
import Stripe from 'stripe';
import { WalletTx, Balance, Asset, User, Promotion, Notification, Pair, Fee } from './models.js';
import {
  ah, ok, bad, notFound, requireAuth, requireRole, listPaged,
  credit, debit, getBalance, round, money, audit, randomHex,
} from './lib.js';
import { getPrice } from './market.js';

export const walletRouter = Router();
walletRouter.use(requireAuth);

const stripeKey = process.env.STRIPE_SECRET_KEY;
export const stripe = stripeKey ? new Stripe(stripeKey) : null;
const stripeEnabled = () => Boolean(stripe);

/* ================================ TRD-ASST01 balances (screens 08 / 09) */
walletRouter.get(
  '/balances',
  ah(async (req, res) => {
    const [balances, assets] = await Promise.all([
      Balance.find({ user: req.user._id }).lean(),
      Asset.find({ status: 'listed' }).lean(),
    ]);
    const priceOf = (s) => (['USDT', 'USDC', 'USD'].includes(s) ? 1 : getPrice(`${s}USDT`) || 0);
    const rows = assets.map((a) => {
      const b = balances.find((x) => x.asset === a.symbol);
      const available = b?.available || 0;
      const locked = b?.locked || 0;
      return {
        asset: a.symbol,
        name: a.name,
        logo: a.logo,
        available,
        locked,
        total: round(available + locked, 8),
        price: priceOf(a.symbol),
        valueUsd: money((available + locked) * priceOf(a.symbol)),
        depositEnabled: a.depositEnabled,
        withdrawEnabled: a.withdrawEnabled,
        withdrawFee: a.withdrawFee,
        minWithdraw: a.minWithdraw,
      };
    });
    ok(res, {
      totalValueUsd: money(rows.reduce((s, r) => s + r.valueUsd, 0)),
      assets: rows.sort((a, b) => b.valueUsd - a.valueUsd),
    });
  })
);

/* ============================= wallet history (screens 08 / 14) */
walletRouter.get(
  '/transactions',
  ah(async (req, res) => {
    const filter = { user: req.user._id };
    if (req.query.type) filter.type = req.query.type;
    if (req.query.status) filter.status = req.query.status;
    if (req.query.asset) filter.asset = String(req.query.asset).toUpperCase();
    const { items, meta } = await listPaged(WalletTx, filter, req.query);
    ok(res, items, meta);
  })
);

/* ============ TRD-FIN01 deposit (screen 10) — Stripe Checkout or manual */
walletRouter.post(
  '/deposit',
  requireRole('trader', 'admin'),
  ah(async (req, res) => {
    const { asset = 'USDT', amount, method = 'stripe', promotionCode } = req.body || {};
    const value = Number(amount);
    if (!value || value <= 0) throw bad('amount must be greater than 0');
    const assetDoc = await Asset.findOne({ symbol: String(asset).toUpperCase() });
    if (!assetDoc) throw notFound('Asset not found');
    if (!assetDoc.depositEnabled) throw bad(`${assetDoc.symbol} deposits are disabled`);

    const tx = await WalletTx.create({
      user: req.user._id,
      type: 'deposit',
      asset: assetDoc.symbol,
      amount: value,
      status: 'pending',
      method,
      reference: `DEP-${randomHex(8).toUpperCase()}`,
    });

    // Stripe Checkout — the funded amount is credited by the webhook
    if (method === 'stripe' && stripeEnabled()) {
      const session = await stripe.checkout.sessions.create({
        mode: 'payment',
        payment_method_types: ['card'],
        client_reference_id: String(tx._id),
        customer_email: req.user.email,
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: 'usd',
              unit_amount: Math.round(value * 100),
              product_data: { name: `Crypto Planet deposit — ${value} ${assetDoc.symbol}` },
            },
          },
        ],
        success_url: `${process.env.CLIENT_URL || 'http://localhost:5173'}/wallet?deposit=success`,
        cancel_url: `${process.env.CLIENT_URL || 'http://localhost:5173'}/wallet?deposit=cancelled`,
        metadata: { txId: String(tx._id), userId: String(req.user._id), asset: assetDoc.symbol, amount: String(value) },
      });
      tx.stripeSessionId = session.id;
      await tx.save();
      return ok(res.status(201), { tx, checkoutUrl: session.url, provider: 'stripe' });
    }

    // No Stripe key configured, or a bank/UPI/card-on-file deposit:
    // credit immediately in sandbox mode so the product stays usable.
    tx.status = 'completed';
    await tx.save();
    await credit(req.user._id, assetDoc.symbol, value);
    await applyDepositBonus(req.user, assetDoc.symbol, value, promotionCode);

    await Notification.create({
      user: req.user._id,
      title: `Deposit of ${value} ${assetDoc.symbol} completed`,
      body: stripeEnabled() ? `Method: ${method}` : 'Sandbox mode: credited without a live payment provider.',
      level: 'success',
    });
    await audit(req, 'wallet.deposit', tx._id, { asset: assetDoc.symbol, amount: value, method });
    ok(res.status(201), { tx, provider: stripeEnabled() ? method : 'sandbox' });
  })
);

async function applyDepositBonus(user, asset, amount, code) {
  if (!code) return null;
  const promo = await Promotion.findOne({ code: String(code).toUpperCase(), status: 'active', kind: 'deposit_bonus' });
  if (!promo) return null;
  if (amount < promo.minDeposit) return null;
  if (promo.claimedBy.some((id) => String(id) === String(user._id))) return null;

  await credit(user._id, promo.rewardAsset, promo.rewardAmount);
  await WalletTx.create({
    user: user._id,
    type: 'promotion',
    asset: promo.rewardAsset,
    amount: promo.rewardAmount,
    status: 'completed',
    method: 'internal',
    reference: `PROMO ${promo.code}`,
  });
  promo.claimedBy.push(user._id);
  await promo.save();
  return promo;
}

/* ==================================== TRD-FIN01 withdraw (screen 11) */
walletRouter.post(
  '/withdraw',
  requireRole('trader', 'admin'),
  ah(async (req, res) => {
    const { asset = 'USDT', amount, address, network = 'TRC20', method = 'crypto' } = req.body || {};
    const value = Number(amount);
    const assetDoc = await Asset.findOne({ symbol: String(asset).toUpperCase() });
    if (!assetDoc) throw notFound('Asset not found');
    if (!assetDoc.withdrawEnabled) throw bad(`${assetDoc.symbol} withdrawals are disabled`);
    if (!value || value <= 0) throw bad('amount must be greater than 0');
    if (value < assetDoc.minWithdraw) throw bad(`Minimum withdrawal is ${assetDoc.minWithdraw} ${assetDoc.symbol}`);
    if (method === 'crypto' && !address) throw bad('A destination address is required');
    if (req.user.kyc?.status !== 'approved' && value > 1000) {
      throw bad('Withdrawals above 1000 require an approved KYC verification');
    }

    const fee = assetDoc.withdrawFee || 0;
    await debit(req.user._id, assetDoc.symbol, round(value + fee, 8));

    const tx = await WalletTx.create({
      user: req.user._id,
      type: 'withdraw',
      asset: assetDoc.symbol,
      amount: value,
      fee,
      status: 'review', // AD-ADM02 admin reviews it
      method,
      address,
      network,
      reference: `WDR-${randomHex(8).toUpperCase()}`,
    });
    await audit(req, 'wallet.withdraw', tx._id, { asset: assetDoc.symbol, amount: value });
    ok(res.status(201), tx);
  })
);

/* ===================== screens 20-23 — payment methods (card/bank/UPI) */
walletRouter.get('/payment-methods', ah(async (req, res) => ok(res, req.user.paymentMethods)));

walletRouter.post(
  '/payment-methods',
  ah(async (req, res) => {
    const { kind, label } = req.body || {};
    if (!['card', 'bank', 'upi'].includes(kind)) throw bad("kind must be 'card', 'bank' or 'upi'");
    const method = { kind, label };

    if (kind === 'card') {
      const number = String(req.body.number || '').replace(/\s/g, '');
      if (!/^\d{13,19}$/.test(number)) throw bad('Card number is not valid');
      if (!req.body.expMonth || !req.body.expYear) throw bad('Card expiry is required');
      Object.assign(method, {
        brand: detectBrand(number),
        last4: number.slice(-4),
        expMonth: Number(req.body.expMonth),
        expYear: Number(req.body.expYear),
        label: label || `${detectBrand(number)} ****${number.slice(-4)}`,
      });
    }
    if (kind === 'bank') {
      const acct = String(req.body.accountNumber || '');
      if (acct.length < 6) throw bad('Bank account number is not valid');
      Object.assign(method, {
        bankName: req.body.bankName,
        accountName: req.body.accountName,
        accountNumberMasked: `****${acct.slice(-4)}`,
        ifsc: req.body.ifsc,
        label: label || `${req.body.bankName} ****${acct.slice(-4)}`,
      });
    }
    if (kind === 'upi') {
      if (!/^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(String(req.body.upiId || ''))) throw bad('UPI ID is not valid');
      Object.assign(method, { upiId: req.body.upiId, label: label || req.body.upiId });
    }

    if (req.user.paymentMethods.length === 0) method.isDefault = true;
    req.user.paymentMethods.push(method);
    await req.user.save();
    ok(res.status(201), req.user.paymentMethods.at(-1));
  })
);

walletRouter.patch(
  '/payment-methods/:id/default',
  ah(async (req, res) => {
    const target = req.user.paymentMethods.id(req.params.id);
    if (!target) throw notFound('Payment method not found');
    req.user.paymentMethods.forEach((m) => {
      m.isDefault = String(m._id) === String(target._id);
    });
    await req.user.save();
    ok(res, req.user.paymentMethods);
  })
);

walletRouter.delete(
  '/payment-methods/:id',
  ah(async (req, res) => {
    const target = req.user.paymentMethods.id(req.params.id);
    if (!target) throw notFound('Payment method not found');
    target.deleteOne();
    await req.user.save();
    ok(res, { deleted: true });
  })
);

function detectBrand(number) {
  if (/^4/.test(number)) return 'Visa';
  if (/^5[1-5]/.test(number)) return 'Mastercard';
  if (/^3[47]/.test(number)) return 'Amex';
  if (/^6/.test(number)) return 'Discover';
  return 'Card';
}

/* ===================================== TRD-PRM01 promotions (screen 34) */
export const promoRouter = Router();

promoRouter.get(
  '/',
  ah(async (req, res) => {
    const now = new Date();
    const items = await Promotion.find({
      status: 'active',
      $or: [{ endsAt: null }, { endsAt: { $gte: now } }],
    })
      .select('-claimedBy')
      .sort({ createdAt: -1 })
      .lean();
    ok(res, items);
  })
);

promoRouter.post(
  '/:code/claim',
  requireAuth,
  requireRole('trader', 'admin'),
  ah(async (req, res) => {
    const promo = await Promotion.findOne({ code: req.params.code.toUpperCase(), status: 'active' });
    if (!promo) throw notFound('Promotion not found or ended');
    if (promo.claimedBy.some((id) => String(id) === String(req.user._id))) throw bad('You already claimed this promotion');
    if (promo.kind === 'deposit_bonus' && promo.minDeposit > 0) {
      const deposited = await WalletTx.aggregate([
        { $match: { user: req.user._id, type: 'deposit', status: 'completed' } },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]);
      if ((deposited[0]?.total || 0) < promo.minDeposit) {
        throw bad(`Deposit at least ${promo.minDeposit} to claim this promotion`);
      }
    }

    if (promo.rewardAmount > 0) {
      await credit(req.user._id, promo.rewardAsset, promo.rewardAmount);
      await WalletTx.create({
        user: req.user._id,
        type: 'promotion',
        asset: promo.rewardAsset,
        amount: promo.rewardAmount,
        status: 'completed',
        method: 'internal',
        reference: `PROMO ${promo.code}`,
      });
    }
    promo.claimedBy.push(req.user._id);
    await promo.save();
    await audit(req, 'promotion.claim', promo._id, { code: promo.code });
    ok(res, { claimed: true, reward: { asset: promo.rewardAsset, amount: promo.rewardAmount } });
  })
);

/* ============================================ Stripe webhook (raw body) */
export const stripeWebhook = ah(async (req, res) => {
  if (!stripeEnabled()) return res.status(503).json({ error: { message: 'Stripe is not configured' } });

  let event = req.body;
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (secret) {
    try {
      event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], secret);
    } catch (err) {
      return res.status(400).json({ error: { message: `Webhook signature failed: ${err.message}` } });
    }
  } else if (Buffer.isBuffer(req.body)) {
    event = JSON.parse(req.body.toString('utf8'));
  }

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object;
    const txId = session.metadata?.txId || session.client_reference_id;
    const tx = txId ? await WalletTx.findById(txId) : null;
    if (tx && tx.status !== 'completed') {
      tx.status = 'completed';
      tx.stripePaymentIntentId = session.payment_intent;
      await tx.save();
      await credit(tx.user, tx.asset, tx.amount);
      const user = await User.findById(tx.user);
      if (user) {
        await Notification.create({
          user: user._id,
          title: `Deposit of ${tx.amount} ${tx.asset} completed`,
          body: 'Your card payment cleared and the funds are in your wallet.',
          level: 'success',
        });
      }
    }
  }

  if (event.type === 'checkout.session.expired' || event.type === 'payment_intent.payment_failed') {
    const session = event.data.object;
    const txId = session.metadata?.txId || session.client_reference_id;
    if (txId) await WalletTx.findByIdAndUpdate(txId, { status: 'failed' });
  }

  res.json({ received: true });
});

export const paymentsRouter = Router();
paymentsRouter.get(
  '/config',
  ah(async (_req, res) =>
    ok(res, {
      stripeEnabled: stripeEnabled(),
      publishableKey: process.env.STRIPE_PUBLISHABLE_KEY || null,
      mode: stripeEnabled() ? 'stripe_checkout' : 'sandbox_instant_credit',
    })
  )
);

/* --------------------------------------------------- fee schedule (read) */
paymentsRouter.get('/fees', ah(async (_req, res) => ok(res, await Fee.find({ active: true }).sort({ min30dVolume: 1 }).lean())));

paymentsRouter.get(
  '/networks/:asset',
  ah(async (req, res) => {
    const asset = await Asset.findOne({ symbol: req.params.asset.toUpperCase() });
    if (!asset) throw notFound('Asset not found');
    const networks = { BTC: ['Bitcoin'], ETH: ['ERC20', 'Arbitrum'], USDT: ['TRC20', 'ERC20', 'BEP20'] }[asset.symbol] || [
      'Native',
    ];
    ok(res, { asset: asset.symbol, networks, withdrawFee: asset.withdrawFee, minWithdraw: asset.minWithdraw });
  })
);

/* ------------------------------------------------ pairs used by wallet UI */
paymentsRouter.get('/quote-pairs', ah(async (_req, res) => ok(res, await Pair.find({ quote: 'USDT' }).select('symbol base price').lean())));
