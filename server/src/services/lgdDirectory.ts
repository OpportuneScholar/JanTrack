import { Locality } from '../models/Locality';
import { env } from '../config/env';
import { Setting } from '../models/Setting';

const OFFICIAL_LGD_SUBDISTRICT_CSV =
  'https://www.data.gov.in/files/ogd20/ogdpv2dms/s3fs-public/datafile/lgd_subdistricts.csv';
const SYNC_SETTING_KEY = 'directory.lgd.subdistricts.sync';
const RESYNC_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
const MIN_EXPECTED_ROWS = 5000;
const BATCH_SIZE = 500;

export interface LgdSubdistrictRow {
  lgdCode: string;
  name: string;
  district: string;
  state: string;
}

function normalizeHeader(value: string): string {
  return value.replace(/^\uFEFF/, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** RFC-4180 style CSV reader that preserves quoted commas and escaped quotes. */
function parseCsv(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, '');
  const firstLine = source.split(/\r?\n/, 1)[0] || '';
  const commaCount = (firstLine.match(/,/g) || []).length;
  const semicolonCount = (firstLine.match(/;/g) || []).length;
  const delimiter = semicolonCount > commaCount ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (char === '"') {
      if (quoted && source[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === delimiter && !quoted) {
      row.push(cell.trim());
      cell = '';
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && source[index + 1] === '\n') index += 1;
      row.push(cell.trim());
      if (row.some((value) => value.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }

  row.push(cell.trim());
  if (row.some((value) => value.length > 0)) rows.push(row);
  return rows;
}

/**
 * Parses the official OGD/LGD "All Sub-Districts of India" CSV.
 * The minimum row count prevents a login/error page or truncated download
 * from being mistaken for a complete national directory.
 */
/**
 * Normalizes paginated records returned by the official OGD resource API.
 * The API publishes lower-case snake_case field names rather than CSV headers.
 */
export function parseLgdSubdistrictApiRecords(
  records: unknown,
  minimumRows = MIN_EXPECTED_ROWS
): LgdSubdistrictRow[] {
  if (!Array.isArray(records)) throw new Error('The official OGD API response did not contain a records array.');
  const byCode = new Map<string, LgdSubdistrictRow>();
  for (const item of records) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const values = new Map<string, string>();
    for (const [key, value] of Object.entries(item as Record<string, unknown>)) {
      values.set(normalizeHeader(key), value === null || value === undefined ? '' : String(value).trim());
    }
    const row: LgdSubdistrictRow = {
      lgdCode: values.get('subdistrictcode') || values.get('lgdsubdistrictcode') || '',
      name: values.get('subdistrictnameenglish') || values.get('subdistrictname') || '',
      district: values.get('districtnameenglish') || values.get('districtname') || '',
      state: values.get('statenameenglish') || values.get('statename') || '',
    };
    if (!row.lgdCode || !row.name || !row.district || !row.state) continue;
    byCode.set(row.lgdCode, row);
  }
  const result = Array.from(byCode.values());
  if (result.length < minimumRows) {
    throw new Error(`The official OGD API returned only ${result.length} valid unique sub-districts; expected at least ${minimumRows}.`);
  }
  return result;
}

async function fetchOfficialLgdApiRows(apiKey: string): Promise<LgdSubdistrictRow[]> {
  const resourceId = '6be51a29-876a-403a-a6da-42fde795e751';
  const pageSize = 100;
  const maxPages = 100;
  const rows = new Map<string, LgdSubdistrictRow>();
  let offset = 0;
  let total = Number.POSITIVE_INFINITY;

  for (let page = 0; page < maxPages && offset < total; page += 1) {
    const url = new URL(`https://api.data.gov.in/resource/${resourceId}`);
    url.searchParams.set('api-key', apiKey);
    url.searchParams.set('format', 'json');
    url.searchParams.set('offset', String(offset));
    url.searchParams.set('limit', String(pageSize));

    const response = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'JanTrack/1.0 (LGD directory sync)' },
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      throw new Error(`Official OGD API request failed with HTTP ${response.status}. Check DATA_GOV_IN_API_KEY in the server environment.`);
    }

    const payload = await response.json() as {
      status?: string;
      message?: string;
      total?: number | string;
      count?: number | string;
      records?: unknown[];
    };
    if (!Array.isArray(payload.records)) {
      throw new Error('The official OGD API did not return paginated records. Check the API key and LGD resource access.');
    }

    const pageRows = parseLgdSubdistrictApiRecords(payload.records, 0);
    for (const row of pageRows) rows.set(row.lgdCode, row);

    const reportedTotal = Number(payload.total);
    if (Number.isFinite(reportedTotal) && reportedTotal > 0) total = reportedTotal;
    offset += payload.records.length;
    if (payload.records.length === 0 || payload.records.length < pageSize) break;

    // Stay conservative with the public government API and avoid burst requests.
    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  const result = Array.from(rows.values());
  if (result.length < MIN_EXPECTED_ROWS) {
    throw new Error(`Official OGD API sync returned ${result.length} unique LGD records; expected at least ${MIN_EXPECTED_ROWS}. No directory update was saved.`);
  }
  return result;
}

export function parseLgdSubdistrictCsv(text: string, minimumRows = MIN_EXPECTED_ROWS): LgdSubdistrictRow[] {
  if (text.trimStart().startsWith('<')) {
    throw new Error('The LGD download returned HTML instead of a CSV file.');
  }

  const records = parseCsv(text);
  if (records.length < 2) throw new Error('The LGD CSV is empty.');

  const headers = records[0].map(normalizeHeader);
  const findIndex = (...names: string[]) => headers.findIndex((name) => names.includes(name));
  const codeIndex = findIndex('subdistrictcode', 'subdistrictlgdcode', 'lgdsubdistrictcode');
  const nameIndex = findIndex('subdistrictnameenglish', 'subdistrictname', 'subdistrictnameinenglish');
  const districtIndex = findIndex('districtnameenglish', 'districtname', 'districtnameinenglish');
  const stateIndex = findIndex('statenameenglish', 'statename', 'statenameinenglish');

  if ([codeIndex, nameIndex, districtIndex, stateIndex].some((index) => index < 0)) {
    throw new Error('The LGD CSV does not contain the required state, district and sub-district columns.');
  }

  const byCode = new Map<string, LgdSubdistrictRow>();
  for (const cells of records.slice(1)) {
    const row: LgdSubdistrictRow = {
      lgdCode: cells[codeIndex] || '',
      name: cells[nameIndex] || '',
      district: cells[districtIndex] || '',
      state: cells[stateIndex] || '',
    };
    if (!row.lgdCode || !row.name || !row.district || !row.state) continue;
    byCode.set(row.lgdCode, {
      lgdCode: row.lgdCode.trim(),
      name: row.name.trim(),
      district: row.district.trim(),
      state: row.state.trim(),
    });
  }

  const result = Array.from(byCode.values());
  if (result.length < minimumRows) {
    throw new Error(`The LGD CSV only contained ${result.length} valid sub-districts; expected at least ${minimumRows}. No records were imported.`);
  }
  return result;
}

async function ensureLocalityIndexes() {
  await Locality.createCollection().catch((error: any) => {
    if (error?.code !== 48 && error?.codeName !== 'NamespaceExists') throw error;
  });

  // Older JanTrack versions made the name/district/state key unique for every
  // row. LGD codes are the correct identity for sub-districts, so scope the
  // name-based uniqueness rule to citizen/admin-created neighbourhoods.
  const indexes = await Locality.collection.indexes();
  const oldIdentityIndex = indexes.find((index: any) =>
    index.unique &&
    !index.partialFilterExpression &&
    index.key?.name === 1 &&
    index.key?.district === 1 &&
    index.key?.state === 1
  );
  if (oldIdentityIndex?.name) {
    await Locality.collection.dropIndex(oldIdentityIndex.name);
  }

  await Locality.collection.updateMany(
    { kind: { $exists: false } },
    { $set: { kind: 'locality' } }
  );

  const refreshed = await Locality.collection.indexes();
  if (!refreshed.some((index: any) => index.name === 'name_1_district_1_state_1')) {
    await Locality.collection.createIndex(
      { name: 1, district: 1, state: 1 },
      {
        name: 'name_1_district_1_state_1',
        unique: true,
        partialFilterExpression: { kind: 'locality' },
      }
    );
  }
  if (!refreshed.some((index: any) => index.key?.lgdCode === 1)) {
    await Locality.collection.createIndex({ lgdCode: 1 }, { unique: true, sparse: true });
  }
}

/**
 * Keeps India's LGD tehsil/taluka/mandal/circle directory in JanTrack itself.
 * It runs from the server, not from a citizen's browser, and refreshes weekly.
 */
export async function syncLgdSubdistrictDirectory(force = false): Promise<{
  skipped: boolean;
  total: number;
  created: number;
  updated: number;
}> {
  const [existingCount, syncRecord] = await Promise.all([
    Locality.countDocuments({ kind: 'subdistrict', lgdCode: { $exists: true, $ne: '' } }),
    Setting.findOne({ key: SYNC_SETTING_KEY }).lean(),
  ]);

  const savedValue = (syncRecord as any)?.value || {};
  const lastSyncedAt = savedValue.syncedAt ? new Date(savedValue.syncedAt).getTime() : 0;
  if (!force && existingCount >= MIN_EXPECTED_ROWS && Number.isFinite(lastSyncedAt) && Date.now() - lastSyncedAt < RESYNC_AFTER_MS) {
    return { skipped: true, total: existingCount, created: 0, updated: 0 };
  }

  let rows: LgdSubdistrictRow[];
  let source: string;
  if (env.dataGovInApiKey) {
    rows = await fetchOfficialLgdApiRows(env.dataGovInApiKey);
    source = 'data.gov.in official API';
  } else {
    const response = await fetch(OFFICIAL_LGD_SUBDISTRICT_CSV, {
      headers: {
        Accept: 'text/csv,application/csv;q=0.9,*/*;q=0.5',
        'User-Agent': 'JanTrack/1.0 (India administrative locality directory sync)',
      },
      signal: AbortSignal.timeout(25000),
    });
    if (!response.ok) {
      const apiHint = response.status === 403
        ? ' The OGD download is access-gated; configure DATA_GOV_IN_API_KEY in Render to use the official paginated API.'
        : '';
      throw new Error(`Official LGD CSV download failed with HTTP ${response.status}.${apiHint}`);
    }
    rows = parseLgdSubdistrictCsv(await response.text());
    source = 'data.gov.in official CSV';
  }
  await ensureLocalityIndexes();

  let created = 0;
  let updated = 0;
  for (let offset = 0; offset < rows.length; offset += BATCH_SIZE) {
    const batch = rows.slice(offset, offset + BATCH_SIZE);
    const result = await Locality.bulkWrite(
      batch.map((row) => ({
        updateOne: {
          filter: { lgdCode: row.lgdCode },
          update: {
            $set: {
              name: row.name,
              district: row.district,
              tehsil: row.name,
              state: row.state,
              kind: 'subdistrict',
              lgdCode: row.lgdCode,
              isActive: true,
              isDemo: false,
            },
            $setOnInsert: {
              pincodes: [],
              center: { type: 'Point', coordinates: [0, 0] },
            },
          },
          upsert: true,
        },
      })),
      { ordered: false }
    );
    created += result.upsertedCount;
    updated += result.modifiedCount;
  }

  await Setting.findOneAndUpdate(
    { key: SYNC_SETTING_KEY },
    {
      $set: {
        value: {
          syncedAt: new Date().toISOString(),
          source: `Local Government Directory / ${source}`,
          recordCount: rows.length,
        },
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  return { skipped: false, total: rows.length, created, updated };
}
