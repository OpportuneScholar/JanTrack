import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User, publicUser } from '../models/User';
import { Notification } from '../models/Notification';
import { requireAuth, setAuthCookie, clearAuthCookie, signToken } from '../middleware/auth';
import { ApiError, asyncHandler } from '../utils/errors';
import { parseWith } from '../utils/validate';
import { logAudit } from '../services/audit';

const router = Router();

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(80),
  email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(120),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(100),
  phone: z.string().trim().max(20).optional().or(z.literal('')),
  area: z.string().trim().min(2, 'Enter your area or locality.').max(120, 'Area name is too long.'),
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
    const passwordHash = await bcrypt.hash(data.password, 10);
    // Self-registration always creates a CITIZEN account. Officer and admin accounts are created by an administrator.
    const user = await User.create({
      name: data.name,
      email: data.email,
      passwordHash,
      role: 'citizen',
      phone: data.phone || undefined,
      address: {
        area: data.area,
        district: data.district || undefined,
        state: data.state || undefined,
        pincode: data.pincode || undefined,
      },
      isActive: true,
      isDemo: false,
    });
    const token = signToken(user);
    setAuthCookie(res, token);
    await Notification.create({
      user: user._id,
      type: 'welcome',
      title: 'Welcome to JanTrack',
      message: 'Report a public problem, track progress, and help verify repairs in your city.',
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
    const update: Record<string, unknown> = { name: data.name, phone: data.phone || undefined };
    if (data.address) update.address = data.address;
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
    await user.save();
    await logAudit({ req, actor: req.user, action: 'auth.password_changed', entityType: 'User', entityId: req.user!.id });
    res.json({ message: 'Password changed successfully.' });
  })
);

export default router;
