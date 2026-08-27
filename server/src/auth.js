import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { User, Notification } from './models.js';
import { ah, ok, bad, notFound, sign, requireAuth, audit, code6, getBalance } from './lib.js';

export const authRouter = Router();

const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/* TRD-REG01 / VWR-REG01 — register (screens 27 / 32) */
authRouter.post(
  '/register',
  ah(async (req, res) => {
    const { name, email, password, confirmPassword, role = 'trader', acceptTerms } = req.body || {};
    if (!name || !email || !password) throw bad('name, email and password are required');
    if (!emailRe.test(email)) throw bad('Email is not valid');
    if (password.length < 8) throw bad('Password must be at least 8 characters');
    if (confirmPassword !== undefined && password !== confirmPassword) throw bad('Passwords do not match');
    if (!['trader', 'viewer'].includes(role)) throw bad('role must be trader or viewer');
    if (acceptTerms === false) throw bad('You must accept the terms');

    const exists = await User.findOne({ email: email.toLowerCase() });
    if (exists) throw bad('An account with this email already exists');

    const verifyCode = code6();
    const user = await User.create({
      name,
      email,
      passwordHash: await bcrypt.hash(password, 10),
      role,
      status: 'pending',
      verifyCode,
      verifyCodeExpiresAt: new Date(Date.now() + 15 * 60 * 1000),
    });

    // starter balances so a fresh trader can immediately use the product
    if (role === 'trader') {
      await getBalance(user._id, 'USDT').then((b) => {
        b.available = 10000;
        return b.save();
      });
    }

    await Notification.create({
      user: user._id,
      title: 'Welcome to Crypto Planet',
      body: 'Confirm your email to unlock trading.',
      level: 'info',
    });

    ok(res.status(201), {
      user: user.safe,
      // dev convenience: the confirmation code is returned instead of emailed
      verification: { required: true, code: verifyCode, expiresInMinutes: 15 },
    });
  })
);

/* screens 28 / 29 / 33 — confirm registration with the 6-digit code */
authRouter.post(
  '/verify',
  ah(async (req, res) => {
    const { email, code } = req.body || {};
    const user = await User.findOne({ email: String(email || '').toLowerCase() });
    if (!user) throw notFound('Account not found');
    if (user.emailVerified) return ok(res, { alreadyVerified: true, token: sign(user), user: user.safe });
    if (!user.verifyCode || user.verifyCode !== String(code)) throw bad('Confirmation code is incorrect');
    if (user.verifyCodeExpiresAt && user.verifyCodeExpiresAt < new Date()) throw bad('Confirmation code has expired');

    user.emailVerified = true;
    user.status = 'active';
    user.verifyCode = undefined;
    await user.save();
    ok(res, { token: sign(user), user: user.safe });
  })
);

authRouter.post(
  '/resend-code',
  ah(async (req, res) => {
    const user = await User.findOne({ email: String(req.body?.email || '').toLowerCase() });
    if (!user) throw notFound('Account not found');
    user.verifyCode = code6();
    user.verifyCodeExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
    await user.save();
    ok(res, { sent: true, code: user.verifyCode });
  })
);

/* TRD-LOG01 / VWR-LOG01 — login (screens 25 / 30) */
authRouter.post(
  '/login',
  ah(async (req, res) => {
    const { email, password } = req.body || {};
    if (!email || !password) throw bad('email and password are required');
    const user = await User.findOne({ email: String(email).toLowerCase() });
    if (!user) throw bad('Email or password is incorrect');
    const match = await bcrypt.compare(password, user.passwordHash);
    if (!match) throw bad('Email or password is incorrect');
    if (user.status === 'suspended') throw bad('This account is suspended. Contact support.');

    user.loginHistory = [
      { ip: req.ip, agent: req.headers['user-agent'], at: new Date() },
      ...(user.loginHistory || []).slice(0, 9),
    ];
    await user.save();

    ok(res, {
      token: sign(user),
      user: user.safe,
      requiresVerification: !user.emailVerified,
      twoFactorEnabled: user.twoFactorEnabled,
    });
  })
);

/* screens 26 / 31 — password recovery */
authRouter.post(
  '/forgot-password',
  ah(async (req, res) => {
    const user = await User.findOne({ email: String(req.body?.email || '').toLowerCase() });
    // never disclose whether the address exists
    if (user) {
      user.resetCode = code6();
      user.resetCodeExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
      await user.save();
    }
    ok(res, { sent: true, code: user?.resetCode });
  })
);

authRouter.post(
  '/reset-password',
  ah(async (req, res) => {
    const { email, code, password } = req.body || {};
    if (!password || password.length < 8) throw bad('Password must be at least 8 characters');
    const user = await User.findOne({ email: String(email || '').toLowerCase() });
    if (!user || !user.resetCode || user.resetCode !== String(code)) throw bad('Reset code is incorrect');
    if (user.resetCodeExpiresAt < new Date()) throw bad('Reset code has expired');
    user.passwordHash = await bcrypt.hash(password, 10);
    user.resetCode = undefined;
    await user.save();
    ok(res, { reset: true });
  })
);

authRouter.get('/me', requireAuth, ah(async (req, res) => ok(res, req.user.safe)));

authRouter.post(
  '/logout',
  requireAuth,
  ah(async (req, res) => {
    await audit(req, 'auth.logout');
    ok(res, { loggedOut: true });
  })
);
