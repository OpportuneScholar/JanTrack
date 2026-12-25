import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env';
import { requireAuth } from '../middleware/auth';
import { ApiError, asyncHandler } from '../utils/errors';
import { parseWith } from '../utils/validate';

const router = Router();

const cache = new Map<string, { value: unknown; at: number }>();
const CACHE_MS = 60 * 60 * 1000;
let lastCall = 0;

function setCache(key: string, value: unknown) {
  if (cache.size > 500) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, { value, at: Date.now() });
}

/** Calls Nominatim (OpenStreetMap) with a small delay to respect its usage policy. */
async function nominatimFetch(url: string): Promise<any> {
  const wait = Math.max(0, 1100 - (Date.now() - lastCall));
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  lastCall = Date.now();
  let response: Response;
  try {
    response = await fetch(url, {
      headers: {
        'User-Agent': env.nominatimUserAgent,
        Accept: 'application/json',
        'Accept-Language': 'en',
      },
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new ApiError(502, 'The address lookup service (OpenStreetMap) did not respond. You can still place the location on the map and type the address manually.', 'GEOCODE_UNAVAILABLE');
  }
  if (!response.ok) {
    throw new ApiError(502, 'The address lookup service (OpenStreetMap) returned an error. Please try again later or enter the address manually.', 'GEOCODE_UNAVAILABLE');
  }
  return response.json();
}

function toPlace(item: any) {
  const a = item.address || {};
  const area =
    a.neighbourhood || a.suburb || a.residential || a.quarter || a.hamlet || a.village || a.road || '';
  const district = a.city_district || a.district || a.county || a.city || a.town || a.municipality || '';
  const state = a.state || '';
  const pincode = a.postcode || '';
  const address = item.display_name || [a.house_number, a.road, area, district, state, pincode].filter(Boolean).join(', ');
  return {
    lat: Number(item.lat),
    lng: Number(item.lon),
    displayName: item.display_name || address,
    address,
    area,
    district,
    state,
    pincode,
  };
}

const reverseSchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
});

router.get(
  '/reverse',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { lat, lng } = parseWith(reverseSchema, req.query);
    const key = `rev:${lat.toFixed(5)},${lng.toFixed(5)}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) {
      res.json(hit.value);
      return;
    }
    const url = `${env.nominatimBaseUrl}/reverse?format=jsonv2&addressdetails=1&zoom=18&lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lng))}`;
    const data = await nominatimFetch(url);
    const place = toPlace({ ...data, lat, lon: lng });
    const payload = { place };
    setCache(key, payload);
    res.json(payload);
  })
);

const searchSchema = z.object({
  q: z.string().trim().min(3, 'Type at least 3 characters to search.').max(160),
});

router.get(
  '/search',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { q } = parseWith(searchSchema, req.query);
    const key = `search:${q.toLowerCase()}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) {
      res.json(hit.value);
      return;
    }
    const url = `${env.nominatimBaseUrl}/search?format=jsonv2&addressdetails=1&limit=5&q=${encodeURIComponent(q)}`;
    const data = await nominatimFetch(url);
    const results = Array.isArray(data) ? data.map(toPlace) : [];
    const payload = { results };
    setCache(key, payload);
    res.json(payload);
  })
);

export default router;
