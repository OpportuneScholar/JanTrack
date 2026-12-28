import { useEffect, useRef, useState } from 'react';
import { Crosshair, Loader2, Search } from 'lucide-react';
import { useLocationContext } from '../lib/location';
import { ApiError, get, post } from '../lib/api';
import { findMatchingLocality } from '../lib/localityMatch';
import type { LocalityCandidate, ReverseGeocodedPlace } from '../lib/localityMatch';
import { Alert, Button, Field, Input } from './ui';

interface Locality extends LocalityCandidate {
  tehsil?: string;
  isActive?: boolean;
  kind?: 'locality' | 'subdistrict';
  lgdCode?: string;
}

interface Place extends ReverseGeocodedPlace {
  displayName?: string;
  address: string;
  area: string;
  district: string;
  state: string;
  pincode: string;
  tehsil?: string;
  manual?: boolean;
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
  requesterEmail?: string;
}

export default function LocalityPicker({ id, value, onChange, onPlace, error, hint, label = 'Locality / ward', required = false, requesterEmail = '' }: LocalityPickerProps) {
  const [localities, setLocalities] = useState<Locality[]>([]);
  const [localityQuery, setLocalityQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [locating, setLocating] = useState(false);
  const [gpsMessage, setGpsMessage] = useState('');
  const [gpsTone, setGpsTone] = useState<'success' | 'info' | 'error' | ''>('');
  const [requestOpen, setRequestOpen] = useState(false);
  const [requestName, setRequestName] = useState('');
  const [requestDistrict, setRequestDistrict] = useState('');
  const [requestState, setRequestState] = useState('');
  const [requestPincode, setRequestPincode] = useState('');
  const [requestEmail, setRequestEmail] = useState(requesterEmail);
  const [requestBusy, setRequestBusy] = useState(false);
  const [requestMessage, setRequestMessage] = useState('');
  const autoAppliedRef = useRef(false);
  const locationCtx = useLocationContext();
  const detectedPlace = locationCtx.place as Place | null;

  useEffect(() => {
    let cancelled = false;
    const query = localityQuery.trim() || (!detectedPlace?.manual ? detectedPlace?.district || '' : '');
    const timer = window.setTimeout(() => {
      setLoading(true);
      setLoadError('');
      const suffix = query ? `?q=${encodeURIComponent(query)}` : '';
      get(`/meta/localities${suffix}`)
        .then((d) => {
          if (cancelled) return;
          setLocalities(d.localities || []);
        })
        .catch((err: any) => {
          if (cancelled) return;
          setLocalities([]);
          setLoadError(err instanceof ApiError ? err.message : 'Could not load localities. Check your connection and try again.');
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, localityQuery.trim() ? 220 : 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [localityQuery, detectedPlace?.district, detectedPlace?.manual]);


  useEffect(() => {
    if (!localities.length || !detectedPlace || detectedPlace.manual || autoAppliedRef.current) return;
    autoAppliedRef.current = true;
    applyPlace(detectedPlace);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [localities, detectedPlace]);

  const filteredLocalities = localities;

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
      const detectedArea = [place.area, place.district, place.state].filter(Boolean).join(', ');
      setGpsMessage(
        detectedArea
          ? `GPS detected near ${detectedArea}, but it could not be confidently matched to a configured JanTrack ward. Choose your locality from the list below. GPS is not proof of residence.`
          : 'GPS detected your position, but no configured JanTrack ward could be matched. Choose your locality from the list below. GPS is not proof of residence.'
      );
      setGpsTone('info');
      onPlace?.({ district: place.district || undefined, pincode: place.pincode || undefined });
    }
  };

  const openLocalityRequest = () => {
    setRequestName(localityQuery.trim() || detectedPlace?.area || '');
    setRequestDistrict(detectedPlace?.district || '');
    setRequestState(detectedPlace?.state || '');
    setRequestPincode(detectedPlace?.pincode || '');
    setRequestEmail(requesterEmail);
    setRequestMessage('');
    setRequestOpen(true);
  };

  const submitLocalityRequest = async () => {
    setRequestMessage('');
    if (requestName.trim().length < 2 || requestDistrict.trim().length < 2 || requestState.trim().length < 2 || !requestEmail.trim()) {
      setRequestMessage('Enter the locality, district, state and a contact email.');
      return;
    }
    setRequestBusy(true);
    try {
      const result = await post<{ message: string }>('/meta/locality-requests', {
        name: requestName.trim(),
        district: requestDistrict.trim(),
        state: requestState.trim(),
        pincode: requestPincode.trim() || undefined,
        requesterEmail: requestEmail.trim(),
      });
      setRequestMessage(result.message);
      setRequestOpen(false);
      setGpsMessage(result.message);
      setGpsTone('info');
    } catch (err: any) {
      setRequestMessage(err?.message || 'Could not submit the locality request.');
    } finally {
      setRequestBusy(false);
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
      {gpsMessage && <Alert tone={gpsTone || 'info'}>{gpsMessage}</Alert>}
      {loading ? (
        <p className="text-xs text-slate-500">Loading localities…</p>
      ) : loadError ? (
        <Alert tone="error">{loadError}</Alert>
      ) : localities.length === 0 ? (
        <Alert tone="warning">No active localities are available. Contact your administrator to set up the locality list before registering.</Alert>
      ) : filteredLocalities.length === 0 ? (
        <p className="text-xs text-slate-500">No localities match your search. Try a different term.</p>
      ) : null}
      <select
        id={id}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          if (e.target.value) {
            setGpsMessage('');
            setGpsTone('');
          }
        }}
        className="jt-input"
        disabled={loading || localities.length === 0}
      >
        <option value="">Select your locality</option>
        {filteredLocalities.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name}{l.kind === 'subdistrict' ? ' (Tehsil / sub-district)' : ''}
            {l.district ? ` — ${l.district}` : ''}
            {l.state ? `, ${l.state}` : ''}
          </option>
        ))}
      </select>
      {localityQuery.trim().length >= 2 && !loading && filteredLocalities.length === 0 && (
        <p className="text-xs text-slate-500">No matching locality in the approved list.</p>
      )}
      <div>
        <Button type="button" variant="ghost" size="sm" onClick={openLocalityRequest}>
          Can't find your locality? Request it
        </Button>
      </div>
      {requestOpen && (
        <div className="space-y-3 rounded-xl border border-brand-200 bg-brand-50/40 p-3">
          <p className="text-sm font-semibold text-navy-900">Request a missing locality</p>
          <p className="text-xs leading-relaxed text-slate-600">This does not add it instantly. A JanTrack administrator will check the details before making it available to everyone.</p>
          {requestMessage && <Alert tone="warning">{requestMessage}</Alert>}
          <Field label="Locality / ward name" htmlFor={`${id}-request-name`}>
            <Input id={`${id}-request-name`} value={requestName} onChange={(e) => setRequestName(e.target.value)} maxLength={120} />
          </Field>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Field label="District" htmlFor={`${id}-request-district`}>
              <Input id={`${id}-request-district`} value={requestDistrict} onChange={(e) => setRequestDistrict(e.target.value)} maxLength={120} />
            </Field>
            <Field label="State" htmlFor={`${id}-request-state`}>
              <Input id={`${id}-request-state`} value={requestState} onChange={(e) => setRequestState(e.target.value)} maxLength={120} />
            </Field>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Field label="PIN code (optional)" htmlFor={`${id}-request-pin`}>
              <Input id={`${id}-request-pin`} value={requestPincode} onChange={(e) => setRequestPincode(e.target.value)} maxLength={12} />
            </Field>
            <Field label="Contact email" htmlFor={`${id}-request-email`}>
              <Input id={`${id}-request-email`} type="email" value={requestEmail} onChange={(e) => setRequestEmail(e.target.value)} maxLength={120} />
            </Field>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={submitLocalityRequest} loading={requestBusy}>Submit request</Button>
            <Button type="button" size="sm" variant="secondary" onClick={() => setRequestOpen(false)} disabled={requestBusy}>Cancel</Button>
          </div>
        </div>
      )}
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
      {error && <p className="text-xs font-medium text-rose-600">{error}</p>}
    </div>
  );
}