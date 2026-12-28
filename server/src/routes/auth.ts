import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { User, publicUser } from '../models/User';
import { ResidenceVerification } from '../models/ResidenceVerification';
import { Notification } from '../models/Notification';
import { AUTH_COOKIE, requireAuth, requireRole, setAuthCookie, clearAuthCookie, signToken } from '../middleware/auth';
import { ApiError, asyncHandler } from '../utils/errors';
import { parseWith } from '../utils/validate';
import { logAudit } from '../services/audit';
import { isDemoAccountBlocked } from '../middleware/demoGuard';
import { resolveLocalityInput } from '../services/localities';
import { getResidenceStatus, requestResidenceCheck } from '../services/residenceVerification';
import { env } from '../config/env';
import { sameArea } from '../utils/area';

const router = Router();

const acceptTermsField = z
  .boolean()
  .refine((v) => v === true, { message: 'You must accept the Privacy Policy and Terms and Conditions.' });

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
  acceptTerms: acceptTermsField,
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

const googleRegisterSchema = z.object({
  registrationToken: z.string().min(10, 'Google sign-up session is missing. Please click Continue with Google again.'),
  localityId: z.string().regex(/^[a-f\d]{24}$/i, 'Select your locality from the list.'),
  phone: z.string().trim().max(20).optional().or(z.literal('')),
  acceptTerms: acceptTermsField,
});

interface GoogleRegistrationPayload {
  purpose: 'google_register' | 'google_complete';
  sub: string;
  email: string;
  name: string;
  picture?: string;
  userId?: string;
}

/**
 * Verifies a Google ID token with Google's tokeninfo endpoint and checks the
 * claims JanTrack depends on: audience, issuer, expiry, subject and verified email.
 * Never logs the token itself.
 */
async function verifyGoogleIdToken(idToken: string) {
  console.log('[auth][google] stage=token_received');
  let tokenInfo: any;
  try {
    const resp = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`);
    if (!resp.ok) throw new Error('Token verification failed.');
    tokenInfo = await resp.json();
  } catch {
    console.warn('[auth][google] stage=token_verification_failed');
    throw new ApiError(401, 'Google sign-in could not be verified. Please try again.', 'INVALID_GOOGLE_TOKEN');
  }
  console.log('[auth][google] stage=token_verified_by_google');
  if (tokenInfo.aud !== env.googleClientId) {
    console.warn('[auth][google] stage=audience_mismatch');
    throw new ApiError(401, 'Google sign-in token is for a different application.', 'INVALID_GOOGLE_TOKEN');
  }
  const issuer = String(tokenInfo.iss || '');
  if (issuer !== 'accounts.google.com' && issuer !== 'https://accounts.google.com') {
    console.warn('[auth][google] stage=issuer_mismatch');
    throw new ApiError(401, 'Google sign-in token issuer is not valid.', 'INVALID_GOOGLE_TOKEN');
  }
  const exp = Number(tokenInfo.exp);
  if (!Number.isFinite(exp) || exp <= Math.floor(Date.now() / 1000)) {
    console.warn('[auth][google] stage=token_expired');
    throw new ApiError(401, 'Google sign-in token has expired. Please try again.', 'INVALID_GOOGLE_TOKEN');
  }
  if (tokenInfo.email_verified !== 'true' && tokenInfo.email_verified !== true) {
    console.warn('[auth][google] stage=email_not_verified');
    throw new ApiError(401, 'Your Google email address is not verified.', 'INVALID_GOOGLE_TOKEN');
  }
  const sub = String(tokenInfo.sub || '').trim();
  const email = String(tokenInfo.email || '').toLowerCase().trim();
  if (!sub || !email) {
    console.warn('[auth][google] stage=missing_identity_claims');
    throw new ApiError(401, 'Google account did not provide an email address.', 'INVALID_GOOGLE_TOKEN');
  }
  const name = String(tokenInfo.name || tokenInfo.given_name || email.split('@')[0]).trim().slice(0, 80);
  const picture = typeof tokenInfo.picture === 'string' ? tokenInfo.picture.slice(0, 500) : '';
  return { sub, email, name, picture };
}

function signGooglePurposeToken(payload: GoogleRegistrationPayload): string {
  return jwt.sign(payload, env.jwtSecret, { expiresIn: '15m' });
}

function readGooglePurposeToken(token: string): GoogleRegistrationPayload {
  let decoded: any;
  try {
    decoded = jwt.verify(token, env.jwtSecret);
  } catch {
    throw new ApiError(401, 'Your Google sign-up session has expired. Please click Continue with Google again.', 'GOOGLE_SESSION_EXPIRED');
  }
  if (
    !decoded ||
    (decoded.purpose !== 'google_register' && decoded.purpose !== 'google_complete') ||
    typeof decoded.sub !== 'string' ||
    typeof decoded.email !== 'string' ||
    typeof decoded.name !== 'string'
  ) {
    throw new ApiError(401, 'Your Google sign-up session is not valid. Please click Continue with Google again.', 'GOOGLE_SESSION_INVALID');
  }
  return decoded as GoogleRegistrationPayload;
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
    const profile = await verifyGoogleIdToken(idToken);

    // Match an already linked Google account first, then an account with the same email.
    let user = await User.findOne({ googleId: profile.sub });
    if (!user) user = await User.findOne({ email: profile.email });
    if (user && !user.isActive) {
      throw new ApiError(401, 'This account is not active. Please contact an administrator.', 'ACCOUNT_INACTIVE');
    }
    if (user && isDemoAccountBlocked(user)) {
      throw new ApiError(401, 'Valid email or password required.', 'INVALID_GOOGLE_TOKEN');
    }

    if (!user) {
      // New Google user: do not create an account yet. The user must first
      // choose an active locality and accept the policies on the same page.
      console.log('[auth][google] stage=registration_required');
      const registrationToken = signGooglePurposeToken({
        purpose: 'google_register',
        sub: profile.sub,
        email: profile.email,
        name: profile.name,
        picture: profile.picture,
      });
      res.json({
        requiresRegistration: true,
        registrationToken,
        profile: { name: profile.name, email: profile.email, picture: profile.picture },
      });
      return;
    }

    // Existing account with the same email that is not linked to this Google account.
    if (!user.googleId) {
      console.log('[auth][google] stage=account_exists_password');
      throw new ApiError(
        409,
        'An account with this email already exists. Please log in with your email and password. For your security, Google is not linked to an existing password account automatically.',
        'ACCOUNT_EXISTS_PASSWORD'
      );
    }
    if (user.googleId !== profile.sub) {
      console.log('[auth][google] stage=google_id_conflict');
      throw new ApiError(
        409,
        'This email is linked to a different Google account. Please log in with the Google account you used before.',
        'ACCOUNT_GOOGLE_CONFLICT'
      );
    }

    // Existing linked citizen account with missing required locality details.
    if (user.role === 'citizen' && !user.address?.localityId && !user.address?.area) {
      console.log('[auth][google] stage=profile_completion_required');
      const registrationToken = signGooglePurposeToken({
        purpose: 'google_complete',
        sub: profile.sub,
        email: user.email,
        name: user.name,
        picture: profile.picture || user.profilePicture || '',
        userId: String(user._id),
      });
      res.json({
        requiresProfileCompletion: true,
        registrationToken,
        profile: {
          name: user.name,
          email: user.email,
          picture: profile.picture || user.profilePicture || '',
        },
      });
      return;
    }

    if (profile.picture) user.profilePicture = profile.picture;
    user.lastLoginAt = new Date();
    await user.save();
    const token = signToken(user);
    setAuthCookie(res, token);
    await logAudit({ req, actor: { id: String(user._id), role: user.role }, action: 'auth.google_login', entityType: 'User', entityId: String(user._id) });
    console.log(`[auth][google] stage=login_success role=${user.role}`);
    res.json({ user: await loadPopulatedUser(String(user._id)) });
  })
);

router.post(
  '/google/register',
  asyncHandler(async (req, res) => {
    const input = parseWith(googleRegisterSchema, req.body);
    const payload = readGooglePurposeToken(input.registrationToken);
    const locality = await resolveLocalityInput({ localityId: input.localityId });
    const address = {
      localityId: locality._id,
      area: locality.name,
      district: locality.district || undefined,
      state: locality.state || undefined,
      pincode: (locality.pincodes && locality.pincodes[0]) || undefined,
    };

    if (payload.purpose === 'google_complete') {
      const user = await User.findById(payload.userId);
      if (!user || !user.isActive || user.googleId !== payload.sub) {
        throw new ApiError(401, 'Your Google session is not valid. Please click Continue with Google again.', 'GOOGLE_SESSION_INVALID');
      }
      // Only complete missing registration details. Preserve existing name, role and data.
      user.address = { ...(user.address || {}), ...address } as any;
      if (input.phone) user.phone = input.phone;
      if (payload.picture) user.profilePicture = payload.picture;
      user.lastLoginAt = new Date();
      await user.save();
      const token = signToken(user);
      setAuthCookie(res, token);
      await logAudit({ req, actor: { id: String(user._id), role: user.role }, action: 'auth.google_profile_completed', entityType: 'User', entityId: String(user._id) });
      console.log('[auth][google] stage=profile_completion_success');
      res.json({ user: await loadPopulatedUser(String(user._id)) });
      return;
    }

    const existing = await User.findOne({ $or: [{ email: payload.email }, { googleId: payload.sub }] }).lean();
    if (existing) {
      throw new ApiError(409, 'An account with this email already exists. Please log in instead.', 'EMAIL_TAKEN');
    }
    const randomHash = await bcrypt.hash(`google-${payload.sub}-${Date.now()}-${Math.random()}`, 10);
    const user = await User.create({
      name: payload.name,
      email: payload.email,
      passwordHash: randomHash,
      role: 'citizen', // Google sign-up can only create Citizen accounts.
      googleId: payload.sub,
      profilePicture: payload.picture || undefined,
      phone: input.phone || undefined,
      address,
      isActive: true,
      isDemo: false,
      residenceStatus: 'unverified',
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
    await logAudit({ req, actor: { id: String(user._id), role: 'citizen' }, action: 'auth.google_register', entityType: 'User', entityId: String(user._id) });
    console.log('[auth][google] stage=registration_success role=citizen');
    res.status(201).json({ user: await loadPopulatedUser(String(user._id)) });
  })
);

router.post('/logout', asyncHandler(async (req, res) => {
  const header = req.headers.authorization;
  const bearer = header && header.startsWith('Bearer ') ? header.slice(7) : null;
  const token = (req.cookies && req.cookies[AUTH_COOKIE]) || bearer;
  if (token) {
    try {
      const payload = jwt.verify(token, env.jwtSecret) as { sub?: string };
      if (typeof payload.sub === 'string') {
        await User.updateOne({ _id: payload.sub }, { $inc: { tokenVersion: 1 } });
      }
    } catch {
      // Expired/invalid tokens are already unusable; still clear the browser cookie.
    }
  }
  clearAuthCookie(res);
  res.json({ message: 'You have been logged out.' });
}));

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
    let localityChanged = false;
    if (data.address?.localityId) {
      const locality = await resolveLocalityInput({ localityId: data.address.localityId });
      const currentLocalityMatches = currentAddress.localityId
        ? String(currentAddress.localityId) === String(locality._id)
        : sameArea(currentAddress.area, locality.name);
      localityChanged = existing.role === 'citizen' && !currentLocalityMatches;
      address.localityId = locality._id;
      address.area = locality.name;
      address.district = data.address.district || locality.district || address.district;
      address.state = data.address.state || locality.state || address.state;
      address.pincode = data.address.pincode || (locality.pincodes && locality.pincodes[0]) || address.pincode;
    }
    if (data.address) update.address = address;
    if (localityChanged) {
      // Residence approval is locality-specific. A citizen changing locality
      // must request a fresh check; any pending request for the old locality
      // is closed so it cannot later grant eligibility in the new one.
      const closedAt = new Date();
      await ResidenceVerification.updateMany(
        { user: existing._id, status: 'pending' },
        {
          $set: {
            status: 'rejected',
            decisionNote: 'Automatically closed because the registered locality changed. Submit a new residence check for the updated locality.',
            reviewedBy: null,
            reviewedAt: closedAt,
          },
        }
      );
      update.residenceStatus = 'unverified';
    }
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
    user.tokenVersion = Number(user.tokenVersion || 0) + 1;
    await user.save();
    // Re-issue this browser's session with the new version; every other session
    // is invalidated immediately after a password change.
    setAuthCookie(res, signToken(user));
    await logAudit({ req, actor: req.user, action: 'auth.password_changed', entityType: 'User', entityId: req.user!.id });
    res.json({ message: 'Password changed successfully.' });
  })
);

router.get(
  '/residence',
  requireAuth,
  requireRole('citizen'),
  asyncHandler(async (req, res) => {
    res.json(await getResidenceStatus(req.user!.id));
  })
);

router.post(
  '/residence/request',
  requireAuth,
  requireRole('citizen'),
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
