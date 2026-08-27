# Crypto Planet — Crypto Trading Exchange

A full-stack crypto exchange built to the Module 4 (B) specification. It supports three roles
(Admin, Trader, Viewer), live market data, spot and instant trading, Stripe-backed wallet
funding, and a complete admin console.

```
crypto-planet/
├── server/       Express 5 + Mongoose 9 REST API, JWT auth, Stripe, live price engine
├── client/       React 19 + Ant Design 6 + Tailwind 3 + ECharts
└── screenshots/  Browser captures of every page, light and dark
```

## Quick start

Two terminals, roughly one minute.

```bash
# 1. API — http://localhost:4000
cd server
npm install
cp .env.example .env          # optional: works without it
npm start                     # seeds itself on first boot

# 2. UI — http://localhost:5173
cd ../client
npm install
npm run dev
```

Open http://localhost:5173 and sign in with a seeded account:

| Role   | Email                     | Password        |
|--------|---------------------------|------------------|
| Admin  | `admin@cryptoplanet.io`   | `Admin@12345`    |
| Trader | `trader@cryptoplanet.io`  | `Trader@12345`   |
| Viewer | `viewer@cryptoplanet.io`  | `Viewer@12345`   |

The login screen also lists these — click one to autofill the form.

### No MongoDB installed?

The API automatically spins up an in-memory MongoDB when `MONGO_URI` is unset, so it runs with
zero setup. Point `MONGO_URI` at a real server (local or Atlas) when you want data to persist
between restarts.

## Configuration

`server/.env` — every value is optional.

| Variable                 | Default                   | Purpose                                          |
|---------------------------|----------------------------|---------------------------------------------------|
| `PORT`                    | `4000`                     | API port                                          |
| `MONGO_URI`                | *(in-memory)*               | MongoDB connection string                         |
| `JWT_SECRET`               | dev secret                  | Token signing key — set this in production        |
| `JWT_TTL`                  | `7d`                        | Token lifetime                                    |
| `TICK_MS`                  | `3000`                      | Price engine tick interval                        |
| `SEED_ON_BOOT`             | `1`                         | Seed an empty database at startup (`0` disables)  |
| `CLIENT_URL`               | `http://localhost:5173`     | Used for Stripe redirects                         |
| `STRIPE_SECRET_KEY`        | —                           | Enables real Stripe Checkout                      |
| `STRIPE_WEBHOOK_SECRET`    | —                           | Verifies webhook signatures                       |

**Payments.** Without a Stripe key, the API runs in sandbox funding mode and credits deposits
instantly, so the product stays fully usable out of the box. Add `STRIPE_SECRET_KEY` to switch
deposits to real Checkout sessions; balances are then credited by the
`checkout.session.completed` webhook at `POST /api/payments/stripe/webhook`. Test it locally
with:

```bash
stripe listen --forward-to localhost:4000/api/payments/stripe/webhook
```

## Architecture

**Price engine** — No external market-data provider is used. `server/src/market.js` runs a
mean-reverting random walk over every trading pair, folds each tick into 1-minute candles,
evaluates open price alerts, and pushes updates to browsers over Server-Sent Events
(`GET /api/market/stream`). Larger intervals (5m, 15m, 1h, 4h, 1d) are aggregated from 1-minute
data on request.

**Order handling** — Market orders fill at the current mark. Limit orders fill immediately if
they cross the market, and otherwise rest as `open` with funds locked until filled or cancelled.
Swaps price through a USD pivot, so any listed asset converts to any other. Every fill writes a
wallet transaction and a notification.

**Money safety** — Balances move only through `credit`/`debit` helpers that reject overdrafts.
Withdrawals debit up front and sit in a `review` queue; an admin rejection refunds the full
amount, including the network fee.

**Roles** — `requireRole` guards every mutating endpoint. Viewers get full read access plus
alerts, watchlists, and support, but cannot trade, swap, deposit, or withdraw. The UI mirrors
this: viewer sessions show disabled controls and a role notice instead of a broken page.

**Audit** — Admin actions, auth events, and API key changes are written to an audit collection
and surfaced on the Security page.

## Feature map

Every function code in the specification, and where it lives.

### Admin

| Code     | Feature                  | API                         | UI                      |
|----------|---------------------------|------------------------------|--------------------------|
| AD-ADM01 | User management           | `/api/admin/users`           | `/admin/users`           |
| AD-ADM02 | Transaction review         | `/api/admin/transactions`    | `/admin/transactions`    |
| AD-ADM03 | Asset management           | `/api/admin/assets`          | `/admin/assets`          |
| AD-ADM04 | Trading pair management    | `/api/admin/pairs`           | `/admin/pairs`           |
| AD-ADM05 | Reporting and CSV export   | `/api/admin/reports/*`       | `/admin/reports`         |
| AD-ADM06 | Notifications              | `/api/admin/notifications`   | `/admin/notifications`   |
| AD-ADM07 | Support management         | `/api/admin/tickets`         | `/admin/support`         |
| AD-ADM08 | Security policy            | `/api/admin/security`        | `/admin/security`        |
| AD-ADM09 | API key oversight          | `/api/admin/api-keys`        | `/admin/api-keys`        |
| AD-ADM10 | Financial overview         | `/api/admin/finance`         | `/admin/finance`         |
| AD-ADM11 | Trading fees                | `/api/admin/fees`            | `/admin/fees`            |
| AD-ADM12 | Promotions                 | `/api/admin/promotions`      | `/admin/promotions`      |

### Trader

| Code       | Feature                            | API                                              | UI                            |
|------------|--------------------------------------|----------------------------------------------------|---------------------------------|
| TRD-REG01  | Registration + email confirmation    | `/api/auth/register`, `/verify`                    | `/register`                     |
| TRD-LOG01  | Login and password recovery          | `/api/auth/login`, `/forgot-password`              | `/login`, `/forgot-password`    |
| TRD-TRD01  | Buy crypto                           | `POST /api/trade/orders`                           | `/trade`                        |
| TRD-TRD02  | Sell crypto                          | `POST /api/trade/orders`                           | `/trade`                        |
| TRD-TRD03  | Swap crypto                          | `POST /api/trade/swap`                             | `/trade` → Swap tab             |
| TRD-TRD04  | Cancel a pending order               | `DELETE /api/trade/orders/:id`                     | `/trade` → Open orders          |
| TRD-TRD05  | Transaction history                  | `GET /api/trade/orders`                            | `/history`                      |
| TRD-ASST01 | Asset management                     | `/api/trade/portfolio`, `/api/wallet/balances`     | `/portfolio`, `/wallet`         |
| TRD-ALRT01 | Price alerts                         | `/api/alerts`                                      | `/alerts`                       |
| TRD-CHRT01 | Chart analysis                       | `/api/market/candles/:symbol`                      | `/chart`                        |
| TRD-SPT01  | Support requests                     | `/api/support/tickets`                             | `/support`                      |
| TRD-ACC01  | Account management                   | `/api/profile`                                     | `/profile`                      |
| TRD-FIN01  | Payments                             | `/api/wallet/deposit`, `/withdraw`                 | `/wallet`                       |
| TRD-PRM01  | Promotions                           | `/api/promotions`                                  | `/promotions`                   |

### Viewer

| Code                  | Feature                 | UI                     |
|------------------------|---------------------------|--------------------------|
| VWR-REG01 / VWR-LOG01  | Registration and login    | `/register`, `/login`    |
| VWR-VEW01              | Market information         | `/market`                |
| VWR-CHRT01             | Chart analysis             | `/chart`                 |
| VWR-ALRT01             | Price alerts               | `/alerts`                |
| VWR-SPT01              | Support requests           | `/support`               |

## Design system

Tokens come from the project's own style guide, not a generic theme.

- **Font** — Inter, in Regular, Semi Bold, Bold, and Extra Bold. The type scale (Display 01–02,
  Heading 01–06 with compact `(S)` variants, Paragraph 01–03, Caption, Footer) lives in
  `client/src/index.css`.
- **Colour** — Primary blue `#0083F8` for every CTA, link, and active state, with 10-step
  Primary, Neutral, Success, and Warning ramps in `client/src/theme.js` and
  `tailwind.config.js`.
- **Dark and light** — Both ship. Dark mode uses surface `#121318` on background `#080808`. The
  toggle lives in the header and persists per browser.
- **Shadows** — A six-step scale (XS → XL) from the guide, in gray and blue, exposed as Tailwind
  utilities `shadow-xs` … `shadow-xl` and `shadow-primary-*`.

Screens are responsive from a 400px phone up to desktop, matching the Mobile and Desktop
component sheets.

## Testing

```bash
# API — 72 checks across every function code, including role and validation failures
cd server && npm run smoke
```

The suite covers registration and confirmation, login and recovery, market data and candle
aggregation, buy/sell/limit/cancel/swap, portfolio valuation, alerts firing against the live
price engine, deposits and withdrawals with refunds on rejection, payment methods, KYC, API
keys, support threads, promotions, all twelve admin areas, and role separation for viewers.

The UI was verified manually in Chromium: 34 page loads across public, trader, and admin
surfaces in both themes and at mobile width, plus nine interactive flows (registration through
to a signed-in session, placing an order, creating alerts, adding a card, depositing, and four
admin CRUD operations). Captures are in `screenshots/`.

## API shape

Every response is enveloped:

```json
{ "data": {}, "meta": { "page": 1, "limit": 20, "total": 42, "pages": 3 } }
```

Errors return the matching HTTP status with:

```json
{ "error": { "message": "Insufficient USDT balance", "details": {} } }
```

Authenticate with `Authorization: Bearer <token>` from `/api/auth/login`.

## Notes and limitations

- The matching engine is single-sided: a resting limit order is filled by the price engine
  crossing it, rather than by another user's order. A production build would need a real order
  book.
- Confirmation and password-reset codes are returned in the API response instead of emailed, so
  the flows are testable without an SMTP provider. Swap in a mailer before going live.
- Two-factor authentication is a stored flag with UI, not a working TOTP implementation.
- KYC captures document details but does not store uploaded images.