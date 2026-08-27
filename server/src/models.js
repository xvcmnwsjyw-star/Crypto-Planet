import mongoose from 'mongoose';

const { Schema, model } = mongoose;
const opts = { timestamps: true, toJSON: { virtuals: true } };

/* ---------------------------------------------------------------- users */
const paymentMethodSchema = new Schema(
  {
    kind: { type: String, enum: ['card', 'bank', 'upi'], required: true },
    label: String,
    // card
    brand: String,
    last4: String,
    expMonth: Number,
    expYear: Number,
    // bank
    bankName: String,
    accountName: String,
    accountNumberMasked: String,
    ifsc: String,
    // upi
    upiId: String,
    isDefault: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const apiKeySchema = new Schema(
  {
    label: { type: String, required: true },
    key: { type: String, required: true },
    secretMasked: String,
    permissions: { type: [String], default: ['read'] },
    ipWhitelist: { type: [String], default: [] },
    status: { type: String, enum: ['active', 'revoked'], default: 'active' },
    lastUsedAt: Date,
  },
  { timestamps: true }
);

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['admin', 'trader', 'viewer'], default: 'trader', index: true },
    status: { type: String, enum: ['active', 'suspended', 'pending'], default: 'pending', index: true },
    phone: String,
    country: String,
    avatarUrl: String,

    // registration confirmation (screens 28/29)
    emailVerified: { type: Boolean, default: false },
    verifyCode: String,
    verifyCodeExpiresAt: Date,

    // password recovery (screen 26/31)
    resetCode: String,
    resetCodeExpiresAt: Date,

    // security (screen 16)
    twoFactorEnabled: { type: Boolean, default: false },
    antiPhishingCode: String,
    loginHistory: {
      type: [{ ip: String, agent: String, at: Date }],
      default: [],
    },

    // preferences (screens 17/18)
    notificationPrefs: {
      priceAlerts: { type: Boolean, default: true },
      orderFills: { type: Boolean, default: true },
      deposits: { type: Boolean, default: true },
      promotions: { type: Boolean, default: false },
      security: { type: Boolean, default: true },
      channel: { type: String, enum: ['email', 'push', 'both'], default: 'both' },
    },
    currencyPrefs: {
      fiat: { type: String, default: 'USD' },
      language: { type: String, enum: ['en', 'vi'], default: 'en' },
      theme: { type: String, enum: ['light', 'dark'], default: 'dark' },
    },

    // KYC (screen 19)
    kyc: {
      level: { type: Number, default: 0 },
      status: { type: String, enum: ['unverified', 'pending', 'approved', 'rejected'], default: 'unverified' },
      documentType: String,
      documentNumber: String,
      fullLegalName: String,
      dateOfBirth: String,
      submittedAt: Date,
      reviewedAt: Date,
      rejectionReason: String,
    },

    paymentMethods: { type: [paymentMethodSchema], default: [] },
    apiKeys: { type: [apiKeySchema], default: [] },
    watchlist: { type: [String], default: [] }, // pair symbols
  },
  opts
);

userSchema.virtual('safe').get(function () {
  const o = this.toObject({ virtuals: false });
  delete o.passwordHash;
  delete o.verifyCode;
  delete o.resetCode;
  return o;
});

/* --------------------------------------------------------------- assets */
const assetSchema = new Schema(
  {
    symbol: { type: String, required: true, unique: true, uppercase: true },
    name: { type: String, required: true },
    kind: { type: String, enum: ['crypto', 'fiat'], default: 'crypto' },
    logo: String,
    decimals: { type: Number, default: 8 },
    circulatingSupply: Number,
    marketCap: Number,
    depositEnabled: { type: Boolean, default: true },
    withdrawEnabled: { type: Boolean, default: true },
    withdrawFee: { type: Number, default: 0 },
    minWithdraw: { type: Number, default: 0 },
    status: { type: String, enum: ['listed', 'delisted'], default: 'listed' },
  },
  opts
);

const pairSchema = new Schema(
  {
    symbol: { type: String, required: true, unique: true, uppercase: true }, // BTCUSDT
    base: { type: String, required: true, uppercase: true },
    quote: { type: String, required: true, uppercase: true },
    price: { type: Number, required: true },
    open24h: Number,
    high24h: Number,
    low24h: Number,
    change24h: { type: Number, default: 0 },
    volume24h: { type: Number, default: 0 },
    tickSize: { type: Number, default: 0.01 },
    stepSize: { type: Number, default: 0.00001 },
    minNotional: { type: Number, default: 10 },
    status: { type: String, enum: ['trading', 'halted'], default: 'trading' },
    featured: { type: Boolean, default: false },
  },
  opts
);

const candleSchema = new Schema(
  {
    pair: { type: String, required: true, index: true },
    interval: { type: String, required: true, default: '1m' },
    openTime: { type: Date, required: true },
    open: Number,
    high: Number,
    low: Number,
    close: Number,
    volume: Number,
  },
  { timestamps: false }
);
candleSchema.index({ pair: 1, interval: 1, openTime: 1 }, { unique: true });

/* -------------------------------------------------------------- balance */
const balanceSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    asset: { type: String, required: true, uppercase: true },
    available: { type: Number, default: 0 },
    locked: { type: Number, default: 0 },
  },
  opts
);
balanceSchema.index({ user: 1, asset: 1 }, { unique: true });

/* --------------------------------------------------------------- orders */
const orderSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    pair: { type: String, required: true, index: true },
    side: { type: String, enum: ['buy', 'sell'], required: true },
    type: { type: String, enum: ['market', 'limit'], required: true },
    kind: { type: String, enum: ['spot', 'instant', 'swap'], default: 'spot' },
    price: Number, // limit price
    quantity: { type: Number, required: true },
    filledQuantity: { type: Number, default: 0 },
    avgFillPrice: Number,
    fee: { type: Number, default: 0 },
    feeAsset: String,
    total: Number,
    status: {
      type: String,
      enum: ['open', 'partially_filled', 'filled', 'cancelled', 'rejected'],
      default: 'open',
      index: true,
    },
    // swap legs
    fromAsset: String,
    toAsset: String,
    fromAmount: Number,
    toAmount: Number,
    rate: Number,
    note: String,
  },
  opts
);

/* ---------------------------------------------------------- wallet txns */
const walletTxSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: {
      type: String,
      enum: ['deposit', 'withdraw', 'trade', 'fee', 'promotion', 'adjustment'],
      required: true,
      index: true,
    },
    asset: { type: String, required: true, uppercase: true },
    amount: { type: Number, required: true },
    fee: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['pending', 'review', 'completed', 'rejected', 'failed'],
      default: 'pending',
      index: true,
    },
    method: String, // stripe | bank | upi | card | internal
    reference: String,
    stripeSessionId: String,
    stripePaymentIntentId: String,
    address: String,
    network: String,
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reviewNote: String,
    order: { type: Schema.Types.ObjectId, ref: 'Order' },
  },
  opts
);

/* ---------------------------------------------------------- price alert */
const alertSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    pair: { type: String, required: true },
    direction: { type: String, enum: ['above', 'below'], required: true },
    targetPrice: { type: Number, required: true },
    repeat: { type: Boolean, default: false },
    status: { type: String, enum: ['active', 'triggered', 'disabled'], default: 'active', index: true },
    triggeredAt: Date,
    lastPrice: Number,
  },
  opts
);

/* -------------------------------------------------------------- support */
const ticketSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subject: { type: String, required: true },
    category: {
      type: String,
      enum: ['account', 'deposit', 'withdraw', 'trading', 'kyc', 'api', 'other'],
      default: 'other',
    },
    priority: { type: String, enum: ['low', 'normal', 'high', 'urgent'], default: 'normal' },
    status: { type: String, enum: ['open', 'in_progress', 'resolved', 'closed'], default: 'open', index: true },
    assignedTo: { type: Schema.Types.ObjectId, ref: 'User' },
    messages: {
      type: [
        {
          author: { type: Schema.Types.ObjectId, ref: 'User' },
          authorRole: String,
          body: String,
          at: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
  },
  opts
);

/* --------------------------------------------------------- notification */
const notificationSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', index: true }, // null => broadcast
    audience: { type: String, enum: ['all', 'traders', 'viewers', 'user'], default: 'user' },
    title: { type: String, required: true },
    body: String,
    level: { type: String, enum: ['info', 'success', 'warning'], default: 'info' },
    channel: { type: String, enum: ['inapp', 'email', 'both'], default: 'inapp' },
    readAt: Date,
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  opts
);

/* ------------------------------------------------------------ fees, etc */
const feeSchema = new Schema(
  {
    tier: { type: String, required: true, unique: true }, // VIP0..VIP3
    min30dVolume: { type: Number, default: 0 },
    makerBps: { type: Number, default: 10 }, // basis points
    takerBps: { type: Number, default: 15 },
    instantBps: { type: Number, default: 50 },
    withdrawFlatUsd: { type: Number, default: 1 },
    active: { type: Boolean, default: true },
  },
  opts
);

const promotionSchema = new Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true },
    title: { type: String, required: true },
    description: String,
    kind: { type: String, enum: ['deposit_bonus', 'fee_discount', 'referral', 'airdrop'], default: 'deposit_bonus' },
    rewardAsset: { type: String, default: 'USDT' },
    rewardAmount: { type: Number, default: 0 },
    discountBps: { type: Number, default: 0 },
    minDeposit: { type: Number, default: 0 },
    startsAt: Date,
    endsAt: Date,
    audience: { type: String, enum: ['all', 'new', 'vip'], default: 'all' },
    status: { type: String, enum: ['draft', 'active', 'ended'], default: 'active', index: true },
    claimedBy: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], default: [] },
    banner: String,
  },
  opts
);

const settingSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    value: Schema.Types.Mixed,
    group: String,
  },
  opts
);

const auditSchema = new Schema(
  {
    actor: { type: Schema.Types.ObjectId, ref: 'User' },
    actorEmail: String,
    action: { type: String, required: true },
    target: String,
    meta: Schema.Types.Mixed,
    ip: String,
  },
  opts
);

export const User = model('User', userSchema);
export const Asset = model('Asset', assetSchema);
export const Pair = model('Pair', pairSchema);
export const Candle = model('Candle', candleSchema);
export const Balance = model('Balance', balanceSchema);
export const Order = model('Order', orderSchema);
export const WalletTx = model('WalletTx', walletTxSchema);
export const Alert = model('Alert', alertSchema);
export const Ticket = model('Ticket', ticketSchema);
export const Notification = model('Notification', notificationSchema);
export const Fee = model('Fee', feeSchema);
export const Promotion = model('Promotion', promotionSchema);
export const Setting = model('Setting', settingSchema);
export const Audit = model('Audit', auditSchema);
