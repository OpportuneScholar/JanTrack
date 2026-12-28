import { FormEvent, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, UserPlus } from 'lucide-react';
import { useAuth, homeForRole } from '../../lib/auth';
import { ApiError } from '../../lib/api';
import { post } from '../../lib/api';
import GoogleAuthButton from '../../components/GoogleAuthButton';
import GoogleRegistrationForm from '../../components/GoogleRegistrationForm';
import LocalityPicker from '../../components/LocalityPicker';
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
  const { user, register, setUser } = useAuth();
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
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googlePending, setGooglePending] = useState<any>(null);

  if (user) return <Navigate to="/app" replace />;

  const update = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const handleGoogleCredential = async (credential: string) => {
    setError('');
    setGoogleBusy(true);
    try {
      const data = await post<{ user: any; requiresRegistration?: boolean; requiresProfileCompletion?: boolean; registrationToken?: string; profile?: any }>('/auth/google', { idToken: credential });
      if (data.requiresRegistration || data.requiresProfileCompletion) {
        setGooglePending(data);
        return;
      }
      setUser(data.user);
      navigate(homeForRole(data.user.role), { replace: true });
    } catch (err: any) {
      setError(err instanceof ApiError ? err.message : 'Google sign-in failed. Please try again.');
    } finally {
      setGoogleBusy(false);
    }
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
    if (!agreed) errs.consent = 'You must accept the Privacy Policy and Terms and Conditions.';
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
        acceptTerms: true,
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
        {googlePending ? (
          <GoogleRegistrationForm
            pending={googlePending}
            onCancel={() => setGooglePending(null)}
            onDone={(u) => {
              setUser(u);
              navigate(homeForRole(u.role), { replace: true });
            }}
          />
        ) : (
          <div className="space-y-4 p-5">
            <h2 className="text-base font-semibold text-navy-900">Create with Google or email</h2>
            {error && <Alert tone="error">{error}</Alert>}
            <GoogleAuthButton onCredential={handleGoogleCredential} busy={googleBusy} text="signup_with" />
            <div className="relative my-2">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-slate-200" />
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="bg-white px-3 text-slate-500">OR</span>
              </div>
            </div>
            <form onSubmit={onSubmit} className="space-y-4" noValidate>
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
                <LocalityPicker
                  id="reg-locality"
                  value={form.localityId}
                  onChange={(id) => setForm((f) => ({ ...f, localityId: id }))}
                  onPlace={(place) => {
                    setForm((f) => ({
                      ...f,
                      district: place.district || f.district,
                      pincode: place.pincode || f.pincode,
                    }));
                  }}
                />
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
              <label className="flex items-start gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                  checked={agreed}
                  onChange={(e) => setAgreed(e.target.checked)}
                />
                <span>
                  I have read and agree to the{' '}
                  <Link to="/privacy" target="_blank" rel="noreferrer" className="jt-link">
                    Privacy Policy
                  </Link>{' '}
                  and{' '}
                  <Link to="/terms" target="_blank" rel="noreferrer" className="jt-link">
                    Terms and Conditions
                  </Link>
                  .
                </span>
              </label>
              {fieldErrors.consent && <p className="text-xs font-medium text-rose-600">{fieldErrors.consent}</p>}
              <Button type="submit" size="lg" className="w-full" loading={busy}>
                <UserPlus className="h-4 w-4" /> Create citizen account
              </Button>
            </form>
            <p className="text-center text-sm text-slate-600">
              Already have an account?{' '}
              <Link to="/login" className="jt-link">
                Log in
              </Link>
            </p>
          </div>
        )}
      </Card>
    </div>
  );
}
