import { useEffect, useRef, useState } from 'react';
import { Crosshair, Loader2, Search } from 'lucide-react';
import { useLocationContext } from '../lib/location';
import { ApiError, get } from '../lib/api';
import { Alert, Button, Field, Input } from './ui';

interface Locality {
  id: string;
  name: string;
  district?: string;
  tehsil?: string;
  state?: string;
  pincodes?: string[];
  isActive?: boolean;
}

interface Place {
  lat: number;
  lng: number;
  displayName?: string;
  address: string;
  area: string;
  district: string;
  state: string;
  pincode: string;
  tehsil?: string;
  manual?: boolean;
}

function normalize(value: string | undefined | null): string {
  return (value || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function findMatchingLocality(place: Place, localities: Locality[]): Locality | null {
  const placeArea = normalize(place.area);
  const placeDistrict = normalize(place.district);
  const placePin = (place.pincode || '').trim();

  if (placeArea) {
    const exact = localities.find((l) => normalize(l.name) === placeArea);
    if (exact) return exact;
  }

  if (placePin) {
    const pinMatches = localities.filter((l) => (l.pincodes || []).includes(placePin));
    if (pinMatches.length === 1) return pinMatches[0];
    if (pinMatches.length > 1 && placeDistrict) {
      const districtMatch = pinMatches.find((l) => normalize(l.district) === placeDistrict);
      if (districtMatch) return districtMatch;
    }
  }

  if (placeArea && placeDistrict) {
    const combined = localities.find(
      (l) => normalize(l.district) === placeDistrict && normalize(l.name) === placeArea
    );
    if (combined) return combined;
  }

  return null;
}

interface LocalityPickerProps {
  id: string;
  value: string;
  onChange: (localityId: string) => void;
  onPlace?: (place: { district?: string; pincode?: string }) => void;
  error?: string;
  hint?: string;
  label?: string;
  required?: boolean;
}

export default function LocalityPicker({ id, value, onChange, onPlace, error, hint, label = 'Locality / ward', required = false }: LocalityPickerProps) {
  const [localities, setLocalities] = useState<Locality[]>([]);
  const [localityQuery, setLocalityQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [locating, setLocating] = useState(false);
  const [gpsMessage, setGpsMessage] = useState('');
  const [gpsTone, setGpsTone] = useState<'success' | 'error' | ''>('');
  const autoAppliedRef = useRef(false);
  const locationCtx = useLocationContext();
  const detectedPlace = locationCtx.place as Place | null;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    get('/meta/localities')
      .then((d) => {
        if (cancelled) return;
        setLocalities(d.localities || []);
      })
      .catch((err: any) => {
        if (cancelled) return;
        setLocalities([]);
        setLoadError(err instanceof ApiError ? err.message : 'Could not load the locality list. Check your connection and try again.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!localities.length || !detectedPlace || detectedPlace.manual || autoAppliedRef.current) return;
    autoAppliedRef.current = true;
    applyPlace(detectedPlace);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [localities, detectedPlace]);

  const filteredLocalities = localities.filter((l) => {
    const q = localityQuery.trim().toLowerCase();
    if (!q) return true;
    return `${l.name} ${l.district || ''} ${l.state || ''}`.toLowerCase().includes(q);
  });

  const applyPlace = (place: Place) => {
    const match = findMatchingLocality(place, localities);
    if (match) {
      onChange(match.id);
      onPlace?.({
        district: place.district || match.district || undefined,
        pincode: place.pincode || (match.pincodes && match.pincodes[0]) || undefined,
      });
      setGpsMessage(`Location detected. We matched your area to "${match.name}". Review the selection and submit. Location is not proof of residence.`);
      setGpsTone('success');
    } else {
      setGpsMessage('Location detected, but no matching locality was found. Please search and select your locality manually. Location is not proof of residence.');
      setGpsTone('error');
      onPlace?.({ district: place.district || undefined, pincode: place.pincode || undefined });
    }
  };

  const useMyLocation = () => {
    setGpsMessage('');
    setGpsTone('');
    if (!('geolocation' in navigator)) {
      setGpsMessage('This browser does not support location detection. Search and select your locality manually.');
      setGpsTone('error');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const latitude = Number(pos.coords.latitude.toFixed(6));
        const longitude = Number(pos.coords.longitude.toFixed(6));
        try {
          const data = await get<{ place: Place }>(`/location/reverse?lat=${latitude}&lng=${longitude}`);
          applyPlace(data.place);
        } catch (err: any) {
          setGpsMessage(err instanceof ApiError ? err.message : 'Address lookup failed. Please search and select your locality manually.');
          setGpsTone('error');
        } finally {
          setLocating(false);
        }
      },
      (err) => {
        setLocating(false);
        const msg =
          err.code === err.PERMISSION_DENIED
            ? 'Location permission was denied. Allow location access in your browser, or search and select your locality manually.'
            : err.code === err.TIMEOUT
              ? 'Location detection timed out. Try again, or search and select your locality manually.'
              : 'Your location could not be detected. Search and select your locality manually.';
        setGpsMessage(msg);
        setGpsTone('error');
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 }
    );
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" onClick={useMyLocation} loading={locating} size="sm">
          {locating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Crosshair className="h-4 w-4" />}
          {locating ? 'Detecting location…' : 'Use my current location'}
        </Button>
        <div className="relative min-w-[180px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input id={`${id}-search`} placeholder="Search locality" value={localityQuery} onChange={(e) => setLocalityQuery(e.target.value)} className="pl-9" />
        </div>
      </div>
      {gpsMessage && <Alert tone={gpsTone === 'success' ? 'success' : 'warning'}>{gpsMessage}</Alert>}
      {loading ? (
        <p className="text-xs text-slate-500">Loading localities…</p>
      ) : loadError ? (
        <Alert tone="error">{loadError}</Alert>
      ) : localities.length === 0 ? (
        <Alert tone="warning">No active localities are available. Contact your administrator to set up the locality list before registering.</Alert>
      ) : filteredLocalities.length === 0 ? (
        <p className="text-xs text-slate-500">No localities match your search. Try a different term.</p>
      ) : null}
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="jt-input" disabled={loading || localities.length === 0}>
        <option value="">Select your locality</option>
        {filteredLocalities.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name}
            {l.district ? ` — ${l.district}` : ''}
            {l.state ? `, ${l.state}` : ''}
          </option>
        ))}
      </select>
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
      {error && <p className="text-xs font-medium text-rose-600">{error}</p>}
    </div>
  );
}