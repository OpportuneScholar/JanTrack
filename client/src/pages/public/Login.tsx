import { FormEvent, useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, KeyRound, LogIn } from 'lucide-react';
import { useAuth, homeForRole } from '../../lib/auth';
import { ApiError, get } from '../../lib/api';
import { Alert, Button, Card, Field, Input } from '../../components/ui';

const DEMO_ACCOUNTS = [
  { label: 'Citizen', email: 'citizen@jantrack.demo', password: 'Citizen@1234', desc: 'Ravi Kumar · report, track, verify' },
  { label: 'Officer', email: 'roads.officer@jantrack.demo', password: 'Officer@1234', desc: 'Road Maintenance · update, add evidence' },
  { label: 'Administrator', email: 'admin@jantrack.demo', password: 'Admin@1234', desc: 'Maya Rao · review, analytics, settings' },
];

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation() as { state?: { from?: string } };
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [demoEnabled, setDemoEnabled] = useState(false);
  const [demoBusy, setDemoBusy] = useState<string | null>(null);

  useEffect(() => {
    get<{ demoAccountsEnabled?: boolean }>('/meta/status-options')
      .then((data) => setDemoEnabled(Boolean(data.demoAccountsEnabled)))
      .catch(() => setDemoEnabled(false));
  }, []);

  if (user) return <Navigate to={homeForRole(user.role)} replace />;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setBusy(true);
    try {
      const loggedIn = await login(email.trim(), password);
      const target = location.state?.from && location.state.from.startsWith('/app') ? location.state.from : homeForRole(loggedIn.role);
      navigate(target, { replace: true });
    } catch (err: any) {
      setError(err instanceof ApiError ? err.message : 'Login failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-2 lg:px-8 lg:py-16">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">Welcome back</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy-900">Log in to JanTrack</h1>
        <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-600">
          Use your JanTrack account to report a problem, update complaint progress, or review accountability records.
        </p>

        <Card className="mt-8">
          <form onSubmit={onSubmit} className="space-y-4 p-5" noValidate>
            {error && <Alert tone="error">{error}</Alert>}
            <Field label="Email address" htmlFor="login-email" required>
              <Input
                id="login-email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
            <Field label="Password" htmlFor="login-password" required>
              <div className="relative">
                <Input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pr-10"
                />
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
            <Button type="submit" className="w-full" loading={busy} size="lg">
              <LogIn className="h-4 w-4" /> Log in
            </Button>
            <p className="text-center text-sm text-slate-600">
              New to JanTrack?{' '}
              <Link to="/register" className="jt-link">
                Create a citizen account
              </Link>
            </p>
          </form>
        </Card>
      </div>

      {demoEnabled && (
      <div>
        <Card className="border-brand-200 bg-brand-50/40">
          <div className="p-5">
            <div className="flex items-center gap-2">
              <span className="rounded-lg bg-white p-2 text-brand-700 shadow-sm">
                <KeyRound className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-base font-semibold text-navy-900">Demo accounts</h2>
                <p className="text-sm text-slate-600">For the hackathon demonstration. Click one to fill the form.</p>
              </div>
            </div>
            <div className="mt-4 space-y-2.5">
              {DEMO_ACCOUNTS.map((a) => (
                <button
                  key={a.email}
                  type="button"
                  disabled={demoBusy !== null}
                  onClick={async () => {
                    setError('');
                    setDemoBusy(a.email);
                    try {
                      const loggedIn = await login(a.email, a.password);
                      const target = homeForRole(loggedIn.role);
                      navigate(target, { replace: true });
                    } catch (err: any) {
                      setError(err instanceof ApiError ? err.message : 'Demo login failed. Please try again.');
                      setEmail(a.email);
                      setPassword(a.password);
                    } finally {
                      setDemoBusy(null);
                    }
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-white px-4 py-3 text-left transition hover:border-brand-300 hover:bg-brand-50/50 disabled:opacity-60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-navy-900">{a.label}</span>
                    <span className="text-xs font-medium text-brand-700">{demoBusy === a.email ? 'Signing in…' : 'One-click login'}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">{a.desc}</p>
                  <p className="mt-1 font-mono text-xs text-slate-500">
                    {a.email} / {'•'.repeat(a.password.length)}
                  </p>
                </button>
              ))}
            </div>
            <p className="mt-4 text-xs leading-relaxed text-slate-500">
              Other demo accounts (sanitation, electrical, water, sewerage and municipal engineering officers, plus five
              more citizens) are listed in the project README. All demo records are labelled as demonstration data.
            </p>
          </div>
        </Card>
      </div>
      )}
    </div>
  );
}
