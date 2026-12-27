import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User, publicUser } from '../models/User';
import { Notification } from '../models/Notification';
import { requireAuth, setAuthCookie, clearAuthCookie, signToken } from '../middleware/auth';
import { ApiError, asyncHandler } from '../utils/errors';
import { parseWith } from '../utils/validate';
import { logAudit } from '../services/audit';
import { isDemoAccountBlocked } from '../middleware/demoGuard';
import { resolveLocalityInput } from '../services/localities';
import { getResidenceStatus, requestResidenceCheck } from '../services/residenceVerification';
import { env } from '../config/env';

const router = Router();

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(80),
  email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(120),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(100),
  phone: z.string().trim().max(20).optional().or(z.literal('')),
  localityId: z.string().trim().optional().or(z.literal('')),
  area: z.string().trim().max(120).optional().or(z.literal('')),
  district: z.string().trim().max(120).optional().or(z.literal('')),
  state: z.string().trim().max(120).optional().or(z.literal('')),
  pincode: z.string().trim().max(12).optional().or(z.literal('')),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  password: z.string().min(1, 'Enter your password.'),
});

const profileSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(80),
  phone: z.string().trim().max(20).optional().default(''),
  address: z
    .object({
      line: z.string().trim().max(200).optional().default(''),
      area: z.string().trim().max(120).optional().default(''),
      localityId: z.string().trim().optional().or(z.literal('')),
      district: z.string().trim().max(120).optional().default(''),
      state: z.string().trim().max(120).optional().default(''),
      pincode: z.string().trim().max(12).optional().default(''),
    })
    .optional(),
});

const passwordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password.'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters.').max(100),
});

async function loadPopulatedUser(id: string) {
  const user = await User.findById(id).populate('department', 'name code');
  if (!user) throw new ApiError(404, 'User not found.');
  return publicUser(user);
}

router.post(
  '/register',
  asyncHandler(async (req, res) => {
    const data = parseWith(registerSchema, req.body);
    const existing = await User.findOne({ email: data.email }).lean();
    if (existing) {
      throw new ApiError(409, 'An account with this email already exists. Try logging in instead.', 'EMAIL_TAKEN');
    }
    // Citizens must select a valid, active locality. Free text is only accepted
    // as a compatibility bridge when it exactly matches an active locality name.
    const locality = await resolveLocalityInput({ localityId: data.localityId, area: data.area });
    const passwordHash = await bcrypt.hash(data.password, 10);
    // Self-registration always creates a CITIZEN account. Officer and admin accounts are created by an administrator.
    const user = await User.create({
      name: data.name,
      email: data.email,
      passwordHash,
      role: 'citizen',
      phone: data.phone || undefined,
      address: {
        localityId: locality._id,
        area: locality.name,
        district: data.district || locality.district || undefined,
        state: data.state || locality.state || undefined,
        pincode: data.pincode || (locality.pincodes && locality.pincodes[0]) || undefined,
      },
      residenceStatus: 'unverified',
      isActive: true,
      isDemo: false,
    });
    const token = signToken(user);
    setAuthCookie(res, token);
    await Notification.create({
      user: user._id,
      type: 'welcome',
      title: 'Welcome to JanTrack',
      message: 'Report a public problem, track progress, and help verify repairs in your locality.',
      link: '/app/citizen/submit',
    });
    await logAudit({ req, actor: { id: String(user._id), role: 'citizen' }, action: 'auth.register', entityType: 'User', entityId: String(user._id) });
    res.status(201).json({ user: await loadPopulatedUser(String(user._id)) });
  })
);

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const data = parseWith(loginSchema, req.body);
    const user = await User.findOne({ email: data.email }).select('+passwordHash');
    if (!user || !user.isActive) {
      throw new ApiError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
    }
    // Use the same neutral error as a wrong password so demo access cannot be probed.
    if (isDemoAccountBlocked(user)) {
      throw new ApiError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
    }
    const ok = await bcrypt.compare(data.password, user.passwordHash);
    if (!ok) {
      throw new ApiError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
    }
    user.lastLoginAt = new Date();
    await user.save();
    const token = signToken(user);
    setAuthCookie(res, token);
    await logAudit({ req, actor: { id: String(user._id), role: user.role }, action: 'auth.login', entityType: 'User', entityId: String(user._id) });
    res.json({ user: await loadPopulatedUser(String(user._id)) });
  })
);

router.post(
  '/google',
  asyncHandler(async (req, res) => {
    const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken : '';
    if (!idToken) {
      throw new ApiError(400, 'Google sign-in token is required.', 'MISSING_TOKEN');
    }
    if (!env.googleClientId) {
      throw new ApiError(503, 'Google sign-in is not configured.', 'GOOGLE_NOT_CONFIGURED');
    }
    // Verify the Google ID token using Google's tokeninfo endpoint.
    let tokenInfo: any;
    try {
      const resp = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`);
      if (!resp.ok) {
        throw new Error('Token verification failed.');
      }
      tokenInfo = await resp.json();
    } catch {
      throw new ApiError(401, 'Invalid Google sign-in token.', 'INVALID_GOOGLE_TOKEN');
    }
    if (tokenInfo.aud !== env.googleClientId) {
      throw new ApiError(401, 'Google token audience mismatch.', 'INVALID_GOOGLE_TOKEN');
    }
    if (tokenInfo.email_verified !== 'true' && tokenInfo.email_verified !== true) {
      throw new ApiError(401, 'Google email is not verified.', 'INVALID_GOOGLE_TOKEN');
    }
    const email = String(tokenInfo.email || '').toLowerCase().trim();
    const name = String(tokenInfo.name || tokenInfo.given_name || email.split('@')[0]);
    if (!email) {
      throw new ApiError(401, 'Google account has no email.', 'INVALID_GOOGLE_TOKEN');
    }
    // Find existing user or create a new citizen account.
    let user = await User.findOne({ email }).select('+passwordHash');
    if (user && !user.isActive) {
      throw new ApiError(401, 'This account is not active.', 'ACCOUNT_INACTIVE');
    }
    if (!user) {
      const randomHash = await bcrypt.hash(`google-${tokenInfo.sub}-${Date.now()}`, 10);
      user = await User.create({
        name,
        email,
        passwordHash: randomHash,
        role: 'citizen',
        isActive: true,
        isDemo: false,
        residenceStatus: 'unverified',
        address: {},
      });
    }
    user.lastLoginAt = new Date();
    await user.save();
    const token = signToken(user);
    setAuthCookie(res, token);
    await logAudit({ req, actor: { id: String(user._id), role: user.role }, action: 'auth.google_login', entityType: 'User', entityId: String(user._id) });
    res.json({ user: await loadPopulatedUser(String(user._id)) });
  })
);

router.post('/logout', (_req, res) => {
  clearAuthCookie(res);
  res.json({ message: 'You have been logged out.' });
});

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ user: await loadPopulatedUser(req.user!.id) });
  })
);

router.patch(
  '/profile',
  requireAuth,
  asyncHandler(async (req, res) => {
    const data = parseWith(profileSchema, req.body);
    const existing = await User.findById(req.user!.id);
    if (!existing) throw new ApiError(404, 'User not found.');
    const update: Record<string, unknown> = { name: data.name, phone: data.phone || undefined };
    const currentAddress = existing.address || {};
    const address: Record<string, unknown> = {
      line: data.address?.line ?? currentAddress.line,
      district: data.address?.district || currentAddress.district,
      state: data.address?.state || currentAddress.state,
      pincode: data.address?.pincode || currentAddress.pincode,
      // Keep the locality snapshot unless a valid localityId is supplied.
      area: currentAddress.area,
      localityId: currentAddress.localityId || null,
    };
    if (data.address?.localityId) {
      const locality = await resolveLocalityInput({ localityId: data.address.localityId });
      address.localityId = locality._id;
      address.area = locality.name;
      address.district = data.address.district || locality.district || address.district;
      address.state = data.address.state || locality.state || address.state;
      address.pincode = data.address.pincode || (locality.pincodes && locality.pincodes[0]) || address.pincode;
    }
    if (data.address) update.address = address;
    await User.findByIdAndUpdate(req.user!.id, { $set: update }, { runValidators: true });
    await logAudit({ req, actor: req.user, action: 'auth.profile_updated', entityType: 'User', entityId: req.user!.id });
    res.json({ user: await loadPopulatedUser(req.user!.id) });
  })
);

router.post(
  '/change-password',
  requireAuth,
  asyncHandler(async (req, res) => {
    const data = parseWith(passwordSchema, req.body);
    const user = await User.findById(req.user!.id).select('+passwordHash');
    if (!user) throw new ApiError(404, 'User not found.');
    const ok = await bcrypt.compare(data.currentPassword, user.passwordHash);
    if (!ok) throw new ApiError(400, 'Your current password is not correct.', 'WRONG_PASSWORD');
    user.passwordHash = await bcrypt.hash(data.newPassword, 10);
    user.mustChangePassword = false;
    await user.save();
    await logAudit({ req, actor: req.user, action: 'auth.password_changed', entityType: 'User', entityId: req.user!.id });
    res.json({ message: 'Password changed successfully.' });
  })
);

router.get(
  '/residence',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json(await getResidenceStatus(req.user!.id));
  })
);

router.post(
  '/residence/request',
  requireAuth,
  asyncHandler(async (req, res) => {
    const note = typeof req.body?.note === 'string' ? req.body.note : undefined;
    const row = await requestResidenceCheck(req.user!.id, note);
    res.status(201).json({
      message: 'Residence check requested. An administrator will review it using the offline pilot process.',
      request: { id: String(row._id), status: row.status },
    });
  })
);

export default router;
