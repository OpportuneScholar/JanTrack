import {
  ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { get } from './api';
import type { Place } from './types';

export type LocationStatus =
  | 'idle'
  | 'detecting'
  | 'granted'
  | 'manual'
  | 'denied'
  | 'unavailable'
  | 'error';

export type LocationConsent = 'unknown' | 'granted' | 'denied';

interface LocationContextValue {
  status: LocationStatus;
  consent: LocationConsent;
  place: Place | null;
  error: string;
  requestLocation: (force?: boolean) => Promise<void>;
  setManualPlace: (input: { area: string; district?: string; state: string }) => void;
  clearLocation: () => void;
}

const CONSENT_KEY = 'jantrack_loc_consent';
const PLACE_KEY = 'jantrack_loc_place';
const PROMPTED_KEY = 'jantrack_loc_prompted';

const LocationContext = createContext<LocationContextValue | null>(null);

function readConsent(): LocationConsent {
  try {
    const v = localStorage.getItem(CONSENT_KEY);
    if (v === 'granted' || v === 'denied') return v;
  } catch {
    /* ignore */
  }
  return 'unknown';
}

function readPlace(): Place | null {
  try {
    const raw = localStorage.getItem(PLACE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.lat === 'number' && typeof parsed.lng === 'number') {
      return parsed as Place;
    }
  } catch {
    /* ignore */
  }
  return null;
}

function writeConsent(v: LocationConsent) {
  try {
    localStorage.setItem(CONSENT_KEY, v);
  } catch {
    /* ignore */
  }
}

function writePlace(p: Place | null) {
  try {
    if (p) localStorage.setItem(PLACE_KEY, JSON.stringify(p));
    else localStorage.removeItem(PLACE_KEY);
  } catch {
    /* ignore */
  }
}

export function LocationProvider({ children }: { children: ReactNode }) {
  const [consent, setConsent] = useState<LocationConsent>(readConsent);
  const [status, setStatus] = useState<LocationStatus>(() => {
    const c = readConsent();
    const p = readPlace();
    if (p?.manual) return 'manual';
    if (c === 'granted' && p) return 'granted';
    if (c === 'denied') return 'denied';
    return 'idle';
  });
  const [place, setPlace] = useState<Place | null>(readPlace);
  const [error, setError] = useState('');
  const detectingRef = useRef(false);

  const reverseGeocode = useCallback(async (lat: number, lng: number): Promise<Place> => {
    const data = await get<{ place: Place }>(
      `/location/reverse?lat=${lat.toFixed(6)}&lng=${lng.toFixed(6)}`
    );
    return data.place;
  }, []);

  const detectOnce = useCallback(
    (highAccuracy: boolean): Promise<GeolocationPosition> => {
      return new Promise((resolve, reject) => {
        if (!('geolocation' in navigator)) {
          reject(new Error('unavailable'));
          return;
        }
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: highAccuracy,
          timeout: highAccuracy ? 12000 : 15000,
          maximumAge: 30000,
        });
      });
    },
    []
  );

  const requestLocation = useCallback(
    async (force = false) => {
      if (detectingRef.current) return;
      if (!('geolocation' in navigator)) {
        setStatus('unavailable');
        setError('This browser does not support location detection.');
        return;
      }
      if (consent === 'denied' && !force) {
        setStatus('denied');
        return;
      }
      detectingRef.current = true;
      setStatus('detecting');
      setError('');
      try {
        let pos: GeolocationPosition;
        try {
          pos = await detectOnce(true);
        } catch (e: any) {
          // Retry once with lower accuracy on timeout/position error.
          if (e?.code === 3 || e?.code === 2) {
            pos = await detectOnce(false);
          } else {
            throw e;
          }
        }
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const p = await reverseGeocode(lat, lng);
        setPlace(p);
        writePlace(p);
        setConsent('granted');
        writeConsent('granted');
        setStatus('granted');
      } catch (e: any) {
        const code = e?.code;
        if (code === 1) {
          setConsent('denied');
          writeConsent('denied');
          setStatus('denied');
          setError('Location permission was denied. You can enable it later from your browser settings.');
          writePlace(null);
          setPlace(null);
        } else if (code === 2) {
          setStatus('error');
          setError('Your position could not be determined. Try again.');
        } else if (code === 3) {
          setStatus('error');
          setError('Location detection timed out. Try again.');
        } else if (e?.message === 'unavailable') {
          setStatus('unavailable');
          setError('This browser does not support location detection.');
        } else {
          setStatus('error');
          setError(e?.message || 'Location detection failed.');
        }
      } finally {
        detectingRef.current = false;
      }
    },
    [consent, detectOnce, reverseGeocode]
  );

  const setManualPlace = useCallback((input: { area: string; district?: string; state: string }) => {
    const area = input.area.trim();
    const state = input.state.trim();
    const district = (input.district || '').trim() || area;
    const manualPlace: Place = {
      lat: 0,
      lng: 0,
      address: [area, district !== area ? district : '', state].filter(Boolean).join(', '),
      area,
      district,
      state,
      pincode: '',
      manual: true,
    };
    setPlace(manualPlace);
    writePlace(manualPlace);
    setStatus('manual');
    setError('');
  }, []);

  const clearLocation = useCallback(() => {
    setPlace(null);
    writePlace(null);
    setConsent('unknown');
    writeConsent('unknown' as LocationConsent);
    setStatus('idle');
    setError('');
  }, []);

  // Auto-prompt on first visit (once per session).
  useEffect(() => {
    let prompted = false;
    try {
      prompted = sessionStorage.getItem(PROMPTED_KEY) === '1';
    } catch {
      /* ignore */
    }
    if (prompted) return;
    try {
      sessionStorage.setItem(PROMPTED_KEY, '1');
    } catch {
      /* ignore */
    }
    // A saved place (GPS or manual) is reused across pages and after login.
    // Do not ask the browser for GPS again when a place is already known.
    if (readPlace()) return;
    if (consent === 'denied') {
      setStatus('denied');
      return;
    }
    // No saved place yet: attempt one location request.
    requestLocation(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const value = useMemo<LocationContextValue>(
    () => ({ status, consent, place, error, requestLocation, setManualPlace, clearLocation }),
    [status, consent, place, error, requestLocation, setManualPlace, clearLocation]
  );

  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

export function useLocationContext(): LocationContextValue {
  const ctx = useContext(LocationContext);
  if (!ctx) throw new Error('useLocationContext must be used inside LocationProvider');
  return ctx;
}