import jwt from 'jsonwebtoken';
import { User, Audit, Balance } from './models.js';

export const JWT_SECRET = process.env.JWT_SECRET || 'crypto-planet-dev-secret';
export const JWT_TTL = process.env.JWT_TTL || '7d';

/** wrap an async route so rejections reach the error handler */
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}
export const bad = (m, d) => new HttpError(400, m, d);
export const unauthorized = (m = 'Not authenticated') => new HttpError(401, m);
export const forbidden = (m = 'Not allowed for your role') => new HttpError(403, m);
export const notFound = (m = 'Not found') => new HttpError(404, m);

export const ok = (res, data, meta) => res.json(meta ? { data, meta } : { data });

export function sign(user) {
  return jwt.sign({ sub: String(user._id), role: user.role, email: user.email }, JWT_SECRET, {
    expiresIn: JWT_TTL,
  });
}

/** Attaches req.user when a valid bearer token is present. */
export const authenticate = ah(async (req, _res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return next();
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const user = await User.findById(payload.sub);
    if (user && user.status !== 'suspended') req.user = user;
  } catch {
    /* invalid token behaves like anonymous */
  }
  next();
});

export const requireAuth = (req, _res, next) => (req.user ? next() : next(unauthorized()));

/** requireRole('admin') or requireRole('trader', 'admin') */
export const requireRole =
  (...roles) =>
  (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) return next(forbidden(`Requires role: ${roles.join(' or ')}`));
    next();
  };

export async function audit(req, action, target, meta) {
  await Audit.create({
    actor: req.user?._id,
    actorEmail: req.user?.email,
    action,
    target: target ? String(target) : undefined,
    meta,
    ip: req.ip,
  });
}

/* --------------------------------------------------------------- helpers */

export function paginate(query) {
  const page = Math.max(1, parseInt(query.page || '1', 10));
  const limit = Math.min(200, Math.max(1, parseInt(query.limit || '20', 10)));
  return { page, limit, skip: (page - 1) * limit };
}

export async function listPaged(Model, filter, query, { sort = { createdAt: -1 }, populate } = {}) {
  const { page, limit, skip } = paginate(query);
  let q = Model.find(filter).sort(sort).skip(skip).limit(limit);
  if (populate) q = q.populate(populate);
  const [items, total] = await Promise.all([q, Model.countDocuments(filter)]);
  return { items, meta: { page, limit, total, pages: Math.ceil(total / limit) || 1 } };
}

export async function getBalance(userId, asset) {
  let b = await Balance.findOne({ user: userId, asset });
  if (!b) b = await Balance.create({ user: userId, asset, available: 0, locked: 0 });
  return b;
}

export async function credit(userId, asset, amount) {
  const b = await getBalance(userId, asset);
  b.available = round(b.available + amount);
  await b.save();
  return b;
}

export async function debit(userId, asset, amount) {
  const b = await getBalance(userId, asset);
  if (b.available + 1e-9 < amount) throw bad(`Insufficient ${asset} balance`, { available: b.available, required: amount });
  b.available = round(b.available - amount);
  await b.save();
  return b;
}

export const round = (n, dp = 8) => Math.round((n + Number.EPSILON) * 10 ** dp) / 10 ** dp;
export const money = (n) => round(n, 2);
export const code6 = () => String(Math.floor(100000 + Math.random() * 900000));
export const randomHex = (len = 32) =>
  Array.from({ length: len }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('');
