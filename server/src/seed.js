import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { connectDb, disconnectDb } from './db.js';
import { Asset, Pair, User, Balance, Fee, Promotion, Order, WalletTx, Ticket, Notification, Alert } from './models.js';
import { seedCandles } from './market.js';
import { round } from './lib.js';

const ASSETS = [
  { symbol: 'USDT', name: 'TetherUS', kind: 'fiat', decimals: 2, withdrawFee: 1, minWithdraw: 10, logo: '₮' },
  { symbol: 'BTC', name: 'Bitcoin', decimals: 8, withdrawFee: 0.0004, minWithdraw: 0.001, logo: '₿' },
  { symbol: 'ETH', name: 'Ethereum', decimals: 8, withdrawFee: 0.004, minWithdraw: 0.01, logo: 'Ξ' },
  { symbol: 'SOL', name: 'Solana', decimals: 6, withdrawFee: 0.01, minWithdraw: 0.1, logo: '◎' },
  { symbol: 'BNB', name: 'BNB', decimals: 6, withdrawFee: 0.001, minWithdraw: 0.01, logo: 'B' },
  { symbol: 'XRP', name: 'XRP', decimals: 4, withdrawFee: 0.25, minWithdraw: 5, logo: 'X' },
  { symbol: 'ADA', name: 'Cardano', decimals: 4, withdrawFee: 1, minWithdraw: 10, logo: 'A' },
  { symbol: 'DOGE', name: 'Dogecoin', decimals: 4, withdrawFee: 4, minWithdraw: 50, logo: 'D' },
  { symbol: 'MATIC', name: 'Polygon', decimals: 4, withdrawFee: 0.5, minWithdraw: 5, logo: 'M' },
  { symbol: 'LINK', name: 'Chainlink', decimals: 4, withdrawFee: 0.2, minWithdraw: 1, logo: 'L' },
];

const PRICES = {
  BTC: 64250.4, ETH: 3145.22, SOL: 148.31, BNB: 578.9, XRP: 0.5312,
  ADA: 0.4471, DOGE: 0.1284, MATIC: 0.6832, LINK: 14.72,
};

const FEES = [
  { tier: 'VIP0', min30dVolume: 0, makerBps: 10, takerBps: 15, instantBps: 50, withdrawFlatUsd: 1 },
  { tier: 'VIP1', min30dVolume: 50000, makerBps: 8, takerBps: 12, instantBps: 40, withdrawFlatUsd: 0.8 },
  { tier: 'VIP2', min30dVolume: 250000, makerBps: 6, takerBps: 9, instantBps: 30, withdrawFlatUsd: 0.5 },
  { tier: 'VIP3', min30dVolume: 1000000, makerBps: 2, takerBps: 5, instantBps: 20, withdrawFlatUsd: 0 },
];

const PROMOS = [
  {
    code: 'WELCOME50',
    title: 'Deposit 500 USDT, get 50 USDT',
    description: 'New accounts get a 50 USDT trading bonus on their first qualifying deposit.',
    kind: 'deposit_bonus', rewardAsset: 'USDT', rewardAmount: 50, minDeposit: 500, audience: 'new',
  },
  {
    code: 'MAKER20',
    title: '20% off maker fees for 30 days',
    description: 'Applies automatically to every limit order that adds liquidity.',
    kind: 'fee_discount', discountBps: 20, audience: 'all',
  },
  {
    code: 'REFER25',
    title: 'Invite a friend, both get 25 USDT',
    description: 'Your referral must complete KYC and trade 100 USDT.',
    kind: 'referral', rewardAsset: 'USDT', rewardAmount: 25, audience: 'all',
  },
  {
    code: 'SOLDROP',
    title: 'SOL staking airdrop',
    description: 'Hold 10 SOL through the campaign window to qualify.',
    kind: 'airdrop', rewardAsset: 'SOL', rewardAmount: 0.5, audience: 'vip', status: 'draft',
  },
];

const USERS = [
  { name: 'System Admin', email: 'admin@cryptoplanet.io', password: 'Admin@12345', role: 'admin' },
  { name: 'Tien Trader', email: 'trader@cryptoplanet.io', password: 'Trader@12345', role: 'trader' },
  { name: 'Mia Viewer', email: 'viewer@cryptoplanet.io', password: 'Viewer@12345', role: 'viewer' },
];

export async function runSeed({ quiet = false, force = false } = {}) {
  const log = (...a) => !quiet && console.log(...a);

  const already = await Asset.countDocuments();
  if (already && !force) {
    log('[seed] database already populated, skipping');
    return { skipped: true };
  }
  if (force) {
    await Promise.all(
      [Asset, Pair, User, Balance, Fee, Promotion, Order, WalletTx, Ticket, Notification, Alert].map((M) => M.deleteMany({}))
    );
  }

  await Asset.insertMany(ASSETS);
  log(`[seed] ${ASSETS.length} assets`);

  const pairs = [];
  for (const [symbol, price] of Object.entries(PRICES)) {
    pairs.push({
      symbol: `${symbol}USDT`, base: symbol, quote: 'USDT',
      price, open24h: round(price * (0.97 + Math.random() * 0.06), 4),
      high24h: price * 1.02, low24h: price * 0.98,
      volume24h: round(Math.random() * 90000, 2),
      tickSize: price > 100 ? 0.01 : 0.0001,
      minNotional: 10,
      featured: ['BTC', 'ETH', 'SOL', 'BNB'].includes(symbol),
    });
  }
  // a couple of non-USDT books so cross-pair trading is real
  pairs.push({ symbol: 'ETHBTC', base: 'ETH', quote: 'BTC', price: round(PRICES.ETH / PRICES.BTC, 6), open24h: 0.049, minNotional: 0.0005, tickSize: 0.000001 });
  pairs.push({ symbol: 'SOLETH', base: 'SOL', quote: 'ETH', price: round(PRICES.SOL / PRICES.ETH, 6), open24h: 0.047, minNotional: 0.005, tickSize: 0.000001 });
  const createdPairs = await Pair.insertMany(pairs);
  createdPairs.forEach((p) => {
    p.change24h = round(((p.price - p.open24h) / p.open24h) * 100, 2);
  });
  await Promise.all(createdPairs.map((p) => p.save()));
  log(`[seed] ${createdPairs.length} trading pairs`);

  for (const p of createdPairs) await seedCandles(p.symbol, p.price, 240);
  log('[seed] 240 minutes of candle history per pair');

  await Fee.insertMany(FEES);
  await Promotion.insertMany(PROMOS.map((p) => ({ ...p, startsAt: new Date(), endsAt: new Date(Date.now() + 30 * 86400000) })));
  log(`[seed] ${FEES.length} fee tiers, ${PROMOS.length} promotions`);

  const created = {};
  for (const u of USERS) {
    created[u.role] = await User.create({
      name: u.name,
      email: u.email,
      passwordHash: await bcrypt.hash(u.password, 10),
      role: u.role,
      status: 'active',
      emailVerified: true,
      country: 'VN',
      kyc: u.role === 'trader' ? { level: 2, status: 'approved', fullLegalName: u.name, documentType: 'passport', documentNumber: 'P1234567', submittedAt: new Date(), reviewedAt: new Date() } : undefined,
      watchlist: u.role === 'viewer' ? ['BTCUSDT', 'ETHUSDT'] : ['BTCUSDT', 'SOLUSDT', 'ETHUSDT'],
      currencyPrefs: { fiat: 'USD', language: 'en', theme: 'dark' },
    });
  }
  log(`[seed] ${USERS.length} users`);

  // trader wallet
  const trader = created.trader;
  const holdings = { USDT: 25000, BTC: 0.42, ETH: 3.1, SOL: 48, BNB: 6.5, DOGE: 12000 };
  for (const [asset, amount] of Object.entries(holdings)) {
    await Balance.create({ user: trader._id, asset, available: amount });
  }
  await Balance.create({ user: created.admin._id, asset: 'USDT', available: 100000 });

  // history: filled orders, deposits, withdrawals, one pending withdrawal for admin review
  const now = Date.now();
  const sampleOrders = [];
  for (let i = 0; i < 24; i++) {
    const pair = createdPairs[i % 6];
    const side = i % 3 === 0 ? 'sell' : 'buy';
    const price = round(pair.price * (0.96 + Math.random() * 0.08), 4);
    const qty = round((Math.random() * 5000) / price, 6);
    const total = round(qty * price, 4);
    sampleOrders.push({
      user: trader._id, pair: pair.symbol, side,
      type: i % 4 === 0 ? 'limit' : 'market',
      kind: i % 7 === 0 ? 'instant' : 'spot',
      price: i % 4 === 0 ? price : undefined,
      quantity: qty, filledQuantity: qty, avgFillPrice: price,
      fee: round(total * 0.0015, 6), feeAsset: pair.quote, total,
      status: 'filled',
      createdAt: new Date(now - (i + 1) * 3600000),
    });
  }
  sampleOrders.push({
    user: trader._id, pair: 'BTCUSDT', side: 'buy', type: 'limit', kind: 'spot',
    price: round(PRICES.BTC * 0.9, 2), quantity: 0.05, filledQuantity: 0,
    fee: 4.3, feeAsset: 'USDT', total: round(PRICES.BTC * 0.9 * 0.05, 2), status: 'open',
  });
  await Order.insertMany(sampleOrders);

  await WalletTx.insertMany([
    { user: trader._id, type: 'deposit', asset: 'USDT', amount: 20000, status: 'completed', method: 'stripe', reference: 'DEP-SEED0001', createdAt: new Date(now - 12 * 86400000) },
    { user: trader._id, type: 'deposit', asset: 'BTC', amount: 0.25, status: 'completed', method: 'crypto', reference: 'DEP-SEED0002', createdAt: new Date(now - 9 * 86400000) },
    { user: trader._id, type: 'withdraw', asset: 'USDT', amount: 1500, fee: 1, status: 'completed', method: 'bank', reference: 'WDR-SEED0003', createdAt: new Date(now - 5 * 86400000) },
    { user: trader._id, type: 'withdraw', asset: 'ETH', amount: 0.6, fee: 0.004, status: 'review', method: 'crypto', address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F', network: 'ERC20', reference: 'WDR-SEED0004' },
    { user: trader._id, type: 'promotion', asset: 'USDT', amount: 50, status: 'completed', method: 'internal', reference: 'PROMO WELCOME50', createdAt: new Date(now - 11 * 86400000) },
  ]);

  await Alert.insertMany([
    { user: trader._id, pair: 'BTCUSDT', direction: 'above', targetPrice: round(PRICES.BTC * 1.05, 2) },
    { user: trader._id, pair: 'ETHUSDT', direction: 'below', targetPrice: round(PRICES.ETH * 0.95, 2) },
    { user: created.viewer._id, pair: 'SOLUSDT', direction: 'above', targetPrice: round(PRICES.SOL * 1.1, 2), repeat: true },
  ]);

  await Ticket.insertMany([
    {
      user: trader._id, subject: 'ETH withdrawal still under review', category: 'withdraw', priority: 'high',
      messages: [{ author: trader._id, authorRole: 'trader', body: 'My 0.6 ETH withdrawal has been in review for two hours. Can you check?' }],
    },
    {
      user: created.viewer._id, subject: 'How do I upgrade to a trading account?', category: 'account',
      messages: [{ author: created.viewer._id, authorRole: 'viewer', body: 'I can only view the market. What do I need to start trading?' }],
    },
  ]);

  await Notification.insertMany([
    { audience: 'all', title: 'Scheduled maintenance Sunday 02:00 UTC', body: 'Spot trading will pause for roughly 20 minutes.', level: 'warning', createdBy: created.admin._id },
    { audience: 'traders', title: 'MATIC/USDT is now live', body: 'Trade the new pair with zero maker fees this week.', level: 'info', createdBy: created.admin._id },
    { user: trader._id, title: 'KYC approved', body: 'Your identity verification was approved. Withdrawal limits lifted.', level: 'success' },
  ]);

  log('[seed] sample orders, wallet history, alerts, tickets and notifications');
  log('[seed] logins — admin@cryptoplanet.io / Admin@12345, trader@cryptoplanet.io / Trader@12345, viewer@cryptoplanet.io / Viewer@12345');
  return { seeded: true };
}

if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  (async () => {
    await connectDb();
    await runSeed({ force: process.argv.includes('--force') });
    await disconnectDb();
    process.exit(0);
  })();
}
