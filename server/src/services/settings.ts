import { Setting } from '../models/Setting';
import { DEFAULT_SETTINGS, PlatformSettings } from '../utils/constants';

let cache: { value: PlatformSettings; at: number } | null = null;
const CACHE_MS = 3000;

function coerce(key: keyof PlatformSettings, raw: unknown): unknown {
  const fallback = DEFAULT_SETTINGS[key];
  if (typeof fallback === 'boolean') return typeof raw === 'boolean' ? raw : fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

export async function getSettings(force = false): Promise<PlatformSettings> {
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  const docs = await Setting.find({ key: { $in: Object.keys(DEFAULT_SETTINGS) } }).lean();
  const value: PlatformSettings = { ...DEFAULT_SETTINGS };
  for (const doc of docs) {
    if (doc.key in DEFAULT_SETTINGS) {
      (value as any)[doc.key] = coerce(doc.key as keyof PlatformSettings, doc.value);
    }
  }
  value.verificationQuorum = Math.min(10, Math.max(1, Math.round(value.verificationQuorum)));
  cache = { value, at: Date.now() };
  return value;
}

export async function updateSettings(
  patch: Partial<PlatformSettings>,
  adminId?: string
): Promise<PlatformSettings> {
  const keys = Object.keys(DEFAULT_SETTINGS) as (keyof PlatformSettings)[];
  for (const key of keys) {
    if (patch[key] !== undefined) {
      await Setting.findOneAndUpdate(
        { key },
        { $set: { value: patch[key], updatedBy: adminId || null } },
        { upsert: true, new: true }
      );
    }
  }
  cache = null;
  return getSettings(true);
}

export function clearSettingsCache(): void {
  cache = null;
}
