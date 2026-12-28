import { Types } from 'mongoose';
import { Locality } from '../models/Locality';
import { ApiError, escapeRegex, isValidObjectId } from '../utils/errors';
import { normalizeArea } from '../utils/area';

export interface DemoLocalityDef {
  name: string;
  district: string;
  state: string;
  pincodes: string[];
  center: [number, number];
}

/** Demonstration localities. The centre is only used for maps and migration hints. */
export const DEMO_LOCALITIES: DemoLocalityDef[] = [
  { name: 'Indiranagar', district: 'Bengaluru Urban', state: 'Karnataka', pincodes: ['560038'], center: [77.6408, 12.9784] },
  { name: 'Koramangala', district: 'Bengaluru Urban', state: 'Karnataka', pincodes: ['560034'], center: [77.6245, 12.9352] },
  { name: 'Jayanagar', district: 'Bengaluru Urban', state: 'Karnataka', pincodes: ['560041'], center: [77.5938, 12.925] },
  { name: 'HSR Layout', district: 'Bengaluru Urban', state: 'Karnataka', pincodes: ['560102'], center: [77.6389, 12.9116] },
  { name: 'Whitefield', district: 'Bengaluru Urban', state: 'Karnataka', pincodes: ['560066'], center: [77.75, 12.9698] },
  { name: 'Malleshwaram', district: 'Bengaluru Urban', state: 'Karnataka', pincodes: ['560003'], center: [77.5713, 13.0068] },
  { name: 'Hebbal', district: 'Bengaluru Urban', state: 'Karnataka', pincodes: ['560024'], center: [77.597, 13.0358] },
  { name: 'Gomti Nagar', district: 'Lucknow', state: 'Uttar Pradesh', pincodes: ['226010'], center: [81.0085, 26.8528] },
  { name: 'Hazratganj', district: 'Lucknow', state: 'Uttar Pradesh', pincodes: ['226001'], center: [80.9462, 26.8489] },
  { name: 'Aliganj', district: 'Lucknow', state: 'Uttar Pradesh', pincodes: ['226024'], center: [80.9436, 26.8933] },
  { name: 'Indira Nagar', district: 'Lucknow', state: 'Uttar Pradesh', pincodes: ['226016'], center: [81.0102, 26.8882] },
  { name: 'Alambagh', district: 'Lucknow', state: 'Uttar Pradesh', pincodes: ['226005'], center: [80.9001, 26.801] },
];

export function serializeLocality(l: any) {
  return {
    id: String(l._id),
    name: l.name,
    district: l.district || '',
    tehsil: l.tehsil || '',
    state: l.state || '',
    pincodes: l.pincodes || [],
    center: l.center || null,
    isActive: Boolean(l.isActive),
    isDemo: Boolean(l.isDemo),
    kind: l.kind === 'subdistrict' ? 'subdistrict' : 'locality',
    lgdCode: l.lgdCode || '',
  };
}

/** Creates the demo localities when they are missing. Safe to run again (idempotent). */
export async function ensureDemoLocalities(isDemo = true): Promise<any[]> {
  const docs: any[] = [];
  for (const def of DEMO_LOCALITIES) {
    const doc = await Locality.findOneAndUpdate(
      { name: def.name, district: def.district, state: def.state },
      {
        $setOnInsert: {
          name: def.name,
          district: def.district,
          state: def.state,
          pincodes: def.pincodes,
          center: { type: 'Point', coordinates: def.center },
          isActive: true,
          isDemo,
          kind: 'locality',
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    docs.push(doc);
  }
  return docs;
}

export async function listActiveLocalities(q?: string) {
  const filter: Record<string, any> = { isActive: true };
  if (q && q.trim()) {
    // Match spacing and hyphen variations such as "Gomtinagar" vs "Gomti Nagar".
    const compact = q.trim().replaceAll(' ', '').replaceAll('-', '').replaceAll('_', '').replaceAll('.', '');
    const flexible = compact.split('').map((char) => escapeRegex(char)).join(String.fromCharCode(92) + 's*');
    const rx = new RegExp(flexible, 'i');
    filter.$or = [{ name: rx }, { district: rx }, { tehsil: rx }, { state: rx }, { pincodes: rx }];
  }
  return Locality.find(filter).sort({ kind: 1, name: 1 }).limit(200).lean();
}

export async function getActiveLocalityById(id: string) {
  if (!isValidObjectId(id)) {
    throw new ApiError(400, 'Select a valid active locality.', 'INVALID_LOCALITY');
  }
  const locality = await Locality.findById(id).lean();
  if (!locality || !(locality as any).isActive) {
    throw new ApiError(400, 'Select a valid active locality.', 'INVALID_LOCALITY');
  }
  return locality as any;
}

/** Finds an active locality whose name matches a free-text area (legacy compatibility bridge). */
export async function findActiveLocalityByName(area: unknown) {
  const wanted = normalizeArea(area);
  if (!wanted) return null;
  const all = await Locality.find({ isActive: true }).lean();
  return (all as any[]).find((l) => normalizeArea(l.name) === wanted) || null;
}

/**
 * Resolves the locality for a citizen profile or a complaint. A localityId is
 * preferred. For backward compatibility, a free-text area that matches an
 * active locality name is also accepted. Unknown or inactive values are rejected.
 */
export async function resolveLocalityInput(input: { localityId?: unknown; area?: unknown }) {
  const rawId = typeof input.localityId === 'string' ? input.localityId.trim() : '';
  if (rawId) return getActiveLocalityById(rawId);
  if (input.area !== undefined && input.area !== null && String(input.area).trim()) {
    const byName = await findActiveLocalityByName(input.area);
    if (byName) return byName;
  }
  throw new ApiError(400, 'Select a valid active locality from the list.', 'INVALID_LOCALITY', {
    localityId: 'Select a valid active locality from the list.',
  });
}

export function toObjectId(id: string): Types.ObjectId {
  return new Types.ObjectId(id);
}
