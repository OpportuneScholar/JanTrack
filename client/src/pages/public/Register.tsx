import { FormEvent, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Search, UserPlus } from 'lucide-react';
import { useAuth } from '../../lib/auth';
import { ApiError, get } from '../../lib/api';
import { Alert, Button, Card, Field, Input } from '../../components/ui';

export default function Register() {
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', phone: '', localityId: '', district: '', pincode: '', password: '', confirm: '' });
  const [localities, setLocalities] = useState<any[]>([]);
  const [localityQuery, setLocalityQuery] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    get('/meta/localities')
      .then((d) => setLocalities(d.localities || []))
      .catch(() => setLocalities([]));
  }, []);

  const filteredLocalities = localities.filter((l) =>
    !localityQuery.trim() || `${l.name} ${l.district} ${l.state}`.toLowerCase().includes(localityQuery.trim().toLowerCase())
  );

  if (user) return <Navigate to="/app" replace />;

  const update = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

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
          <Field label="Locality / ward" htmlFor="reg-locality" error={fieldErrors.localityId} hint="Choose the locality where you live. This decides which complaints you can see and verify." required>
            <div className="space-y-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input id="reg-locality-search" placeholder="Search locality" value={localityQuery} onChange={(e) => setLocalityQuery(e.target.value)} className="pl-9" />
              </div>
              <select
                id="reg-locality"
                value={form.localityId}
                onChange={(e) => setForm((f) => ({ ...f, localityId: e.target.value }))}
                className="jt-input"
              >
                <option value="">Select your locality</option>
                {filteredLocalities.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}{l.district ? ` — ${l.district}` : ''}{l.state ? `, ${l.state}` : ''}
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
            <Input id="reg-password" type="password" autoComplete="new-password" value={form.password} onChange={update('password')} />
          </Field>
          <Field label="Confirm password" htmlFor="reg-confirm" error={fieldErrors.confirm} required>
            <Input id="reg-confirm" type="password" autoComplete="new-password" value={form.confirm} onChange={update('confirm')} />
          </Field>
          <Button type="submit" size="lg" className="w-full" loading={busy}>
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
