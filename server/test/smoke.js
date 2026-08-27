/**
 * End-to-end smoke test. Walks every function code in the Crypto Planet spec
 * against a running API and prints a pass/fail table grouped by role.
 *
 *   node test/smoke.js            # expects the API on :4000
 *   BASE=http://host:4000 node test/smoke.js
 */
const BASE = process.env.BASE || 'http://localhost:4000';

let pass = 0;
const failures = [];
const results = [];

async function api(method, path, { token, body, raw } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = raw ? text : null;
  }
  return { status: res.status, body: json, text };
}

async function check(code, label, fn) {
  try {
    const detail = await fn();
    pass++;
    results.push({ code, label, ok: true, detail: detail || '' });
  } catch (err) {
    failures.push({ code, label, message: err.message });
    results.push({ code, label, ok: false, detail: err.message });
  }
}

const expect = (cond, msg) => {
  if (!cond) throw new Error(msg);
};
const expectStatus = (res, want, msg) =>
  expect(res.status === want, `${msg} — expected ${want}, got ${res.status} ${JSON.stringify(res.body)?.slice(0, 200)}`);

const run = async () => {
  const tokens = {};
  console.log(`\nCrypto Planet — end-to-end smoke test against ${BASE}\n${'='.repeat(72)}`);

  /* ------------------------------------------------------------ health */
  await check('SYS', 'API health', async () => {
    const r = await api('GET', '/api/health');
    expectStatus(r, 200, 'health');
    return r.body.data.status;
  });

  /* ============================================== auth / registration */
  const newEmail = `qa+${Date.now()}@cryptoplanet.io`;
  let newToken = null;

  await check('TRD-REG01', 'Register a trader account', async () => {
    const r = await api('POST', '/api/auth/register', {
      body: { name: 'QA Trader', email: newEmail, password: 'Passw0rd!23', confirmPassword: 'Passw0rd!23', role: 'trader' },
    });
    expectStatus(r, 201, 'register');
    expect(r.body.data.verification.code, 'no confirmation code returned');
    return `pending verification, code ${r.body.data.verification.code}`;
  });

  await check('TRD-REG01', 'Reject mismatched password confirmation', async () => {
    const r = await api('POST', '/api/auth/register', {
      body: { name: 'X', email: `x${Date.now()}@t.io`, password: 'Passw0rd!23', confirmPassword: 'nope1234' },
    });
    expectStatus(r, 400, 'mismatch');
    return r.body.error.message;
  });

  await check('TRD-REG01', 'Reject duplicate email', async () => {
    const r = await api('POST', '/api/auth/register', {
      body: { name: 'Dup', email: newEmail, password: 'Passw0rd!23' },
    });
    expectStatus(r, 400, 'duplicate');
    return r.body.error.message;
  });

  await check('TRD-REG01', 'Confirm registration with the emailed code', async () => {
    const resend = await api('POST', '/api/auth/resend-code', { body: { email: newEmail } });
    const code = resend.body.data.code;
    const bad = await api('POST', '/api/auth/verify', { body: { email: newEmail, code: '000000' } });
    expectStatus(bad, 400, 'wrong code should fail');
    const r = await api('POST', '/api/auth/verify', { body: { email: newEmail, code } });
    expectStatus(r, 200, 'verify');
    newToken = r.body.data.token;
    return 'verified and signed in';
  });

  await check('TRD-LOG01', 'Login with seeded trader', async () => {
    const r = await api('POST', '/api/auth/login', { body: { email: 'trader@cryptoplanet.io', password: 'Trader@12345' } });
    expectStatus(r, 200, 'login');
    tokens.trader = r.body.data.token;
    return r.body.data.user.email;
  });

  await check('TRD-LOG01', 'Reject a wrong password', async () => {
    const r = await api('POST', '/api/auth/login', { body: { email: 'trader@cryptoplanet.io', password: 'wrong' } });
    expectStatus(r, 400, 'bad password');
    return r.body.error.message;
  });

  await check('VWR-LOG01', 'Login as viewer', async () => {
    const r = await api('POST', '/api/auth/login', { body: { email: 'viewer@cryptoplanet.io', password: 'Viewer@12345' } });
    expectStatus(r, 200, 'viewer login');
    tokens.viewer = r.body.data.token;
    return r.body.data.user.role;
  });

  await check('AD-LOG', 'Login as admin', async () => {
    const r = await api('POST', '/api/auth/login', { body: { email: 'admin@cryptoplanet.io', password: 'Admin@12345' } });
    expectStatus(r, 200, 'admin login');
    tokens.admin = r.body.data.token;
    return r.body.data.user.role;
  });

  await check('AUTH', 'Password recovery flow', async () => {
    const f = await api('POST', '/api/auth/forgot-password', { body: { email: newEmail } });
    expectStatus(f, 200, 'forgot');
    const r = await api('POST', '/api/auth/reset-password', {
      body: { email: newEmail, code: f.body.data.code, password: 'NewPassw0rd!23' },
    });
    expectStatus(r, 200, 'reset');
    const l = await api('POST', '/api/auth/login', { body: { email: newEmail, password: 'NewPassw0rd!23' } });
    expectStatus(l, 200, 'login with new password');
    newToken = l.body.data.token;
    return 'code issued, password reset, new login works';
  });

  await check('AUTH', 'Anonymous request is rejected', async () => {
    const r = await api('GET', '/api/profile');
    expectStatus(r, 401, 'anonymous');
    return r.body.error.message;
  });

  /* ================================================= market / viewer */
  let pairSymbol = 'BTCUSDT';

  await check('VWR-VEW01', 'Market info — list trading pairs', async () => {
    const r = await api('GET', '/api/market/pairs?limit=50');
    expectStatus(r, 200, 'pairs');
    expect(r.body.data.length >= 10, 'expected at least 10 pairs');
    pairSymbol = r.body.data[0].symbol;
    return `${r.body.data.length} pairs, top by volume ${pairSymbol}`;
  });

  await check('VWR-VEW01', 'Live ticker prices', async () => {
    const r = await api('GET', '/api/market/ticker');
    expectStatus(r, 200, 'ticker');
    const btc = r.body.data.find((t) => t.symbol === 'BTCUSDT');
    expect(btc && btc.price > 0, 'BTCUSDT has no price');
    return `BTCUSDT ${btc.price}`;
  });

  await check('VWR-CHRT01', 'Chart candles, 1m and aggregated 1h', async () => {
    const m1 = await api('GET', '/api/market/candles/BTCUSDT?interval=1m&limit=120');
    expectStatus(m1, 200, 'candles 1m');
    expect(m1.body.data.length > 50, 'not enough 1m candles');
    const h1 = await api('GET', '/api/market/candles/BTCUSDT?interval=1h&limit=240');
    expectStatus(h1, 200, 'candles 1h');
    expect(h1.body.data.length < m1.body.data.length, 'aggregation did not reduce candle count');
    const c = h1.body.data[0];
    expect(c.high >= c.low && c.high >= c.open, 'candle OHLC is inconsistent');
    return `${m1.body.data.length} × 1m, ${h1.body.data.length} × 1h`;
  });

  await check('VWR-VEW01', 'Order book depth', async () => {
    const r = await api('GET', '/api/market/depth/BTCUSDT?levels=10');
    expectStatus(r, 200, 'depth');
    expect(r.body.data.asks[0].price > r.body.data.bids[0].price, 'ask is not above bid');
    return `${r.body.data.asks.length} asks / ${r.body.data.bids.length} bids`;
  });

  await check('VWR-VEW01', 'Pair detail with both assets', async () => {
    const r = await api('GET', '/api/market/pairs/ETHUSDT');
    expectStatus(r, 200, 'pair detail');
    expect(r.body.data.baseAsset.symbol === 'ETH', 'base asset missing');
    return `${r.body.data.pair.symbol} @ ${r.body.data.pair.price}`;
  });

  await check('VWR-VEW01', 'Unknown pair returns 404', async () => {
    const r = await api('GET', '/api/market/pairs/NOPEUSDT');
    expectStatus(r, 404, 'unknown pair');
    return r.body.error.message;
  });

  /* ================================================ trader: trading */
  let openOrderId = null;

  await check('TRD-TRD01', 'Buy crypto at market', async () => {
    const before = await api('GET', '/api/wallet/balances', { token: tokens.trader });
    const btcBefore = before.body.data.assets.find((a) => a.asset === 'BTC').total;
    const r = await api('POST', '/api/trade/orders', {
      token: tokens.trader,
      body: { pair: 'BTCUSDT', side: 'buy', type: 'market', quantity: 0.01 },
    });
    expectStatus(r, 201, 'market buy');
    expect(r.body.data.status === 'filled', 'market order did not fill');
    const after = await api('GET', '/api/wallet/balances', { token: tokens.trader });
    const btcAfter = after.body.data.assets.find((a) => a.asset === 'BTC').total;
    expect(Math.abs(btcAfter - btcBefore - 0.01) < 1e-6, `BTC balance did not increase by 0.01 (${btcBefore} -> ${btcAfter})`);
    return `filled 0.01 BTC @ ${r.body.data.avgFillPrice}, fee ${r.body.data.fee} USDT`;
  });

  await check('TRD-TRD02', 'Sell crypto at market', async () => {
    const r = await api('POST', '/api/trade/orders', {
      token: tokens.trader,
      body: { pair: 'SOLUSDT', side: 'sell', type: 'market', quantity: 2 },
    });
    expectStatus(r, 201, 'market sell');
    expect(r.body.data.status === 'filled', 'sell did not fill');
    return `sold 2 SOL @ ${r.body.data.avgFillPrice}`;
  });

  await check('TRD-TRD01', 'Reject a buy with insufficient balance', async () => {
    const r = await api('POST', '/api/trade/orders', {
      token: tokens.trader,
      body: { pair: 'BTCUSDT', side: 'buy', type: 'market', quantity: 999 },
    });
    expectStatus(r, 400, 'insufficient funds');
    return r.body.error.message;
  });

  await check('TRD-TRD01', 'Reject an order below minimum notional', async () => {
    const r = await api('POST', '/api/trade/orders', {
      token: tokens.trader,
      body: { pair: 'BTCUSDT', side: 'buy', type: 'market', quantity: 0.00001 },
    });
    expectStatus(r, 400, 'min notional');
    return r.body.error.message;
  });

  await check('TRD-TRD01', 'Place a resting limit order', async () => {
    const ticker = await api('GET', '/api/market/ticker');
    const price = ticker.body.data.find((t) => t.symbol === 'BTCUSDT').price;
    const r = await api('POST', '/api/trade/orders', {
      token: tokens.trader,
      body: { pair: 'BTCUSDT', side: 'buy', type: 'limit', price: Math.round(price * 0.8), quantity: 0.01 },
    });
    expectStatus(r, 201, 'limit order');
    expect(r.body.data.status === 'open', `limit order should rest, got ${r.body.data.status}`);
    openOrderId = r.body.data._id;
    return `open @ ${r.body.data.price}`;
  });

  await check('TRD-TRD03', 'Swap one crypto for another', async () => {
    const q = await api('GET', '/api/trade/swap/quote?fromAsset=ETH&toAsset=SOL&fromAmount=0.5', { token: tokens.trader });
    expectStatus(q, 200, 'swap quote');
    const r = await api('POST', '/api/trade/swap', {
      token: tokens.trader,
      body: { fromAsset: 'ETH', toAsset: 'SOL', fromAmount: 0.5 },
    });
    expectStatus(r, 201, 'swap');
    expect(r.body.data.toAmount > 0, 'swap produced nothing');
    return `0.5 ETH -> ${r.body.data.toAmount} SOL @ ${r.body.data.rate}`;
  });

  await check('TRD-TRD03', 'Reject swapping an asset into itself', async () => {
    const r = await api('POST', '/api/trade/swap', { token: tokens.trader, body: { fromAsset: 'ETH', toAsset: 'ETH', fromAmount: 1 } });
    expectStatus(r, 400, 'self swap');
    return r.body.error.message;
  });

  await check('TRD-TRD04', 'Cancel a pending order and unlock funds', async () => {
    const r = await api('DELETE', `/api/trade/orders/${openOrderId}`, { token: tokens.trader });
    expectStatus(r, 200, 'cancel');
    expect(r.body.data.status === 'cancelled', 'order not cancelled');
    const again = await api('DELETE', `/api/trade/orders/${openOrderId}`, { token: tokens.trader });
    expectStatus(again, 400, 'double cancel should fail');
    return 'cancelled once, second attempt rejected';
  });

  await check('TRD-TRD05', 'Transaction history with filters', async () => {
    const all = await api('GET', '/api/trade/orders?limit=100', { token: tokens.trader });
    expectStatus(all, 200, 'order history');
    expect(all.body.data.length > 10, 'expected seeded order history');
    const filled = await api('GET', '/api/trade/orders?status=filled&limit=5', { token: tokens.trader });
    expect(filled.body.data.every((o) => o.status === 'filled'), 'status filter leaked other statuses');
    const swaps = await api('GET', '/api/trade/orders?kind=swap', { token: tokens.trader });
    expect(swaps.body.data.length >= 1, 'swap not in history');
    return `${all.body.meta.total} orders, ${swaps.body.data.length} swap(s)`;
  });

  await check('TRD-ASST01', 'Portfolio valuation and allocation', async () => {
    const r = await api('GET', '/api/trade/portfolio', { token: tokens.trader });
    expectStatus(r, 200, 'portfolio');
    expect(r.body.data.totalValueUsd > 0, 'portfolio has no value');
    const alloc = r.body.data.holdings.reduce((s, h) => s + h.allocation, 0);
    expect(Math.abs(alloc - 100) < 1.5, `allocation should total ~100%, got ${alloc}`);
    return `$${r.body.data.totalValueUsd} across ${r.body.data.holdings.length} assets`;
  });

  await check('TRD-VEW', 'Watchlist add and remove', async () => {
    const add = await api('POST', '/api/trade/watchlist', { token: tokens.trader, body: { symbol: 'DOGEUSDT' } });
    expectStatus(add, 200, 'watchlist add');
    expect(add.body.data.includes('DOGEUSDT'), 'symbol not added');
    const list = await api('GET', '/api/trade/watchlist', { token: tokens.trader });
    expect(list.body.data.some((p) => p.symbol === 'DOGEUSDT'), 'watchlist did not return the pair');
    const del = await api('DELETE', '/api/trade/watchlist/DOGEUSDT', { token: tokens.trader });
    expect(!del.body.data.includes('DOGEUSDT'), 'symbol not removed');
    return `${list.body.data.length} pairs watched`;
  });

  /* =========================================== role separation (viewer) */
  await check('VWR-RBAC', 'Viewer cannot buy', async () => {
    const r = await api('POST', '/api/trade/orders', {
      token: tokens.viewer,
      body: { pair: 'BTCUSDT', side: 'buy', type: 'market', quantity: 0.01 },
    });
    expectStatus(r, 403, 'viewer buy must be forbidden');
    return r.body.error.message;
  });

  await check('VWR-RBAC', 'Viewer cannot swap or withdraw', async () => {
    const swap = await api('POST', '/api/trade/swap', { token: tokens.viewer, body: { fromAsset: 'ETH', toAsset: 'SOL', fromAmount: 1 } });
    expectStatus(swap, 403, 'viewer swap');
    const wd = await api('POST', '/api/wallet/withdraw', { token: tokens.viewer, body: { asset: 'USDT', amount: 10, address: 'x' } });
    expectStatus(wd, 403, 'viewer withdraw');
    return 'both blocked';
  });

  await check('VWR-RBAC', 'Viewer cannot reach admin endpoints', async () => {
    const r = await api('GET', '/api/admin/users', { token: tokens.viewer });
    expectStatus(r, 403, 'viewer admin');
    return r.body.error.message;
  });

  await check('VWR-VEW01', 'Viewer can read the market and their portfolio', async () => {
    const m = await api('GET', '/api/market/pairs', { token: tokens.viewer });
    expectStatus(m, 200, 'viewer market');
    const p = await api('GET', '/api/trade/portfolio', { token: tokens.viewer });
    expectStatus(p, 200, 'viewer portfolio');
    return 'read access intact';
  });

  /* ================================================= alerts (both roles) */
  let alertId = null;
  await check('TRD-ALRT01', 'Create, update and delete a price alert', async () => {
    const c = await api('POST', '/api/alerts', { token: tokens.trader, body: { pair: 'BTCUSDT', direction: 'above', targetPrice: 999999 } });
    expectStatus(c, 201, 'create alert');
    alertId = c.body.data._id;
    const u = await api('PATCH', `/api/alerts/${alertId}`, { token: tokens.trader, body: { targetPrice: 888888, repeat: true } });
    expectStatus(u, 200, 'update alert');
    expect(u.body.data.targetPrice === 888888, 'target not updated');
    const d = await api('DELETE', `/api/alerts/${alertId}`, { token: tokens.trader });
    expectStatus(d, 200, 'delete alert');
    return 'created, updated, deleted';
  });

  await check('TRD-ALRT01', 'Reject an invalid alert direction', async () => {
    const r = await api('POST', '/api/alerts', { token: tokens.trader, body: { pair: 'BTCUSDT', direction: 'sideways', targetPrice: 10 } });
    expectStatus(r, 400, 'bad direction');
    return r.body.error.message;
  });

  await check('VWR-ALRT01', 'Viewer can set a price alert', async () => {
    const r = await api('POST', '/api/alerts', { token: tokens.viewer, body: { pair: 'ETHUSDT', direction: 'below', targetPrice: 1 } });
    expectStatus(r, 201, 'viewer alert');
    await api('DELETE', `/api/alerts/${r.body.data._id}`, { token: tokens.viewer });
    return 'allowed';
  });

  await check('TRD-ALRT01', 'A crossed alert fires and notifies', async () => {
    const t = await api('GET', '/api/market/ticker');
    const price = t.body.data.find((x) => x.symbol === 'BTCUSDT').price;
    const c = await api('POST', '/api/alerts', {
      token: tokens.trader,
      body: { pair: 'BTCUSDT', direction: 'below', targetPrice: Math.round(price * 1.5) },
    });
    // the price engine ticks every few seconds; wait for one pass
    await new Promise((r) => setTimeout(r, 4500));
    const list = await api('GET', '/api/alerts?status=triggered', { token: tokens.trader });
    const hit = list.body.data.find((a) => a._id === c.body.data._id);
    expect(hit, 'alert did not trigger within one tick');
    const notes = await api('GET', '/api/notifications?limit=5', { token: tokens.trader });
    expect(notes.body.data.some((n) => n.title.includes('BTCUSDT')), 'no alert notification created');
    return `triggered at ${hit.lastPrice}`;
  });

  /* ====================================================== wallet / money */
  await check('TRD-FIN01', 'Deposit credits the wallet', async () => {
    const before = await api('GET', '/api/wallet/balances', { token: tokens.trader });
    const usdtBefore = before.body.data.assets.find((a) => a.asset === 'USDT').available;
    const r = await api('POST', '/api/wallet/deposit', { token: tokens.trader, body: { asset: 'USDT', amount: 2500, method: 'bank' } });
    expectStatus(r, 201, 'deposit');
    const after = await api('GET', '/api/wallet/balances', { token: tokens.trader });
    const usdtAfter = after.body.data.assets.find((a) => a.asset === 'USDT').available;
    expect(Math.abs(usdtAfter - usdtBefore - 2500) < 0.01, `USDT did not increase by 2500 (${usdtBefore} -> ${usdtAfter})`);
    return `+2500 USDT via ${r.body.data.provider}`;
  });

  await check('TRD-FIN01', 'Stripe configuration is reported', async () => {
    const r = await api('GET', '/api/payments/config');
    expectStatus(r, 200, 'payments config');
    return `mode: ${r.body.data.mode}`;
  });

  await check('TRD-FIN01', 'Withdrawal debits funds and queues for review', async () => {
    const r = await api('POST', '/api/wallet/withdraw', {
      token: tokens.trader,
      body: { asset: 'USDT', amount: 200, method: 'bank' },
    });
    expectStatus(r, 201, 'withdraw');
    expect(r.body.data.status === 'review', `expected review status, got ${r.body.data.status}`);
    withdrawId = r.body.data._id;
    return `queued ${r.body.data.reference}`;
  });

  await check('TRD-FIN01', 'Reject a withdrawal below the minimum', async () => {
    const r = await api('POST', '/api/wallet/withdraw', { token: tokens.trader, body: { asset: 'USDT', amount: 1, method: 'bank' } });
    expectStatus(r, 400, 'min withdraw');
    return r.body.error.message;
  });

  await check('TRD-FIN01', 'Wallet history filters by type', async () => {
    const r = await api('GET', '/api/wallet/transactions?type=deposit&limit=50', { token: tokens.trader });
    expectStatus(r, 200, 'wallet history');
    expect(r.body.data.every((t) => t.type === 'deposit'), 'type filter leaked');
    return `${r.body.meta.total} deposits`;
  });

  await check('TRD-FIN01', 'Add card, bank and UPI payment methods', async () => {
    const card = await api('POST', '/api/wallet/payment-methods', {
      token: tokens.trader,
      body: { kind: 'card', number: '4242424242424242', expMonth: 12, expYear: 2030 },
    });
    expectStatus(card, 201, 'add card');
    expect(card.body.data.brand === 'Visa' && card.body.data.last4 === '4242', 'card not parsed');
    const bank = await api('POST', '/api/wallet/payment-methods', {
      token: tokens.trader,
      body: { kind: 'bank', bankName: 'Vietcombank', accountName: 'Tien Le', accountNumber: '0123456789', ifsc: 'VCB0001' },
    });
    expectStatus(bank, 201, 'add bank');
    const upi = await api('POST', '/api/wallet/payment-methods', { token: tokens.trader, body: { kind: 'upi', upiId: 'tien@okaxis' } });
    expectStatus(upi, 201, 'add upi');
    const badCard = await api('POST', '/api/wallet/payment-methods', { token: tokens.trader, body: { kind: 'card', number: '123', expMonth: 1, expYear: 2030 } });
    expectStatus(badCard, 400, 'invalid card must be rejected');
    const setDefault = await api('PATCH', `/api/wallet/payment-methods/${bank.body.data._id}/default`, { token: tokens.trader });
    expect(setDefault.body.data.find((m) => m._id === bank.body.data._id).isDefault, 'default not set');
    const del = await api('DELETE', `/api/wallet/payment-methods/${upi.body.data._id}`, { token: tokens.trader });
    expectStatus(del, 200, 'delete method');
    return 'Visa ****4242, Vietcombank (default), UPI added then removed';
  });

  /* ======================================================= profile */
  await check('TRD-ACC01', 'Update profile details', async () => {
    const r = await api('PATCH', '/api/profile', { token: tokens.trader, body: { name: 'Tien Trader', phone: '+84900000000', country: 'VN' } });
    expectStatus(r, 200, 'profile update');
    return r.body.data.phone;
  });

  await check('TRD-ACC01', 'Change password with the current one verified', async () => {
    const wrong = await api('POST', '/api/profile/password', { token: newToken, body: { currentPassword: 'nope', newPassword: 'Another!2345' } });
    expectStatus(wrong, 400, 'wrong current password');
    const r = await api('POST', '/api/profile/password', {
      token: newToken,
      body: { currentPassword: 'NewPassw0rd!23', newPassword: 'Another!2345', confirmPassword: 'Another!2345' },
    });
    expectStatus(r, 200, 'password change');
    return 'rotated';
  });

  await check('TRD-ACC01', 'Toggle two-factor and anti-phishing code', async () => {
    const r = await api('PATCH', '/api/profile/security', { token: tokens.trader, body: { twoFactorEnabled: true, antiPhishingCode: 'PLANET' } });
    expectStatus(r, 200, 'security');
    expect(r.body.data.twoFactorEnabled === true, '2FA not enabled');
    expect(Array.isArray(r.body.data.loginHistory), 'no login history');
    return `2FA on, ${r.body.data.loginHistory.length} login records`;
  });

  await check('TRD-ACC01', 'Save notification and currency preferences', async () => {
    const r = await api('PATCH', '/api/profile/preferences', {
      token: tokens.trader,
      body: { notificationPrefs: { promotions: true, channel: 'email' }, currencyPrefs: { fiat: 'VND', language: 'vi', theme: 'light' } },
    });
    expectStatus(r, 200, 'preferences');
    expect(r.body.data.currencyPrefs.fiat === 'VND', 'fiat not saved');
    return 'VND / vi / light, promo emails on';
  });

  await check('TRD-ACC01', 'Submit KYC verification', async () => {
    const r = await api('POST', '/api/profile/kyc', {
      token: newToken,
      body: { fullLegalName: 'QA Trader', documentType: 'passport', documentNumber: 'B9876543', dateOfBirth: '1998-03-11' },
    });
    expectStatus(r, 201, 'kyc submit');
    expect(r.body.data.status === 'pending', 'kyc not pending');
    const dup = await api('POST', '/api/profile/kyc', {
      token: newToken,
      body: { fullLegalName: 'QA Trader', documentType: 'passport', documentNumber: 'B9876543' },
    });
    expectStatus(dup, 400, 'duplicate kyc should be rejected');
    return 'pending review, duplicate blocked';
  });

  await check('TRD-ACC01', 'Create and revoke an API key', async () => {
    const c = await api('POST', '/api/profile/api-keys', { token: tokens.trader, body: { label: 'QA bot', permissions: ['read', 'trade'] } });
    expectStatus(c, 201, 'api key create');
    expect(c.body.data.secret && c.body.data.key.startsWith('cp_'), 'key/secret missing');
    const badPerm = await api('POST', '/api/profile/api-keys', { token: tokens.trader, body: { label: 'x', permissions: ['root'] } });
    expectStatus(badPerm, 400, 'invalid permission');
    const r = await api('DELETE', `/api/profile/api-keys/${c.body.data._id}`, { token: tokens.trader });
    expectStatus(r, 200, 'revoke');
    return `${c.body.data.key.slice(0, 12)}… revoked`;
  });

  /* ======================================================== support */
  let ticketId = null;
  await check('TRD-SPT01', 'Raise a support request and reply on it', async () => {
    const c = await api('POST', '/api/support/tickets', {
      token: tokens.trader,
      body: { subject: 'Smoke test ticket', body: 'Checking the support flow.', category: 'trading', priority: 'normal' },
    });
    expectStatus(c, 201, 'ticket create');
    ticketId = c.body.data._id;
    const m = await api('POST', `/api/support/tickets/${ticketId}/messages`, { token: tokens.trader, body: { body: 'Adding more detail.' } });
    expectStatus(m, 201, 'ticket message');
    expect(m.body.data.messages.length === 2, 'message not appended');
    return `ticket ${ticketId.slice(-6)} with 2 messages`;
  });

  await check('VWR-SPT01', 'Viewer can raise a support request', async () => {
    const r = await api('POST', '/api/support/tickets', { token: tokens.viewer, body: { subject: 'Upgrade to trading', body: 'How?' } });
    expectStatus(r, 201, 'viewer ticket');
    return 'allowed';
  });

  await check('TRD-SPT01', 'A ticket is private to its owner', async () => {
    const r = await api('GET', `/api/support/tickets/${ticketId}`, { token: tokens.viewer });
    expectStatus(r, 404, 'cross-user ticket read');
    return 'not visible to other users';
  });

  /* ===================================================== promotions */
  await check('TRD-PRM01', 'Browse and claim a promotion', async () => {
    const list = await api('GET', '/api/promotions');
    expectStatus(list, 200, 'promotions');
    expect(list.body.data.length >= 3, 'expected seeded promotions');
    const claim = await api('POST', '/api/promotions/REFER25/claim', { token: tokens.trader });
    // a repeat run against a warm database will already hold the claim
    const firstClaim = claim.status === 200;
    expect(firstClaim || claim.body.error.message.includes('already claimed'), `claim failed: ${JSON.stringify(claim.body)}`);
    const again = await api('POST', '/api/promotions/REFER25/claim', { token: tokens.trader });
    expectStatus(again, 400, 'double claim must fail');
    return `${list.body.data.length} live, REFER25 ${firstClaim ? `paid ${claim.body.data.reward.amount} USDT` : 'already held'}, second claim blocked`;
  });

  /* ================================================== notifications */
  await check('NOTIF', 'Inbox lists broadcasts and marks them read', async () => {
    const r = await api('GET', '/api/notifications?limit=20', { token: tokens.trader });
    expectStatus(r, 200, 'notifications');
    expect(r.body.data.length > 0, 'inbox empty');
    const read = await api('PATCH', `/api/notifications/${r.body.data[0]._id}/read`, { token: tokens.trader });
    expectStatus(read, 200, 'mark read');
    const all = await api('POST', '/api/notifications/read-all', { token: tokens.trader });
    expectStatus(all, 200, 'read all');
    return `${r.body.meta.total} messages, ${r.body.meta.unread} were unread`;
  });

  /* ============================================================ admin */
  let createdUserId = null;
  let createdAssetId = null;
  let createdPairId = null;
  let promoId = null;

  await check('AD-ADM01', 'List, filter, create, update and delete users', async () => {
    const list = await api('GET', '/api/admin/users?limit=50', { token: tokens.admin });
    expectStatus(list, 200, 'user list');
    const filtered = await api('GET', '/api/admin/users?role=viewer', { token: tokens.admin });
    expect(filtered.body.data.every((u) => u.role === 'viewer'), 'role filter leaked');
    const search = await api('GET', '/api/admin/users?q=trader', { token: tokens.admin });
    expect(search.body.data.length >= 1, 'search returned nothing');

    const c = await api('POST', '/api/admin/users', {
      token: tokens.admin,
      body: { name: 'Temp Staff', email: `temp${Date.now()}@cryptoplanet.io`, password: 'Temp@12345', role: 'viewer' },
    });
    expectStatus(c, 201, 'user create');
    createdUserId = c.body.data._id;
    const u = await api('PATCH', `/api/admin/users/${createdUserId}`, { token: tokens.admin, body: { status: 'suspended' } });
    expect(u.body.data.status === 'suspended', 'status not updated');
    const detail = await api('GET', `/api/admin/users/${createdUserId}`, { token: tokens.admin });
    expectStatus(detail, 200, 'user detail');
    const d = await api('DELETE', `/api/admin/users/${createdUserId}`, { token: tokens.admin });
    expectStatus(d, 200, 'user delete');
    return `${list.body.meta.total} users; created, suspended and deleted one`;
  });

  await check('AD-ADM01', 'Admin cannot delete their own account', async () => {
    const me = await api('GET', '/api/auth/me', { token: tokens.admin });
    const r = await api('DELETE', `/api/admin/users/${me.body.data._id}`, { token: tokens.admin });
    expectStatus(r, 400, 'self delete');
    return r.body.error.message;
  });

  await check('AD-ADM01', 'Approve a pending KYC request', async () => {
    const pending = await api('GET', '/api/admin/users?kyc=pending', { token: tokens.admin });
    expect(pending.body.data.length >= 1, 'no pending KYC to approve');
    const r = await api('PATCH', `/api/admin/users/${pending.body.data[0]._id}`, { token: tokens.admin, body: { kycStatus: 'approved' } });
    expectStatus(r, 200, 'kyc approve');
    expect(r.body.data.kyc.status === 'approved', 'kyc not approved');
    return `approved ${pending.body.data[0].email}`;
  });

  await check('AD-ADM02', 'Review the withdrawal queue', async () => {
    const queue = await api('GET', '/api/admin/transactions?status=review', { token: tokens.admin });
    expectStatus(queue, 200, 'review queue');
    expect(queue.body.data.length >= 1, 'nothing queued for review');
    const target = queue.body.data.find((t) => t._id === withdrawId) || queue.body.data[0];
    const r = await api('PATCH', `/api/admin/transactions/${target._id}/review`, {
      token: tokens.admin,
      body: { decision: 'approve', note: 'Verified by smoke test' },
    });
    expectStatus(r, 200, 'approve withdrawal');
    expect(r.body.data.status === 'completed', 'not completed');
    const again = await api('PATCH', `/api/admin/transactions/${target._id}/review`, { token: tokens.admin, body: { decision: 'reject' } });
    expectStatus(again, 400, 'double review must fail');
    return `approved ${target.reference}`;
  });

  await check('AD-ADM02', 'Rejecting a withdrawal refunds the trader', async () => {
    const w = await api('POST', '/api/wallet/withdraw', { token: tokens.trader, body: { asset: 'USDT', amount: 300, method: 'bank' } });
    const before = await api('GET', '/api/wallet/balances', { token: tokens.trader });
    const usdtBefore = before.body.data.assets.find((a) => a.asset === 'USDT').available;
    const r = await api('PATCH', `/api/admin/transactions/${w.body.data._id}/review`, {
      token: tokens.admin,
      body: { decision: 'reject', note: 'Bank details mismatch' },
    });
    expectStatus(r, 200, 'reject withdrawal');
    const after = await api('GET', '/api/wallet/balances', { token: tokens.trader });
    const usdtAfter = after.body.data.assets.find((a) => a.asset === 'USDT').available;
    expect(usdtAfter > usdtBefore, `refund not credited (${usdtBefore} -> ${usdtAfter})`);
    return `refunded ${(usdtAfter - usdtBefore).toFixed(2)} USDT`;
  });

  await check('AD-ADM03', 'Manage listed assets', async () => {
    const list = await api('GET', '/api/admin/assets', { token: tokens.admin });
    expectStatus(list, 200, 'asset list');
    expect(list.body.data.some((a) => a.customerHoldings > 0), 'no customer holdings computed');
    const c = await api('POST', '/api/admin/assets', { token: tokens.admin, body: { symbol: 'AVAX', name: 'Avalanche', withdrawFee: 0.1, minWithdraw: 1 } });
    expectStatus(c, 201, 'asset create');
    createdAssetId = c.body.data._id;
    const dup = await api('POST', '/api/admin/assets', { token: tokens.admin, body: { symbol: 'AVAX', name: 'Dup' } });
    expectStatus(dup, 400, 'duplicate asset');
    const u = await api('PATCH', `/api/admin/assets/${createdAssetId}`, { token: tokens.admin, body: { withdrawEnabled: false } });
    expect(u.body.data.withdrawEnabled === false, 'asset not updated');
    return `${list.body.data.length} assets, AVAX listed with withdrawals disabled`;
  });

  await check('AD-ADM04', 'Manage trading pairs', async () => {
    const c = await api('POST', '/api/admin/pairs', { token: tokens.admin, body: { base: 'AVAX', quote: 'USDT', price: 28.4 } });
    expectStatus(c, 201, 'pair create');
    createdPairId = c.body.data._id;
    const candles = await api('GET', '/api/market/candles/AVAXUSDT?limit=50');
    expect(candles.body.data.length > 10, 'new pair has no chart history');
    const missing = await api('POST', '/api/admin/pairs', { token: tokens.admin, body: { base: 'NOPE', quote: 'USDT', price: 1 } });
    expectStatus(missing, 400, 'unlisted asset must be rejected');
    const u = await api('PATCH', `/api/admin/pairs/${createdPairId}`, { token: tokens.admin, body: { status: 'halted' } });
    expect(u.body.data.status === 'halted', 'pair not halted');
    const trade = await api('POST', '/api/trade/orders', { token: tokens.trader, body: { pair: 'AVAXUSDT', side: 'buy', type: 'market', quantity: 1 } });
    expectStatus(trade, 400, 'halted pair must not trade');
    const d = await api('DELETE', `/api/admin/pairs/${createdPairId}`, { token: tokens.admin });
    expectStatus(d, 200, 'pair delete');
    return 'AVAXUSDT created with candles, halted, then delisted';
  });

  await check('AD-ADM03', 'An asset used by a pair cannot be deleted', async () => {
    const pairs = await api('GET', '/api/admin/pairs', { token: tokens.admin });
    const btc = (await api('GET', '/api/admin/assets', { token: tokens.admin })).body.data.find((a) => a.symbol === 'BTC');
    const r = await api('DELETE', `/api/admin/assets/${btc._id}`, { token: tokens.admin });
    expectStatus(r, 400, 'asset in use');
    await api('DELETE', `/api/admin/assets/${createdAssetId}`, { token: tokens.admin });
    return `${pairs.body.data.length} pairs guard their assets`;
  });

  await check('AD-ADM05', 'Reports and CSV export', async () => {
    const r = await api('GET', '/api/admin/reports/overview?days=30', { token: tokens.admin });
    expectStatus(r, 200, 'reports');
    const t = r.body.data.totals;
    expect(t.users >= 3 && t.orders > 10, 'report totals look wrong');
    expect(r.body.data.topPairs.length > 0, 'no top pairs');
    expect(r.body.data.daily.length > 0, 'no daily series');
    const csv = await api('GET', '/api/admin/reports/export?kind=orders', { token: tokens.admin, raw: true });
    expectStatus(csv, 200, 'csv export');
    expect(csv.text.split('\n').length > 5 && csv.text.startsWith('id,'), 'csv malformed');
    return `${t.users} users, ${t.orders} orders, $${t.volumeUsd} volume, $${t.feeRevenueUsd} fees, CSV ${csv.text.split('\n').length} rows`;
  });

  await check('AD-ADM06', 'Broadcast a notification to traders', async () => {
    const c = await api('POST', '/api/admin/notifications', {
      token: tokens.admin,
      body: { title: 'Smoke test broadcast', body: 'Visible to traders only.', audience: 'traders', level: 'info' },
    });
    expectStatus(c, 201, 'broadcast');
    const traderInbox = await api('GET', '/api/notifications?limit=50', { token: tokens.trader });
    expect(traderInbox.body.data.some((n) => n.title === 'Smoke test broadcast'), 'trader did not receive it');
    const viewerInbox = await api('GET', '/api/notifications?limit=50', { token: tokens.viewer });
    expect(!viewerInbox.body.data.some((n) => n.title === 'Smoke test broadcast'), 'viewer should not receive a trader broadcast');
    await api('DELETE', `/api/admin/notifications/${c.body.data._id}`, { token: tokens.admin });
    return 'targeted correctly, then deleted';
  });

  await check('AD-ADM07', 'Work a support ticket', async () => {
    const list = await api('GET', '/api/admin/tickets?status=open', { token: tokens.admin });
    expectStatus(list, 200, 'ticket queue');
    expect(list.body.data.length >= 1, 'no open tickets');
    const r = await api('PATCH', `/api/admin/tickets/${ticketId}`, {
      token: tokens.admin,
      body: { status: 'resolved', priority: 'low', reply: 'Resolved by the smoke test.' },
    });
    expectStatus(r, 200, 'ticket update');
    expect(r.body.data.status === 'resolved', 'not resolved');
    const closed = await api('POST', `/api/support/tickets/${ticketId}/messages`, { token: tokens.trader, body: { body: 'thanks' } });
    expectStatus(closed, 400, 'closed ticket must reject new messages');
    return `${list.body.meta.total} open, one resolved with a reply`;
  });

  await check('AD-ADM08', 'Read and update security settings', async () => {
    const g = await api('GET', '/api/admin/security', { token: tokens.admin });
    expectStatus(g, 200, 'security get');
    expect(Array.isArray(g.body.data.recentEvents), 'no audit trail');
    const p = await api('PATCH', '/api/admin/security', { token: tokens.admin, body: { maxLoginAttempts: 3, withdrawWhitelistOnly: true } });
    expectStatus(p, 200, 'security patch');
    expect(p.body.data.maxLoginAttempts === 3, 'setting not saved');
    return `${g.body.data.recentEvents.length} audit events, policy updated`;
  });

  await check('AD-ADM09', 'Oversee customer API keys', async () => {
    const created = await api('POST', '/api/profile/api-keys', { token: tokens.trader, body: { label: 'Admin oversight test' } });
    const list = await api('GET', '/api/admin/api-keys', { token: tokens.admin });
    expectStatus(list, 200, 'api key list');
    const row = list.body.data.find((k) => k.id === created.body.data._id);
    expect(row, 'new key not visible to admin');
    const r = await api('PATCH', `/api/admin/api-keys/${row.userId}/${row.id}`, { token: tokens.admin, body: { status: 'revoked' } });
    expectStatus(r, 200, 'revoke as admin');
    return `${list.body.data.length} keys across accounts, one revoked`;
  });

  await check('AD-ADM10', 'Financial overview', async () => {
    const r = await api('GET', '/api/admin/finance?days=30', { token: tokens.admin });
    expectStatus(r, 200, 'finance');
    expect(r.body.data.revenue.totalUsd >= 0, 'no revenue figure');
    expect(r.body.data.customerLiabilities.length > 0, 'no liabilities computed');
    return `revenue $${r.body.data.revenue.totalUsd}, liabilities $${r.body.data.totalLiabilitiesUsd}`;
  });

  await check('AD-ADM11', 'Manage trading fee tiers', async () => {
    const list = await api('GET', '/api/admin/fees', { token: tokens.admin });
    expectStatus(list, 200, 'fee list');
    expect(list.body.data.length >= 4, 'expected 4 seeded tiers');
    const vip1 = list.body.data.find((f) => f.tier === 'VIP1');
    const u = await api('PATCH', `/api/admin/fees/${vip1._id}`, { token: tokens.admin, body: { takerBps: 11 } });
    expect(u.body.data.takerBps === 11, 'fee not updated');
    const invalid = await api('PATCH', `/api/admin/fees/${vip1._id}`, { token: tokens.admin, body: { takerBps: 5000 } });
    expectStatus(invalid, 400, 'out-of-range bps must be rejected');
    const vip0 = list.body.data.find((f) => f.tier === 'VIP0');
    const protectedDelete = await api('DELETE', `/api/admin/fees/${vip0._id}`, { token: tokens.admin });
    expectStatus(protectedDelete, 400, 'VIP0 must be protected');
    return `${list.body.data.length} tiers, VIP1 taker -> 11 bps`;
  });

  await check('AD-ADM12', 'Manage promotions', async () => {
    const c = await api('POST', '/api/admin/promotions', {
      token: tokens.admin,
      body: { code: `SMOKE${Date.now().toString().slice(-5)}`, title: 'Smoke promo', kind: 'deposit_bonus', rewardAmount: 5, minDeposit: 10 },
    });
    expectStatus(c, 201, 'promo create');
    promoId = c.body.data._id;
    const list = await api('GET', '/api/admin/promotions', { token: tokens.admin });
    expect(list.body.data.some((p) => p._id === promoId), 'promo not listed');
    const u = await api('PATCH', `/api/admin/promotions/${promoId}`, { token: tokens.admin, body: { status: 'ended' } });
    expect(u.body.data.status === 'ended', 'promo not ended');
    const claimed = list.body.data.find((p) => p.code === 'REFER25');
    const blocked = await api('DELETE', `/api/admin/promotions/${claimed._id}`, { token: tokens.admin });
    expectStatus(blocked, 400, 'claimed promo must not be deletable');
    const d = await api('DELETE', `/api/admin/promotions/${promoId}`, { token: tokens.admin });
    expectStatus(d, 200, 'promo delete');
    return 'created, ended, deleted; claimed promo protected';
  });

  await check('AD-DASH', 'Admin dashboard queues', async () => {
    const r = await api('GET', '/api/admin/dashboard', { token: tokens.admin });
    expectStatus(r, 200, 'dashboard');
    expect(r.body.data.recentUsers.length > 0, 'no recent users');
    return `queues: ${JSON.stringify(r.body.data.queues)}`;
  });

  await check('AD-AUDIT', 'Audit log records admin actions', async () => {
    const r = await api('GET', '/api/admin/audit?limit=20', { token: tokens.admin });
    expectStatus(r, 200, 'audit');
    expect(r.body.data.length > 5, 'audit log looks empty');
    return `${r.body.meta.total} entries`;
  });

  /* ------------------------------------------------------------- 404 */
  await check('SYS', 'Unknown route returns a clean 404', async () => {
    const r = await api('GET', '/api/does-not-exist');
    expectStatus(r, 404, '404');
    return r.body.error.message;
  });

  /* ------------------------------------------------------------ report */
  console.log('');
  for (const r of results) {
    console.log(`${r.ok ? ' PASS' : ' FAIL'}  ${r.code.padEnd(11)} ${r.label}${r.detail ? `\n              ${r.detail}` : ''}`);
  }
  console.log(`\n${'='.repeat(72)}`);
  console.log(`${pass}/${results.length} checks passed`);
  if (failures.length) {
    console.log(`\n${failures.length} FAILURES:`);
    failures.forEach((f) => console.log(` - [${f.code}] ${f.label}: ${f.message}`));
    process.exit(1);
  }
  console.log('All checks passed.\n');
};

let withdrawId = null;
run().catch((e) => {
  console.error('smoke runner crashed:', e);
  process.exit(1);
});
