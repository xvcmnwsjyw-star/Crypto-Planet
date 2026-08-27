import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { Ticket, Notification, User } from './models.js';
import {
  ah, ok, bad, notFound, requireAuth, listPaged, audit, randomHex,
} from './lib.js';

/* ================================= TRD-ACC01 account (screens 15 - 24) */
export const profileRouter = Router();
profileRouter.use(requireAuth);

profileRouter.get('/', ah(async (req, res) => ok(res, req.user.safe)));

profileRouter.patch(
  '/',
  ah(async (req, res) => {
    for (const key of ['name', 'phone', 'country', 'avatarUrl']) {
      if (req.body[key] !== undefined) req.user[key] = req.body[key];
    }
    await req.user.save();
    await audit(req, 'profile.update');
    ok(res, req.user.safe);
  })
);

/* screen 16 — security */
profileRouter.post(
  '/password',
  ah(async (req, res) => {
    const { currentPassword, newPassword, confirmPassword } = req.body || {};
    if (!(await bcrypt.compare(String(currentPassword || ''), req.user.passwordHash))) {
      throw bad('Current password is incorrect');
    }
    if (!newPassword || newPassword.length < 8) throw bad('New password must be at least 8 characters');
    if (confirmPassword !== undefined && newPassword !== confirmPassword) throw bad('Passwords do not match');
    req.user.passwordHash = await bcrypt.hash(newPassword, 10);
    await req.user.save();
    await audit(req, 'profile.password_change');
    ok(res, { updated: true });
  })
);

profileRouter.patch(
  '/security',
  ah(async (req, res) => {
    if (req.body.twoFactorEnabled !== undefined) req.user.twoFactorEnabled = !!req.body.twoFactorEnabled;
    if (req.body.antiPhishingCode !== undefined) req.user.antiPhishingCode = req.body.antiPhishingCode;
    await req.user.save();
    await audit(req, 'profile.security_update', null, { twoFactorEnabled: req.user.twoFactorEnabled });
    ok(res, {
      twoFactorEnabled: req.user.twoFactorEnabled,
      antiPhishingCode: req.user.antiPhishingCode,
      loginHistory: req.user.loginHistory,
    });
  })
);

/* screens 17 / 18 — preferences */
profileRouter.patch(
  '/preferences',
  ah(async (req, res) => {
    const { notificationPrefs, currencyPrefs } = req.body || {};
    if (notificationPrefs) Object.assign(req.user.notificationPrefs, notificationPrefs);
    if (currencyPrefs) Object.assign(req.user.currencyPrefs, currencyPrefs);
    await req.user.save();
    ok(res, { notificationPrefs: req.user.notificationPrefs, currencyPrefs: req.user.currencyPrefs });
  })
);

/* screen 19 — KYC verification */
profileRouter.post(
  '/kyc',
  ah(async (req, res) => {
    const { fullLegalName, documentType, documentNumber, dateOfBirth } = req.body || {};
    if (!fullLegalName || !documentType || !documentNumber) {
      throw bad('fullLegalName, documentType and documentNumber are required');
    }
    if (!['passport', 'id_card', 'driver_license'].includes(documentType)) {
      throw bad("documentType must be 'passport', 'id_card' or 'driver_license'");
    }
    if (req.user.kyc?.status === 'pending') throw bad('A verification request is already under review');

    req.user.kyc = {
      level: req.user.kyc?.level || 0,
      status: 'pending',
      fullLegalName,
      documentType,
      documentNumber,
      dateOfBirth,
      submittedAt: new Date(),
    };
    await req.user.save();
    await audit(req, 'kyc.submit');
    ok(res.status(201), req.user.kyc);
  })
);

/* screen 24 — API management */
profileRouter.get('/api-keys', ah(async (req, res) => ok(res, req.user.apiKeys)));

profileRouter.post(
  '/api-keys',
  ah(async (req, res) => {
    const { label, permissions = ['read'], ipWhitelist = [] } = req.body || {};
    if (!label) throw bad('label is required');
    const allowed = ['read', 'trade', 'withdraw'];
    if (permissions.some((p) => !allowed.includes(p))) throw bad(`permissions must be within ${allowed.join(', ')}`);
    if (req.user.apiKeys.filter((k) => k.status === 'active').length >= 5) throw bad('Maximum of 5 active API keys');

    const key = `cp_${randomHex(24)}`;
    const secret = randomHex(48);
    req.user.apiKeys.push({ label, key, secretMasked: `${secret.slice(0, 6)}...${secret.slice(-4)}`, permissions, ipWhitelist });
    await req.user.save();
    await audit(req, 'apikey.create', null, { label });
    // full secret is shown exactly once
    ok(res.status(201), { ...req.user.apiKeys.at(-1).toObject(), secret });
  })
);

profileRouter.delete(
  '/api-keys/:id',
  ah(async (req, res) => {
    const k = req.user.apiKeys.id(req.params.id);
    if (!k) throw notFound('API key not found');
    k.status = 'revoked';
    await req.user.save();
    ok(res, { revoked: true });
  })
);

/* ================== TRD-SPT01 / VWR-SPT01 support requests (screen 35) */
export const supportRouter = Router();
supportRouter.use(requireAuth);

supportRouter.get(
  '/tickets',
  ah(async (req, res) => {
    const filter = { user: req.user._id };
    if (req.query.status) filter.status = req.query.status;
    const { items, meta } = await listPaged(Ticket, filter, req.query);
    ok(res, items, meta);
  })
);

supportRouter.post(
  '/tickets',
  ah(async (req, res) => {
    const { subject, body, category = 'other', priority = 'normal' } = req.body || {};
    if (!subject || !body) throw bad('subject and body are required');
    const ticket = await Ticket.create({
      user: req.user._id,
      subject,
      category,
      priority,
      messages: [{ author: req.user._id, authorRole: req.user.role, body }],
    });
    await audit(req, 'support.create', ticket._id);
    ok(res.status(201), ticket);
  })
);

supportRouter.get(
  '/tickets/:id',
  ah(async (req, res) => {
    const ticket = await Ticket.findOne({ _id: req.params.id, user: req.user._id }).populate('messages.author', 'name role');
    if (!ticket) throw notFound('Ticket not found');
    ok(res, ticket);
  })
);

supportRouter.post(
  '/tickets/:id/messages',
  ah(async (req, res) => {
    const ticket = await Ticket.findOne({ _id: req.params.id, user: req.user._id });
    if (!ticket) throw notFound('Ticket not found');
    if (['resolved', 'closed'].includes(ticket.status)) throw bad('This ticket is closed');
    if (!req.body?.body) throw bad('body is required');
    ticket.messages.push({ author: req.user._id, authorRole: req.user.role, body: req.body.body });
    ticket.status = 'open';
    await ticket.save();
    ok(res.status(201), ticket);
  })
);

/* ================================================= notifications (inbox) */
export const notificationRouter = Router();
notificationRouter.use(requireAuth);

notificationRouter.get(
  '/',
  ah(async (req, res) => {
    const audiences = ['all', req.user.role === 'trader' ? 'traders' : 'viewers'];
    const filter = { $or: [{ user: req.user._id }, { audience: { $in: audiences } }] };
    if (req.query.unread === 'true') filter.readAt = null;
    const { items, meta } = await listPaged(Notification, filter, req.query);
    const unread = await Notification.countDocuments({ ...filter, readAt: null });
    ok(res, items, { ...meta, unread });
  })
);

notificationRouter.patch(
  '/:id/read',
  ah(async (req, res) => {
    const n = await Notification.findById(req.params.id);
    if (!n) throw notFound('Notification not found');
    if (n.user && String(n.user) !== String(req.user._id)) throw notFound('Notification not found');
    n.readAt = new Date();
    await n.save();
    ok(res, n);
  })
);

notificationRouter.post(
  '/read-all',
  ah(async (req, res) => {
    const audiences = ['all', req.user.role === 'trader' ? 'traders' : 'viewers'];
    await Notification.updateMany(
      { $or: [{ user: req.user._id }, { audience: { $in: audiences } }], readAt: null },
      { $set: { readAt: new Date() } }
    );
    ok(res, { read: true });
  })
);

/* ------------------------------------------------------------- referrals */
profileRouter.get(
  '/referral',
  ah(async (req, res) => {
    const code = `CP-${String(req.user._id).slice(-6).toUpperCase()}`;
    const invited = await User.countDocuments({ 'kyc.documentNumber': code }); // placeholder linkage
    ok(res, { code, link: `${process.env.CLIENT_URL || 'http://localhost:5173'}/register?ref=${code}`, invited });
  })
);
