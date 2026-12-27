import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Crosshair, Eye, EyeOff, Loader2, Search, UserPlus } from 'lucide-react';
import { useAuth } from '../../lib/auth';
import { useLocationContext } from '../../lib/location';
import { ApiError, get } from '../../lib/api';
import { Alert, Button, Card, Field, Input } from '../../components/ui';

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
}

function normalize(value: string | undefined | null): string {
  return (value || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Returns a reliable active-locality match for a reverse-geocoded place, or null. */
function findMatchingLocality(place: Place, localities: Locality[]): Locality | null {
  const placeArea = normalize(place.area);
  const placeDistrict = normalize(place.district);
  const placePin = (place.pincode || '').trim();

  // 1. Exact name match.
  if (placeArea) {
    const exact = localities.find((l) => normalize(l.name) === placeArea);
    if (exact) return exact;
  }

  // 2. Single locality whose pincode matches the detected pincode.
  if (placePin) {
    const pinMatches = localities.filter((l) => (l.pincodes || []).includes(placePin));
    if (pinMatches.length === 1) return pinMatches[0];
    if (pinMatches.length > 1 && placeDistrict) {
      const districtMatch = pinMatches.find((l) => normalize(l.district) === placeDistrict);
      if (districtMatch) return districtMatch;
    }
  }

  // 3. District + area name match.
  if (placeArea && placeDistrict) {
    const combined = localities.find(
      (l) => normalize(l.district) === placeDistrict && normalize(l.name) === placeArea
    );
    if (combined) return combined;
  }

  return null;
}

export default function Register() {
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    localityId: '',
    district: '',
    pincode: '',
    password: '',
    confirm: '',
  });
  const [localities, setLocalities] = useState<Locality[]>([]);
  const [localityQuery, setLocalityQuery] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [localityLoading, setLocalityLoading] = useState(true);
  const autoAppliedRef = useRef(false);
  const [localityError, setLocalityError] = useState('');
  const [locating, setLocating] = useState(false);
  const [gpsMessage, setGpsMessage] = useState('');
  const [gpsTone, setGpsTone] = useState<'success' | 'error' | ''>('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const locationCtx = useLocationContext();
  const detectedPlace = locationCtx.place;

  useEffect(() => {
    // Only auto-apply a GPS-detected place, never a manually typed navbar place.
    if (!localities.length || !detectedPlace || detectedPlace.manual || autoAppliedRef.current) return;
    autoAppliedRef.current = true;
    applyPlace(detectedPlace);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [localities, detectedPlace]);

  useEffect(() => {
    let cancelled = false;
    setLocalityLoading(true);
    setLocalityError('');
    get('/meta/localities')
      .then((d) => {
        if (cancelled) return;
        setLocalities(d.localities || []);
      })
      .catch((err: any) => {
        if (cancelled) return;
        setLocalities([]);
        setLocalityError(
          err instanceof ApiError
            ? err.message
            : 'Could not load the locality list. Check your connection and try again.'
        );
      })
      .finally(() => {
        if (!cancelled) setLocalityLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredLocalities = localities.filter((l) => {
    const q = localityQuery.trim().toLowerCase();
    if (!q) return true;
    return `${l.name} ${l.district || ''} ${l.state || ''}`.toLowerCase().includes(q);
  });

  if (user) return <Navigate to="/app" replace />;

  const update = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const applyPlace = (place: Place) => {
    const match = findMatchingLocality(place, localities);
    if (match) {
      setForm((f) => ({
        ...f,
        localityId: match.id,
        district: place.district || match.district || f.district,
        pincode: place.pincode || (match.pincodes && match.pincodes[0]) || f.pincode,
      }));
      setGpsMessage(
        `Location detected. We matched your area to "${match.name}". Review the selection and submit. Location is not proof of residence.`
      );
      setGpsTone('success');
    } else {
      setGpsMessage(
        'Location detected, but no matching locality was found. Please search and select your locality manually. Location is not proof of residence.'
      );
      setGpsTone('error');
      if (place.district) {
        setForm((f) => ({ ...f, district: f.district || place.district }));
      }
      if (place.pincode) {
        setForm((f) => ({ ...f, pincode: f.pincode || place.pincode }));
      }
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
          const data = await get<{ place: Place }>(
            `/location/reverse?lat=${latitude}&lng=${longitude}`
          );
          const place = data.place;
          applyPlace(place);
        } catch (err: any) {
          setGpsMessage(
            err instanceof ApiError
              ? err.message
              : 'Address lookup failed. Please search and select your locality manually.'
          );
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

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const errs: Record<string, string> = {};
    if (form.name.trim().length < 2) errs.name = 'Enter your full name.';
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) errs.email = 'Enter a valid email address.';
    if (!form.localityId) errs.localityId = 'Select your locality from the list.';
    if (form.password.length < 8) errs.password = 'Password must be at least 8 characters.';
    if (form.password !== form.confirm) errs.confirm = 'Passwords do not match.';
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setBusy(true);
    try {
      await register({
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        password: form.password,
        phone: form.phone.trim() || undefined,
        localityId: form.localityId,
        district: form.district.trim() || undefined,
        pincode: form.pincode.trim() || undefined,
      });
      navigate('/app/citizen', { replace: true });
    } catch (err: any) {
      if (err instanceof ApiError && err.fields) setFieldErrors(err.fields);
      setError(err instanceof ApiError ? err.message : 'Registration failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-2 lg:px-8 lg:py-16">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">Citizen registration</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy-900">Create your JanTrack account</h1>
        <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-600">
          Report public problems with a photo and location, follow every update, and see all complaints in your area.
          Your area also decides which complaints you can see and verify.
        </p>
        <ul className="mt-6 space-y-2.5 text-sm text-slate-700">
          <li>• Submit complaints with photos, GPS location and map selection.</li>
          <li>• Get AI-suggested category, priority and clear complaint text that you can edit.</li>
          <li>• Track the responsible department, officer, deadline and evidence.</li>
          <li>• See every complaint in your area and follow its progress.</li>
          <li>• The citizen who filed a complaint verifies the repair. One verification closes it.</li>
        </ul>
        <p className="mt-6 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-600">
          Self-registration creates a <strong>citizen</strong> account only. Officer and administrator accounts are
          created by a platform administrator. Do not submit real personal or sensitive information in the demo
          environment.
        </p>
      </div>

      <Card>
        <form onSubmit={onSubmit} className="space-y-4 p-5" noValidate>
          <h2 className="text-base font-semibold text-navy-900">Your details</h2>
          {error && <Alert tone="error">{error}</Alert>}
          <Field label="Full name" htmlFor="reg-name" error={fieldErrors.name} required>
            <Input id="reg-name" autoComplete="name" placeholder="For example: Ravi Kumar" value={form.name} onChange={update('name')} />
          </Field>
          <Field label="Email address" htmlFor="reg-email" error={fieldErrors.email} required>
            <Input id="reg-email" type="email" autoComplete="email" placeholder="you@example.com" value={form.email} onChange={update('email')} />
          </Field>
          <Field label="Phone number (optional)" htmlFor="reg-phone" error={fieldErrors.phone}>
            <Input id="reg-phone" type="tel" autoComplete="tel" placeholder="Optional contact number" value={form.phone} onChange={update('phone')} />
          </Field>
          <Field
            label="Locality / ward"
            htmlFor="reg-locality"
            error={fieldErrors.localityId}
            hint="Choose the locality where you live. This decides which complaints you can see and verify. Selecting a locality is not proof of residence."
            required
          >
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="secondary" onClick={useMyLocation} loading={locating} size="sm">
                  {locating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Crosshair className="h-4 w-4" />}
                  {locating ? 'Detecting location…' : 'Use my current location'}
                </Button>
                <div className="relative min-w-[180px] flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    id="reg-locality-search"
                    placeholder="Search locality"
                    value={localityQuery}
                    onChange={(e) => setLocalityQuery(e.target.value)}
                    className="pl-9"
                  />
                </div>
              </div>
              {gpsMessage && (
                <Alert tone={gpsTone === 'success' ? 'success' : 'warning'}>{gpsMessage}</Alert>
              )}
              {localityLoading ? (
                <p className="text-xs text-slate-500">Loading localities…</p>
              ) : localityError ? (
                <Alert tone="error">{localityError}</Alert>
              ) : localities.length === 0 ? (
                <Alert tone="warning">
                  No active localities are available. Contact your administrator to set up the locality list before
                  registering.
                </Alert>
              ) : filteredLocalities.length === 0 ? (
                <p className="text-xs text-slate-500">No localities match your search. Try a different term.</p>
              ) : null}
              <select
                id="reg-locality"
                value={form.localityId}
                onChange={(e) => setForm((f) => ({ ...f, localityId: e.target.value }))}
                className="jt-input"
                disabled={localityLoading || localities.length === 0}
              >
                <option value="">Select your locality</option>
                {filteredLocalities.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                    {l.district ? ` — ${l.district}` : ''}
                    {l.state ? `, ${l.state}` : ''}
                  </option>
                ))}
              </select>
            </div>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="District / city (optional)" htmlFor="reg-district">
              <Input id="reg-district" placeholder="For example: Lucknow" value={form.district} onChange={update('district')} />
            </Field>
            <Field label="PIN code (optional)" htmlFor="reg-pincode">
              <Input id="reg-pincode" inputMode="numeric" placeholder="For example: 226010" value={form.pincode} onChange={update('pincode')} />
            </Field>
          </div>
          <Field label="Password" htmlFor="reg-password" error={fieldErrors.password} hint="At least 8 characters." required>
            <div className="relative">
              <Input id="reg-password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={form.password} onChange={update('password')} className="pr-10" />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-500 hover:text-navy-900"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </Field>
          <Field label="Confirm password" htmlFor="reg-confirm" error={fieldErrors.confirm} required>
            <div className="relative">
              <Input id="reg-confirm" type={showConfirm ? 'text' : 'password'} autoComplete="new-password" value={form.confirm} onChange={update('confirm')} className="pr-10" />
              <button
                type="button"
                onClick={() => setShowConfirm((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-500 hover:text-navy-900"
                aria-label={showConfirm ? 'Hide password' : 'Show password'}
              >
                {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </Field>
          <Button type="submit" size="lg" className="w-full" loading={busy} disabled={localities.length === 0}>
            <UserPlus className="h-4 w-4" /> Create citizen account
          </Button>
          <p className="text-center text-sm text-slate-600">
            Already have an account?{' '}
            <Link to="/login" className="jt-link">
              Log in
            </Link>
          </p>
        </form>
      </Card>
    </div>
  );
}