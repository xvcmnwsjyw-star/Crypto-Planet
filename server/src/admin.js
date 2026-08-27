import { Router } from 'express';
import bcrypt from 'bcryptjs';
import {
  User, Asset, Pair, Order, WalletTx, Ticket, Notification, Fee, Promotion, Setting, Audit, Balance, Alert,
} from './models.js';
import {
  ah, ok, bad, notFound, requireAuth, requireRole, listPaged, credit, round, money, audit, randomHex,
} from './lib.js';
import { getPrice, seedCandles } from './market.js';

export const adminRouter = Router();
adminRouter.use(requireAuth, requireRole('admin'));

/* ======================================= AD-ADM01 user management */
adminRouter.get(
  '/users',
  ah(async (req, res) => {
    const filter = {};
    if (req.query.role) filter.role = req.query.role;
    if (req.query.status) filter.status = req.query.status;
    if (req.query.kyc) filter['kyc.status'] = req.query.kyc;
    if (req.query.q) {
      const rx = new RegExp(String(req.query.q).trim(), 'i');
      filter.$or = [{ name: rx }, { email: rx }];
    }
    const { items, meta } = await listPaged(User, filter, req.query);
    ok(res, items.map((u) => u.safe), meta);
  })
);

adminRouter.get(
  '/users/:id',
  ah(async (req, res) => {
    const user = await User.findById(req.params.id);
    if (!user) throw notFound('User not found');
    const [balances, orders, txs, tickets] = await Promise.all([
      Balance.find({ user: user._id }).lean(),
      Order.countDocuments({ user: user._id }),
      WalletTx.find({ user: user._id }).sort({ createdAt: -1 }).limit(10).lean(),
      Ticket.countDocuments({ user: user._id }),
    ]);
    ok(res, { user: user.safe, balances, stats: { orders, tickets }, recentTransactions: txs });
  })
);

adminRouter.post(
  '/users',
  ah(async (req, res) => {
    const { name, email, password, role = 'trader', status = 'active' } = req.body || {};
    if (!name || !email || !password) throw bad('name, email and password are required');
    if (!['admin', 'trader', 'viewer'].includes(role)) throw bad('role is not valid');
    if (await User.findOne({ email: String(email).toLowerCase() })) throw bad('Email already in use');
    const user = await User.create({
      name,
      email,
      role,
      status,
      passwordHash: await bcrypt.hash(password, 10),
      emailVerified: true,
    });
    await audit(req, 'admin.user.create', user._id, { role });
    ok(res.status(201), user.safe);
  })
);

adminRouter.patch(
  '/users/:id',
  ah(async (req, res) => {
    const user = await User.findById(req.params.id);
    if (!user) throw notFound('User not found');
    if (String(user._id) === String(req.user._id) && req.body.role && req.body.role !== 'admin') {
      throw bad('You cannot remove your own admin role');
    }
    for (const key of ['name', 'email', 'role', 'status', 'phone', 'country', 'emailVerified']) {
      if (req.body[key] !== undefined) user[key] = req.body[key];
    }
    if (req.body.password) user.passwordHash = await bcrypt.hash(req.body.password, 10);
    if (req.body.kycStatus) {
      user.kyc.status = req.body.kycStatus;
      user.kyc.reviewedAt = new Date();
      user.kyc.level = req.body.kycStatus === 'approved' ? 2 : user.kyc.level;
      user.kyc.rejectionReason = req.body.rejectionReason;
      await Notification.create({
        user: user._id,
        title: `KYC ${req.body.kycStatus}`,
        body: req.body.kycStatus === 'approved' ? 'Your identity verification was approved.' : req.body.rejectionReason || 'Your verification was rejected.',
        level: req.body.kycStatus === 'approved' ? 'success' : 'warning',
      });
    }
    await user.save();
    await audit(req, 'admin.user.update', user._id, req.body);
    ok(res, user.safe);
  })
);

adminRouter.delete(
  '/users/:id',
  ah(async (req, res) => {
    if (String(req.params.id) === String(req.user._id)) throw bad('You cannot delete your own account');
    const user = await User.findByIdAndDelete(req.params.id);
    if (!user) throw notFound('User not found');
    await Balance.deleteMany({ user: user._id });
    await audit(req, 'admin.user.delete', user._id, { email: user.email });
    ok(res, { deleted: true });
  })
);

adminRouter.post(
  '/users/:id/adjust-balance',
  ah(async (req, res) => {
    const { asset, amount, note } = req.body || {};
    const value = Number(amount);
    if (!asset || !value) throw bad('asset and a non-zero amount are required');
    const user = await User.findById(req.params.id);
    if (!user) throw notFound('User not found');
    await credit(user._id, String(asset).toUpperCase(), value);
    await WalletTx.create({
      user: user._id,
      type: 'adjustment',
      asset: String(asset).toUpperCase(),
      amount: value,
      status: 'completed',
      method: 'internal',
      reference: note || 'Admin adjustment',
      reviewedBy: req.user._id,
    });
    await audit(req, 'admin.balance.adjust', user._id, { asset, amount: value });
    ok(res, { adjusted: true });
  })
);

/* ================================== AD-ADM02 transaction management */
adminRouter.get(
  '/transactions',
  ah(async (req, res) => {
    const filter = {};
    if (req.query.type) filter.type = req.query.type;
    if (req.query.status) filter.status = req.query.status;
    if (req.query.asset) filter.asset = String(req.query.asset).toUpperCase();
    if (req.query.user) filter.user = req.query.user;
    const { items, meta } = await listPaged(WalletTx, filter, req.query, { populate: { path: 'user', select: 'name email role' } });
    ok(res, items, meta);
  })
);

adminRouter.patch(
  '/transactions/:id/review',
  ah(async (req, res) => {
    const { decision, note } = req.body || {};
    if (!['approve', 'reject'].includes(decision)) throw bad("decision must be 'approve' or 'reject'");
    const tx = await WalletTx.findById(req.params.id);
    if (!tx) throw notFound('Transaction not found');
    if (!['pending', 'review'].includes(tx.status)) throw bad(`Transaction is already ${tx.status}`);

    if (decision === 'approve') {
      tx.status = 'completed';
      if (tx.type === 'deposit') await credit(tx.user, tx.asset, tx.amount);
    } else {
      tx.status = 'rejected';
      // refund a rejected withdrawal
      if (tx.type === 'withdraw') await credit(tx.user, tx.asset, round(tx.amount + (tx.fee || 0), 8));
    }
    tx.reviewedBy = req.user._id;
    tx.reviewNote = note;
    await tx.save();

    await Notification.create({
      user: tx.user,
      title: `${tx.type === 'withdraw' ? 'Withdrawal' : 'Deposit'} ${tx.status}`,
      body: `${tx.amount} ${tx.asset} — ${note || 'Reviewed by compliance.'}`,
      level: tx.status === 'completed' ? 'success' : 'warning',
    });
    await audit(req, 'admin.transaction.review', tx._id, { decision });
    ok(res, tx);
  })
);

adminRouter.get(
  '/orders',
  ah(async (req, res) => {
    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.pair) filter.pair = String(req.query.pair).toUpperCase();
    const { items, meta } = await listPaged(Order, filter, req.query, { populate: { path: 'user', select: 'name email' } });
    ok(res, items, meta);
  })
);

/* ======================================== AD-ADM03 asset management */
adminRouter.get(
  '/assets',
  ah(async (req, res) => {
    const assets = await Asset.find().sort({ symbol: 1 }).lean();
    const totals = await Balance.aggregate([{ $group: { _id: '$asset', held: { $sum: { $add: ['$available', '$locked'] } } } }]);
    ok(
      res,
      assets.map((a) => {
        const held = totals.find((t) => t._id === a.symbol)?.held || 0;
        const price = a.symbol === 'USDT' ? 1 : getPrice(`${a.symbol}USDT`) || 0;
        return { ...a, customerHoldings: round(held, 8), price, holdingsUsd: money(held * price) };
      })
    );
  })
);

adminRouter.post(
  '/assets',
  ah(async (req, res) => {
    const { symbol, name } = req.body || {};
    if (!symbol || !name) throw bad('symbol and name are required');
    if (await Asset.findOne({ symbol: String(symbol).toUpperCase() })) throw bad('Asset already exists');
    const asset = await Asset.create({ ...req.body, symbol: String(symbol).toUpperCase() });
    await audit(req, 'admin.asset.create', asset._id, { symbol: asset.symbol });
    ok(res.status(201), asset);
  })
);

adminRouter.patch(
  '/assets/:id',
  ah(async (req, res) => {
    const asset = await Asset.findByIdAndUpdate(req.params.id, req.body, { new: true });
    if (!asset) throw notFound('Asset not found');
    await audit(req, 'admin.asset.update', asset._id, req.body);
    ok(res, asset);
  })
);

adminRouter.delete(
  '/assets/:id',
  ah(async (req, res) => {
    const asset = await Asset.findById(req.params.id);
    if (!asset) throw notFound('Asset not found');
    const inUse = await Pair.countDocuments({ $or: [{ base: asset.symbol }, { quote: asset.symbol }] });
    if (inUse) throw bad(`${asset.symbol} is used by ${inUse} trading pair(s). Delist those first.`);
    await asset.deleteOne();
    await audit(req, 'admin.asset.delete', asset._id, { symbol: asset.symbol });
    ok(res, { deleted: true });
  })
);

/* ================================= AD-ADM04 trading pair management */
adminRouter.get('/pairs', ah(async (_req, res) => ok(res, await Pair.find().sort({ symbol: 1 }).lean())));

adminRouter.post(
  '/pairs',
  ah(async (req, res) => {
    const { base, quote, price } = req.body || {};
    if (!base || !quote) throw bad('base and quote are required');
    const b = String(base).toUpperCase();
    const q = String(quote).toUpperCase();
    if (b === q) throw bad('base and quote must differ');
    for (const s of [b, q]) {
      if (!(await Asset.findOne({ symbol: s }))) throw bad(`Asset ${s} is not listed. Create it first.`);
    }
    const symbol = `${b}${q}`;
    if (await Pair.findOne({ symbol })) throw bad(`${symbol} already exists`);
    const startPrice = Number(price) || 1;
    const pair = await Pair.create({ ...req.body, symbol, base: b, quote: q, price: startPrice, open24h: startPrice });
    await seedCandles(symbol, startPrice, 120);
    await audit(req, 'admin.pair.create', pair._id, { symbol });
    ok(res.status(201), pair);
  })
);

adminRouter.patch(
  '/pairs/:id',
  ah(async (req, res) => {
    const pair = await Pair.findByIdAndUpdate(req.params.id, req.body, { new: true });
    if (!pair) throw notFound('Trading pair not found');
    await audit(req, 'admin.pair.update', pair._id, req.body);
    ok(res, pair);
  })
);

adminRouter.delete(
  '/pairs/:id',
  ah(async (req, res) => {
    const pair = await Pair.findById(req.params.id);
    if (!pair) throw notFound('Trading pair not found');
    const open = await Order.countDocuments({ pair: pair.symbol, status: { $in: ['open', 'partially_filled'] } });
    if (open) throw bad(`${pair.symbol} has ${open} open order(s). Halt and clear them first.`);
    await pair.deleteOne();
    await audit(req, 'admin.pair.delete', pair._id, { symbol: pair.symbol });
    ok(res, { deleted: true });
  })
);

/* ============================================= AD-ADM05 reporting */
adminRouter.get(
  '/reports/overview',
  ah(async (req, res) => {
    const days = Math.min(365, parseInt(req.query.days || '30', 10));
    const since = new Date(Date.now() - days * 86400000);

    const [users, newUsers, orders, filledOrders, tickets, openTickets, volumeAgg, feeAgg, depositAgg, withdrawAgg, assetCount, pairCount] =
      await Promise.all([
        User.countDocuments(),
        User.countDocuments({ createdAt: { $gte: since } }),
        Order.countDocuments(),
        Order.countDocuments({ status: 'filled' }),
        Ticket.countDocuments(),
        Ticket.countDocuments({ status: { $in: ['open', 'in_progress'] } }),
        Order.aggregate([{ $match: { status: 'filled', createdAt: { $gte: since } } }, { $group: { _id: null, v: { $sum: '$total' } } }]),
        Order.aggregate([{ $match: { createdAt: { $gte: since } } }, { $group: { _id: null, v: { $sum: '$fee' } } }]),
        WalletTx.aggregate([
          { $match: { type: 'deposit', status: 'completed', createdAt: { $gte: since } } },
          { $group: { _id: null, v: { $sum: '$amount' } } },
        ]),
        WalletTx.aggregate([
          { $match: { type: 'withdraw', status: 'completed', createdAt: { $gte: since } } },
          { $group: { _id: null, v: { $sum: '$amount' } } },
        ]),
        Asset.countDocuments({ status: 'listed' }),
        Pair.countDocuments({ status: 'trading' }),
      ]);

    const byRole = await User.aggregate([{ $group: { _id: '$role', count: { $sum: 1 } } }]);
    const daily = await Order.aggregate([
      { $match: { createdAt: { $gte: since } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          orders: { $sum: 1 },
          volume: { $sum: '$total' },
          fees: { $sum: '$fee' },
        },
      },
      { $sort: { _id: 1 } },
    ]);
    const topPairs = await Order.aggregate([
      { $match: { createdAt: { $gte: since } } },
      { $group: { _id: '$pair', orders: { $sum: 1 }, volume: { $sum: '$total' } } },
      { $sort: { volume: -1 } },
      { $limit: 8 },
    ]);

    ok(res, {
      window: { days, since },
      totals: {
        users,
        newUsers,
        orders,
        filledOrders,
        tickets,
        openTickets,
        assets: assetCount,
        pairs: pairCount,
        volumeUsd: money(volumeAgg[0]?.v || 0),
        feeRevenueUsd: money(feeAgg[0]?.v || 0),
        depositsUsd: money(depositAgg[0]?.v || 0),
        withdrawalsUsd: money(withdrawAgg[0]?.v || 0),
      },
      usersByRole: byRole.map((r) => ({ role: r._id, count: r.count })),
      daily: daily.map((d) => ({ date: d._id, orders: d.orders, volume: money(d.volume), fees: money(d.fees) })),
      topPairs: topPairs.map((p) => ({ pair: p._id, orders: p.orders, volume: money(p.volume) })),
    });
  })
);

adminRouter.get(
  '/reports/export',
  ah(async (req, res) => {
    const kind = String(req.query.kind || 'orders');
    const rows =
      kind === 'transactions'
        ? (await WalletTx.find().sort({ createdAt: -1 }).limit(5000).lean()).map((t) => ({
            id: t._id,
            createdAt: t.createdAt.toISOString(),
            type: t.type,
            asset: t.asset,
            amount: t.amount,
            fee: t.fee,
            status: t.status,
            method: t.method || '',
            reference: t.reference || '',
          }))
        : (await Order.find().sort({ createdAt: -1 }).limit(5000).lean()).map((o) => ({
            id: o._id,
            createdAt: o.createdAt.toISOString(),
            pair: o.pair,
            side: o.side,
            type: o.type,
            kind: o.kind,
            quantity: o.quantity,
            price: o.avgFillPrice || o.price || '',
            total: o.total || '',
            fee: o.fee,
            status: o.status,
          }));

    const headers = Object.keys(rows[0] || { id: '', createdAt: '' });
    const csv = [
      headers.join(','),
      ...rows.map((r) => headers.map((h) => `"${String(r[h] ?? '').replace(/"/g, '""')}"`).join(',')),
    ].join('\n');
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="crypto-planet-${kind}.csv"`);
    res.send(csv);
  })
);

/* ========================================= AD-ADM06 notifications */
adminRouter.get(
  '/notifications',
  ah(async (req, res) => {
    const { items, meta } = await listPaged(Notification, {}, req.query, { populate: { path: 'user', select: 'name email' } });
    ok(res, items, meta);
  })
);

adminRouter.post(
  '/notifications',
  ah(async (req, res) => {
    const { title, body, audience = 'all', level = 'info', channel = 'inapp', userId } = req.body || {};
    if (!title) throw bad('title is required');
    if (!['all', 'traders', 'viewers', 'user'].includes(audience)) throw bad('audience is not valid');
    if (audience === 'user' && !userId) throw bad('userId is required when audience is "user"');

    const doc = await Notification.create({
      title,
      body,
      audience,
      level,
      channel,
      user: audience === 'user' ? userId : undefined,
      createdBy: req.user._id,
    });
    await audit(req, 'admin.notification.send', doc._id, { audience });
    ok(res.status(201), doc);
  })
);

adminRouter.delete(
  '/notifications/:id',
  ah(async (req, res) => {
    const n = await Notification.findByIdAndDelete(req.params.id);
    if (!n) throw notFound('Notification not found');
    ok(res, { deleted: true });
  })
);

/* =============================================== AD-ADM07 support */
adminRouter.get(
  '/tickets',
  ah(async (req, res) => {
    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.priority) filter.priority = req.query.priority;
    if (req.query.category) filter.category = req.query.category;
    const { items, meta } = await listPaged(Ticket, filter, req.query, { populate: { path: 'user', select: 'name email role' } });
    ok(res, items, meta);
  })
);

adminRouter.patch(
  '/tickets/:id',
  ah(async (req, res) => {
    const ticket = await Ticket.findById(req.params.id);
    if (!ticket) throw notFound('Ticket not found');
    for (const key of ['status', 'priority', 'assignedTo', 'category']) {
      if (req.body[key] !== undefined) ticket[key] = req.body[key];
    }
    if (req.body.reply) {
      ticket.messages.push({ author: req.user._id, authorRole: 'admin', body: req.body.reply });
      await Notification.create({
        user: ticket.user,
        title: `Support replied: ${ticket.subject}`,
        body: req.body.reply.slice(0, 160),
        level: 'info',
      });
    }
    await ticket.save();
    await audit(req, 'admin.ticket.update', ticket._id, req.body);
    ok(res, ticket);
  })
);

/* ============================================== AD-ADM08 security */
const SECURITY_DEFAULTS = {
  passwordMinLength: 8,
  require2faForWithdrawals: true,
  maxLoginAttempts: 5,
  sessionTtlHours: 168,
  withdrawWhitelistOnly: false,
  kycRequiredAboveUsd: 1000,
  ipAllowlist: [],
  maintenanceMode: false,
};

adminRouter.get(
  '/security',
  ah(async (_req, res) => {
    const doc = await Setting.findOne({ key: 'security' });
    const recent = await Audit.find({ action: { $regex: '^(auth|admin|apikey)' } }).sort({ createdAt: -1 }).limit(25).lean();
    ok(res, { settings: { ...SECURITY_DEFAULTS, ...(doc?.value || {}) }, recentEvents: recent });
  })
);

adminRouter.patch(
  '/security',
  ah(async (req, res) => {
    const doc = await Setting.findOneAndUpdate(
      { key: 'security' },
      { $set: { group: 'security', value: { ...SECURITY_DEFAULTS, ...req.body } } },
      { new: true, upsert: true }
    );
    await audit(req, 'admin.security.update', null, req.body);
    ok(res, doc.value);
  })
);

/* =============================================== AD-ADM09 API keys */
adminRouter.get(
  '/api-keys',
  ah(async (req, res) => {
    const users = await User.find({ 'apiKeys.0': { $exists: true } }).select('name email role apiKeys').lean();
    const rows = users.flatMap((u) =>
      u.apiKeys.map((k) => ({
        id: k._id,
        userId: u._id,
        user: { name: u.name, email: u.email, role: u.role },
        label: k.label,
        key: k.key,
        permissions: k.permissions,
        status: k.status,
        createdAt: k.createdAt,
        lastUsedAt: k.lastUsedAt,
      }))
    );
    ok(res, rows.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)));
  })
);

adminRouter.patch(
  '/api-keys/:userId/:keyId',
  ah(async (req, res) => {
    const user = await User.findById(req.params.userId);
    if (!user) throw notFound('User not found');
    const k = user.apiKeys.id(req.params.keyId);
    if (!k) throw notFound('API key not found');
    if (req.body.status) k.status = req.body.status;
    if (req.body.permissions) k.permissions = req.body.permissions;
    await user.save();
    await audit(req, 'admin.apikey.update', k._id, req.body);
    ok(res, k);
  })
);

/* ============================================== AD-ADM10 finance */
adminRouter.get(
  '/finance',
  ah(async (req, res) => {
    const days = Math.min(365, parseInt(req.query.days || '30', 10));
    const since = new Date(Date.now() - days * 86400000);

    const [revenue, byType, liabilities, stripeCount] = await Promise.all([
      Order.aggregate([{ $match: { createdAt: { $gte: since } } }, { $group: { _id: '$kind', fees: { $sum: '$fee' }, volume: { $sum: '$total' } } }]),
      WalletTx.aggregate([
        { $match: { createdAt: { $gte: since } } },
        { $group: { _id: { type: '$type', status: '$status' }, total: { $sum: '$amount' }, count: { $sum: 1 } } },
      ]),
      Balance.aggregate([{ $group: { _id: '$asset', held: { $sum: { $add: ['$available', '$locked'] } } } }]),
      WalletTx.countDocuments({ method: 'stripe', status: 'completed' }),
    ]);

    const priceOf = (s) => (s === 'USDT' ? 1 : getPrice(`${s}USDT`) || 0);
    const liabilityRows = liabilities.map((l) => ({ asset: l._id, held: round(l.held, 8), valueUsd: money(l.held * priceOf(l._id)) }));
    const feeRevenue = money(revenue.reduce((s, r) => s + r.fees, 0));
    const withdrawFees = await WalletTx.aggregate([
      { $match: { type: 'withdraw', createdAt: { $gte: since } } },
      { $group: { _id: null, v: { $sum: '$fee' } } },
    ]);

    ok(res, {
      window: { days, since },
      revenue: {
        tradingFeesUsd: feeRevenue,
        withdrawalFeesUsd: money(withdrawFees[0]?.v || 0),
        totalUsd: money(feeRevenue + (withdrawFees[0]?.v || 0)),
        byKind: revenue.map((r) => ({ kind: r._id, fees: money(r.fees), volume: money(r.volume) })),
      },
      flows: byType.map((b) => ({ type: b._id.type, status: b._id.status, total: money(b.total), count: b.count })),
      customerLiabilities: liabilityRows.sort((a, b) => b.valueUsd - a.valueUsd),
      totalLiabilitiesUsd: money(liabilityRows.reduce((s, r) => s + r.valueUsd, 0)),
      stripePaymentsSettled: stripeCount,
    });
  })
);

/* ========================================== AD-ADM11 trading fees */
adminRouter.get('/fees', ah(async (_req, res) => ok(res, await Fee.find().sort({ min30dVolume: 1 }).lean())));

adminRouter.post(
  '/fees',
  ah(async (req, res) => {
    if (!req.body?.tier) throw bad('tier is required');
    if (await Fee.findOne({ tier: req.body.tier })) throw bad('That tier already exists');
    const fee = await Fee.create(req.body);
    await audit(req, 'admin.fee.create', fee._id, req.body);
    ok(res.status(201), fee);
  })
);

adminRouter.patch(
  '/fees/:id',
  ah(async (req, res) => {
    for (const k of ['makerBps', 'takerBps', 'instantBps']) {
      if (req.body[k] !== undefined && (req.body[k] < 0 || req.body[k] > 1000)) throw bad(`${k} must be between 0 and 1000 bps`);
    }
    const fee = await Fee.findByIdAndUpdate(req.params.id, req.body, { new: true });
    if (!fee) throw notFound('Fee tier not found');
    await audit(req, 'admin.fee.update', fee._id, req.body);
    ok(res, fee);
  })
);

adminRouter.delete(
  '/fees/:id',
  ah(async (req, res) => {
    const fee = await Fee.findById(req.params.id);
    if (!fee) throw notFound('Fee tier not found');
    if (fee.tier === 'VIP0') throw bad('The base VIP0 tier cannot be deleted');
    await fee.deleteOne();
    ok(res, { deleted: true });
  })
);

/* ========================================= AD-ADM12 promotions */
adminRouter.get(
  '/promotions',
  ah(async (req, res) => {
    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    const { items, meta } = await listPaged(Promotion, filter, req.query);
    ok(res, items.map((p) => ({ ...p.toObject(), claims: p.claimedBy.length })), meta);
  })
);

adminRouter.post(
  '/promotions',
  ah(async (req, res) => {
    const { code, title } = req.body || {};
    if (!code || !title) throw bad('code and title are required');
    if (await Promotion.findOne({ code: String(code).toUpperCase() })) throw bad('That promotion code already exists');
    const promo = await Promotion.create({ ...req.body, code: String(code).toUpperCase() });
    await audit(req, 'admin.promotion.create', promo._id, { code: promo.code });
    ok(res.status(201), promo);
  })
);

adminRouter.patch(
  '/promotions/:id',
  ah(async (req, res) => {
    const promo = await Promotion.findByIdAndUpdate(req.params.id, req.body, { new: true });
    if (!promo) throw notFound('Promotion not found');
    await audit(req, 'admin.promotion.update', promo._id, req.body);
    ok(res, promo);
  })
);

adminRouter.delete(
  '/promotions/:id',
  ah(async (req, res) => {
    const promo = await Promotion.findById(req.params.id);
    if (!promo) throw notFound('Promotion not found');
    if (promo.claimedBy.length) throw bad('This promotion has claims. End it instead of deleting.');
    await promo.deleteOne();
    ok(res, { deleted: true });
  })
);

/* ------------------------------------------------------- dashboard extras */
adminRouter.get(
  '/dashboard',
  ah(async (_req, res) => {
    const [pendingKyc, reviewTx, openTickets, activeAlerts, recentUsers] = await Promise.all([
      User.countDocuments({ 'kyc.status': 'pending' }),
      WalletTx.countDocuments({ status: { $in: ['pending', 'review'] } }),
      Ticket.countDocuments({ status: { $in: ['open', 'in_progress'] } }),
      Alert.countDocuments({ status: 'active' }),
      User.find().sort({ createdAt: -1 }).limit(5).select('name email role status createdAt').lean(),
    ]);
    ok(res, { queues: { pendingKyc, reviewTx, openTickets, activeAlerts }, recentUsers });
  })
);

adminRouter.get(
  '/audit',
  ah(async (req, res) => {
    const { items, meta } = await listPaged(Audit, req.query.action ? { action: req.query.action } : {}, req.query);
    ok(res, items, meta);
  })
);

adminRouter.post(
  '/impersonation-token/:id',
  ah(async (req, res) => {
    const user = await User.findById(req.params.id);
    if (!user) throw notFound('User not found');
    await audit(req, 'admin.impersonate', user._id);
    ok(res, { note: 'Support-only read token', token: randomHex(24) });
  })
);
