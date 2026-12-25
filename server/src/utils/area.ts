import { escapeRegex } from './errors';

/** Lowercases an area name, collapses spaces and removes a trailing "(demo)" label. */
export function normalizeArea(value: unknown): string {
  return String(value ?? '')
    .replace(/\(demo\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** True when two area names describe the same locality. */
export function sameArea(a: unknown, b: unknown): boolean {
  const x = normalizeArea(a);
  const y = normalizeArea(b);
  return Boolean(x && y && x === y);
}

/** MongoDB filter for complaints in an area (case-insensitive, "(demo)" optional). */
export function areaFilter(area: string): Record<string, unknown> {
  const clean = normalizeArea(area);
  if (!clean) return {};
  return { 'location.area': new RegExp(`^\\s*${escapeRegex(clean)}(\\s*\\(demo\\))?\\s*$`, 'i') };
}