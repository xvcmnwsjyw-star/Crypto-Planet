import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import { connectDb } from './db.js';
import { authenticate, ok } from './lib.js';
import { authRouter } from './auth.js';
import { marketRouter, startPriceEngine } from './market.js';
import { tradeRouter, alertRouter } from './trading.js';
import { walletRouter, promoRouter, paymentsRouter, stripeWebhook } from './wallet.js';
import { profileRouter, supportRouter, notificationRouter } from './profile.js';
import { adminRouter } from './admin.js';
import { runSeed } from './seed.js';

const app = express();
const PORT = Number(process.env.PORT || 4000);

app.use(cors({ origin: process.env.CORS_ORIGIN || true, credentials: true }));
if (process.env.NODE_ENV !== 'test') app.use(morgan('tiny'));

// Stripe needs the raw body to verify signatures — mount before the JSON parser
app.post('/api/payments/stripe/webhook', express.raw({ type: 'application/json' }), stripeWebhook);

app.use(express.json({ limit: '1mb' }));
app.use(authenticate);

app.get('/api/health', (_req, res) =>
  ok(res, { status: 'ok', service: 'crypto-planet-api', time: new Date().toISOString(), uptime: process.uptime() })
);

app.use('/api/auth', authRouter);
app.use('/api/market', marketRouter);
app.use('/api/trade', tradeRouter);
app.use('/api/alerts', alertRouter);
app.use('/api/wallet', walletRouter);
app.use('/api/promotions', promoRouter);
app.use('/api/payments', paymentsRouter);
app.use('/api/profile', profileRouter);
app.use('/api/support', supportRouter);
app.use('/api/notifications', notificationRouter);
app.use('/api/admin', adminRouter);

app.use((req, res) => res.status(404).json({ error: { message: `No route for ${req.method} ${req.originalUrl}` } }));

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  const status = err.status || (err.name === 'ValidationError' ? 400 : err.name === 'CastError' ? 400 : 500);
  if (status >= 500) console.error('[error]', err);
  res.status(status).json({
    error: {
      message: status >= 500 ? 'Something went wrong on our side' : err.message,
      details: err.details,
    },
  });
});

export async function start() {
  await connectDb();
  if (process.env.SEED_ON_BOOT !== '0') await runSeed({ quiet: true });
  startPriceEngine();
  return new Promise((resolve) => {
    const server = app.listen(PORT, () => {
      console.log(`[api] Crypto Planet API listening on http://localhost:${PORT}`);
      resolve(server);
    });
  });
}

export { app };

if (process.argv[1] && process.argv[1].endsWith('index.js')) {
  start().catch((e) => {
    console.error('[api] failed to start', e);
    process.exit(1);
  });
}
