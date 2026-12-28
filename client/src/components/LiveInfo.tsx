import { useEffect, useState } from 'react';
import { CalendarDays, Clock, MapPin, RefreshCw } from 'lucide-react';
import { useLocationContext } from '../lib/location';
import { get } from '../lib/api';
import { Button, Field, Input, Modal, Select } from './ui';

interface LocalityOption {
  id: string;
  name: string;
  district?: string;
  state?: string;
}

function useLiveTime() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

function cleanPlaceValue(value?: string): string {
  return (value || '').replace(/\s*\(demo\)\s*/i, '').trim();
}

/** Short city/area name for compact mobile header. Never hardcoded. */
function shortPlace(place: { area?: string; district?: string; state?: string } | null, status: string): string {
  if (place) {
    const area = cleanPlaceValue(place.area);
    const district = cleanPlaceValue(place.district);
    const state = cleanPlaceValue(place.state);
    // Pick the shortest meaningful place name (area, then district, then state).
    const candidates = [area, district, state].filter(Boolean);
    if (candidates.length) {
      return candidates.sort((a, b) => a.length - b.length)[0];
    }
  }
  if (status === 'detecting') return 'Locating…';
  if (status === 'denied' || status === 'unavailable' || status === 'error') return 'Unavailable';
  if (status === 'idle') return 'Set location';
  return 'Unavailable';
}

/** Full area/city + state label for desktop header. */
function formatLocation(place: { area?: string; district?: string; state?: string } | null, status: string): string {
  if (place) {
    const city = cleanPlaceValue(place.area) || cleanPlaceValue(place.district);
    const state = cleanPlaceValue(place.state);
    const parts: string[] = [];
    for (const value of [city, state]) {
      if (value && !parts.some((p) => p.toLowerCase() === value.toLowerCase())) parts.push(value);
    }
    if (parts.length) return parts.join(', ');
  }
  if (status === 'detecting') return 'Detecting location…';
  if (status === 'denied' || status === 'unavailable' || status === 'error') return 'Location unavailable';
  if (status === 'idle') return 'Location not set';
  return 'Location unavailable';
}

/**
 * Shared location + live clock + date widget used in every header (public
 * website and citizen/officer/admin workspaces). It reads the single shared
 * LocationProvider and never changes a citizen's verified locality.
 */
export default function LiveInfo({
  className,
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  const { status, place, requestLocation, setManualPlace } = useLocationContext();
  const now = useLiveTime();
  const [open, setOpen] = useState(false);
  const [localities, setLocalities] = useState<LocalityOption[]>([]);
  const [localityId, setLocalityId] = useState('');
  const [manual, setManual] = useState({ area: '', district: '', state: '' });
  const [error, setError] = useState('');

  const localTime = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
  const dateShort = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
  const dateFull = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  const isIst = timeZone === 'Asia/Kolkata' || timeZone === 'Asia/Calcutta';
  const istTime = now.toLocaleTimeString('en-US', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });

  const locationLabel = formatLocation(place, status);
  const shortLocationLabel = shortPlace(place, status);
  const needsManual = !place && (status === 'denied' || status === 'unavailable' || status === 'error');

  const openManual = () => {
    setError('');
    setLocalityId('');
    setManual({ area: '', district: '', state: '' });
    setOpen(true);
    get<{ localities: LocalityOption[] }>('/meta/localities')
      .then((data) => setLocalities(data.localities || []))
      .catch(() => setLocalities([]));
  };

  const handleLocationClick = () => {
    if (needsManual) openManual();
    else requestLocation(true);
  };

  const saveManual = () => {
    setError('');
    if (localityId) {
      const loc = localities.find((l) => l.id === localityId);
      if (loc) {
        setManualPlace({ area: loc.name, district: loc.district || '', state: loc.state || '' });
        setOpen(false);
        return;
      }
    }
    const area = manual.area.trim();
    const state = manual.state.trim();
    if (!area || !state) {
      setError('Enter an area or city and a state.');
      return;
    }
    setManualPlace({ area, district: manual.district.trim(), state });
    setOpen(false);
  };

  const locationTitle = needsManual
    ? 'Location unavailable. Tap to set location manually.'
    : `${locationLabel}${place?.address ? ` — ${place.address}` : ''}. Tap to refresh location.`;

  const modal = (
    <Modal
      open={open}
      title="Set your location"
      onClose={() => setOpen(false)}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={saveManual}>Save location</Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-slate-600">
          Location access is not available. Choose a known locality or type your area and state. This only changes the
          location shown in the header. It does not change your verified JanTrack locality.
        </p>
        {error && <p className="text-sm font-medium text-rose-600">{error}</p>}
        {localities.length > 0 && (
          <Field label="Choose a locality" htmlFor="navbar-locality">
            <Select
              id="navbar-locality"
              value={localityId}
              onChange={(e) => setLocalityId(e.target.value)}
            >
              <option value="">Select a locality</option>
              {localities.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                  {l.district ? ` — ${l.district}` : ''}
                  {l.state ? `, ${l.state}` : ''}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <div className="relative">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-slate-200" />
          </div>
          <div className="relative flex justify-center text-xs">
            <span className="bg-white px-2 text-slate-500">{localities.length > 0 ? 'OR ENTER MANUALLY' : 'ENTER MANUALLY'}</span>
          </div>
        </div>
        <Field label="Area or city" htmlFor="navbar-manual-area" required>
          <Input
            id="navbar-manual-area"
            placeholder="For example: Indiranagar"
            value={manual.area}
            onChange={(e) => setManual((m) => ({ ...m, area: e.target.value }))}
          />
        </Field>
        <Field label="District (optional)" htmlFor="navbar-manual-district">
          <Input
            id="navbar-manual-district"
            placeholder="For example: Bengaluru Urban"
            value={manual.district}
            onChange={(e) => setManual((m) => ({ ...m, district: e.target.value }))}
          />
        </Field>
        <Field label="State" htmlFor="navbar-manual-state" required>
          <Input
            id="navbar-manual-state"
            placeholder="For example: Karnataka"
            value={manual.state}
            onChange={(e) => setManual((m) => ({ ...m, state: e.target.value }))}
          />
        </Field>
      </div>
    </Modal>
  );

  if (compact) {
    return (
      <>
        <div className="flex min-w-0 items-center gap-1 text-[10px] font-medium leading-none text-slate-600 min-[375px]:gap-1.5 sm:gap-2 sm:text-xs">
          <button
            type="button"
            onClick={handleLocationClick}
            className="inline-flex min-w-0 items-center gap-0.5 rounded px-0.5 py-1 hover:bg-slate-100 hover:text-navy-900 min-[375px]:gap-1"
            title={locationTitle}
            aria-label={needsManual ? 'Location unavailable. Set location manually' : `Location: ${locationLabel}. Refresh location`}
          >
            <MapPin className="h-3 w-3 shrink-0 text-brand-700" aria-hidden="true" />
            <span className="max-w-[44px] truncate min-[360px]:max-w-[56px] min-[390px]:max-w-[70px] sm:max-w-[140px]">
              {shortLocationLabel}
            </span>
            <RefreshCw className="h-2.5 w-2.5 shrink-0 text-slate-400" aria-hidden="true" />
          </button>
          <span
            className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap min-[375px]:gap-1"
            title={`Local time (${timeZone || 'browser timezone'})`}
          >
            <Clock className="h-3 w-3 shrink-0 text-brand-700" aria-hidden="true" />
            <span>{localTime}</span>
          </span>
          <span
            className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap min-[375px]:gap-1"
            title={isIst ? `Date (IST)` : 'Date (browser timezone)'}
          >
            <CalendarDays className="h-3 w-3 shrink-0 text-brand-700" aria-hidden="true" />
            <span>{dateShort}</span>
            {isIst && <span className="text-[9px] font-semibold text-brand-700 sm:text-[10px]">IST</span>}
          </span>
        </div>
        {modal}
      </>
    );
  }

  return (
    <>
      <div className={className ?? 'hidden items-center gap-2 md:flex'}>
        <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-brand-700" aria-hidden="true" />
          <button
            type="button"
            onClick={handleLocationClick}
            className="max-w-[160px] truncate text-left hover:text-navy-900"
            title={locationTitle}
            aria-label={needsManual ? 'Location unavailable. Set location manually' : `Location: ${locationLabel}. Refresh location`}
          >
            {locationLabel}
          </button>
          <button
            type="button"
            onClick={handleLocationClick}
            className="rounded-md p-0.5 text-slate-500 hover:text-navy-900"
            aria-label={needsManual ? 'Set location manually' : 'Refresh location'}
            title={needsManual ? 'Set location manually' : 'Refresh location'}
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
        <div
          className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700"
          title={`Local time and date (${timeZone || 'browser timezone'})`}
        >
          <Clock className="h-3.5 w-3.5 shrink-0 text-brand-700" aria-hidden="true" />
          <span className="whitespace-nowrap">{localTime}</span>
          <span className="text-slate-400">·</span>
          <CalendarDays className="h-3.5 w-3.5 shrink-0 text-brand-700" aria-hidden="true" />
          <span className="whitespace-nowrap">{dateFull}</span>
          {isIst ? (
            <span className="whitespace-nowrap text-[11px] font-semibold text-brand-700">· IST</span>
          ) : (
            <span className="hidden whitespace-nowrap text-slate-500 xl:inline">· IST {istTime}</span>
          )}
        </div>
      </div>
      {modal}
    </>
  );
}
