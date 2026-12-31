import { Setting } from '../models/Setting';
import { isDemoScopeActive } from '../db/demoScope';
import {
  DEFAULT_SETTINGS,
  NEGATIVE_OUTCOME_POLICIES,
  PlatformSettings,
  VERIFICATION_ELIGIBILITY_LEVELS,
} from '../utils/constants';

type CacheKey = 'default' | 'demo';
const caches: Partial<Record<CacheKey, { value: PlatformSettings; at: number } | null>> = {};
const CACHE_MS = 3000;
function cacheKey(): CacheKey {
  return isDemoScopeActive() ? 'demo' : 'default';
}

function coerce(key: keyof PlatformSettings, raw: unknown): unknown {
  const fallback = DEFAULT_SETTINGS[key];
  if (typeof fallback === 'boolean') return typeof raw === 'boolean' ? raw : fallback;
  if (key === 'negativeOutcomePolicy') {
    return NEGATIVE_OUTCOME_POLICIES.includes(raw as any) ? raw : fallback;
  }
  if (key === 'verificationEligibility') {
    return VERIFICATION_ELIGIBILITY_LEVELS.includes(raw as any) ? raw : fallback;
  }
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(key: keyof PlatformSettings, value: number): number {
  switch (key) {
    case 'verificationQuorum':
    case 'negativeDisputeThreshold':
      // Only the complainant can vote, so both thresholds must be one.
      return 1;
    case 'maxVerificationCycles':
      return Math.min(10, Math.max(1, Math.round(value)));
    case 'verificationWindowHours':
      return Math.min(720, Math.max(0, Math.round(value)));
    case 'minVoterAccountAgeHours':
      return Math.min(720, Math.max(0, Math.round(value)));
    case 'maxVotesPerDayPerCitizen':
      return Math.min(1000, Math.max(0, Math.round(value)));
    case 'voteBurstThreshold':
      return Math.min(1000, Math.max(0, Math.round(value)));
    default:
      return value;
  }
}

export async function getSettings(force = false): Promise<PlatformSettings> {
  const key = cacheKey();
  const cache = caches[key];
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  const docs = await Setting.find({ key: { $in: Object.keys(DEFAULT_SETTINGS) } }).lean();
  const value: PlatformSettings = { ...DEFAULT_SETTINGS };
  for (const doc of docs) {
    if (doc.key in DEFAULT_SETTINGS) {
      (value as any)[doc.key] = coerce(doc.key as keyof PlatformSettings, doc.value);
    }
  }
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof PlatformSettings)[]) {
    if (typeof value[key] === 'number') {
      (value as any)[key] = clamp(key, value[key] as number);
    }
  }
  caches[key] = { value, at: Date.now() };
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
  caches[cacheKey()] = null;
  return getSettings(true);
}

export function clearSettingsCache(): void {
  caches.default = null;
  caches.demo = null;
}
