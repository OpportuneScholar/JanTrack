import { useEffect, useState } from 'react';
import { Clock, MapPin, RefreshCw } from 'lucide-react';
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

function formatLocation(place: { area?: string; district?: string; state?: string } | null, status: string): string {
  if (place) {
    const city = (place.area || place.district || '').trim();
    const state = (place.state || '').trim();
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
 * Shared location + live clock widget used in the public website navbar and
 * in the citizen, officer and administrator dashboard navbars.
 * It reads the single shared LocationProvider, so the detected (or manually
 * selected) place is reused across pages and after login without new GPS
 * permission prompts. It never writes to the citizen's verified locality.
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

  const localTime = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const istTime = now.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
  const locationLabel = formatLocation(place, status);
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
          location shown in the navbar. It does not change your verified JanTrack locality.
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
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-brand-700" />
            <span className="truncate" title={place?.address || undefined}>
              {locationLabel}
            </span>
            <button
              type="button"
              onClick={() => (needsManual ? openManual() : requestLocation(true))}
              className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-navy-900"
              aria-label={needsManual ? 'Set location manually' : status === 'denied' ? 'Enable location' : 'Refresh location'}
              title={needsManual ? 'Set location manually' : 'Refresh location'}
            >
              {needsManual ? <MapPin className="h-3.5 w-3.5" /> : <RefreshCw className="h-3.5 w-3.5" />}
            </button>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 shrink-0 text-brand-700" />
            <span>{localTime}</span>
            <span className="text-slate-400">· IST {istTime}</span>
          </span>
        </div>
        {modal}
      </>
    );
  }

  return (
    <>
      <div className={className ?? 'hidden items-center gap-3 md:flex'}>
        <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-brand-700" />
          <span className="max-w-[160px] truncate" title={place?.address || undefined}>
            {locationLabel}
          </span>
          <button
            type="button"
            onClick={() => (needsManual ? openManual() : requestLocation(true))}
            className="rounded-md p-0.5 text-slate-500 hover:text-navy-900"
            aria-label={needsManual ? 'Set location manually' : status === 'denied' ? 'Enable location' : 'Refresh location'}
            title={needsManual ? 'Set location manually' : 'Refresh location'}
          >
            {needsManual ? <MapPin className="h-3 w-3" /> : <RefreshCw className="h-3 w-3" />}
          </button>
        </div>
        <div
          className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700"
          title="Local time and India Standard Time (IST)"
        >
          <Clock className="h-3.5 w-3.5 shrink-0 text-brand-700" />
          <span>{localTime}</span>
          <span className="hidden text-slate-400 xl:inline">·</span>
          <span className="hidden text-slate-500 xl:inline">IST {istTime}</span>
        </div>
      </div>
      {modal}
    </>
  );
}
