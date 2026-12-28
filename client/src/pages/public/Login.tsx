import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, KeyRound, LogIn } from 'lucide-react';
import { useAuth, homeForRole } from '../../lib/auth';
import { ApiError, get, post } from '../../lib/api';
import { Alert, Button, Card, Field, Input } from '../../components/ui';

const DEMO_ACCOUNTS = [
  { role: 'Citizen', label: 'Citizen Demo', email: 'citizen@jantrack.demo', password: 'Citizen@1234', desc: 'Ravi Kumar · report, track, verify' },
  { role: 'Officer', label: 'Officer Demo', email: 'roads.officer@jantrack.demo', password: 'Officer@1234', desc: 'Road Maintenance · update, add evidence' },
  { role: 'Admin', label: 'Admin Demo', email: 'admin@jantrack.demo', password: 'Admin@1234', desc: 'Maya Rao · review, analytics, settings' },
];

const GOOGLE_CLIENT_ID = (import.meta as any).env?.VITE_GOOGLE_CLIENT_ID || '';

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
  const [selectedDemo, setSelectedDemo] = useState<string | null>(null);
  const [googleReady, setGoogleReady] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const googleButtonRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    get<{ demoAccountsEnabled?: boolean }>('/meta/status-options')
      .then((data) => setDemoEnabled(Boolean(data.demoAccountsEnabled)))
      .catch(() => setDemoEnabled(false));
  }, []);

  // Load Google Identity Services script.
  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;
    if (document.getElementById('google-gis-script')) {
      setGoogleReady(true);
      return;
    }
    const script = document.createElement('script');
    script.id = 'google-gis-script';
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => setGoogleReady(true);
    document.head.appendChild(script);
  }, []);

  // Render Google Sign-In button once GIS is ready, fitting the card width on mobile.
  useEffect(() => {
    if (!googleReady || !GOOGLE_CLIENT_ID || !googleButtonRef.current) return;
    const g = (window as any).google;
    if (!g?.accounts?.id) return;
    const renderGoogleButton = () => {
      const container = googleButtonRef.current;
      if (!container) return;
      const available = Math.floor(container.parentElement?.clientWidth || window.innerWidth - 80);
      const width = Math.max(200, Math.min(320, available));
      container.innerHTML = '';
      g.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: async (response: { credential: string }) => {
          setError('');
          setGoogleBusy(true);
          try {
            const data = await post<{ user: any }>('/auth/google', { idToken: response.credential });
            const loggedIn = data.user;
            const target = location.state?.from && location.state.from.startsWith('/app') ? location.state.from : homeForRole(loggedIn.role);
            navigate(target, { replace: true });
          } catch (err: any) {
            setError(err instanceof ApiError ? err.message : 'Google sign-in failed. Please try again.');
          } finally {
            setGoogleBusy(false);
          }
        },
      });
      g.accounts.id.renderButton(container, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        text: 'continue_with',
        shape: 'rectangular',
        width,
      });
    };
    renderGoogleButton();
    window.addEventListener('resize', renderGoogleButton);
    return () => window.removeEventListener('resize', renderGoogleButton);
  }, [googleReady, location.state, navigate]);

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

  const fillDemo = (account: typeof DEMO_ACCOUNTS[number]) => {
    setEmail(account.email);
    setPassword(account.password);
    setSelectedDemo(account.role);
    setError('');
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

            {/* Google Sign-In */}
            <div className="relative my-4">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-slate-200" />
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="bg-white px-3 text-slate-500">OR</span>
              </div>
            </div>

            {GOOGLE_CLIENT_ID ? (
              <div className="flex justify-center">
                {googleBusy ? (
                  <div className="text-sm text-slate-500">Signing in with Google…</div>
                ) : (
                  <div ref={googleButtonRef} />
                )}
              </div>
            ) : (
              <p className="text-center text-xs text-slate-400">
                Google sign-in is not configured.
              </p>
            )}

            <p className="text-center text-sm text-slate-600">
              New to JanTrack?{' '}
              <Link to="/register" className="jt-link">
                Create a citizen account
              </Link>
            </p>
          </form>
        </Card>
      </div>

      {/* Demo accounts section */}
      <div>
        {demoEnabled ? (
          <Card className="border-brand-200 bg-brand-50/40">
            <div className="p-5">
              <div className="flex items-center gap-2">
                <span className="rounded-lg bg-white p-2 text-brand-700 shadow-sm">
                  <KeyRound className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-base font-semibold text-navy-900">Explore Demo Accounts</h2>
                  <p className="text-sm text-slate-600">For the hackathon demonstration. Click a role to fill the form. Demo accounts use a separate demo database and do not touch real JanTrack accounts.</p>
                </div>
              </div>
              <div className="mt-4 space-y-2.5">
                {DEMO_ACCOUNTS.map((a) => (
                  <button
                    key={a.email}
                    type="button"
                    onClick={() => fillDemo(a)}
                    className={`w-full rounded-lg border px-4 py-3 text-left transition ${
                      selectedDemo === a.role
                        ? 'border-brand-400 bg-brand-50 ring-1 ring-brand-200'
                        : 'border-slate-200 bg-white hover:border-brand-300 hover:bg-brand-50/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-navy-900">{a.label}</span>
                      {selectedDemo === a.role && (
                        <span className="text-xs font-medium text-brand-700">Selected</span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600">{a.desc}</p>
                    <p className="mt-1 font-mono text-xs text-slate-500">
                      {a.email} / {'•'.repeat(a.password.length)}
                    </p>
                  </button>
                ))}
              </div>
              {selectedDemo && (
                <p className="mt-3 text-xs text-slate-600">
                  Selected: <strong>{selectedDemo} Demo</strong>. Click "Log in" above to continue.
                </p>
              )}
              <p className="mt-4 text-xs leading-relaxed text-slate-500">
                Other demo accounts (sanitation, electrical, water, sewerage and municipal engineering officers, plus five
                more citizens) are listed in the project README. All demo records are labelled as demonstration data.
              </p>
            </div>
          </Card>
        ) : (
          <Card className="border-slate-200 bg-slate-50/40">
            <div className="p-5 text-center">
              <p className="text-sm font-medium text-slate-600">Demo currently unavailable</p>
              <p className="mt-1 text-xs text-slate-500">
                Demo accounts are not configured in this environment. Use your JanTrack account to log in.
              </p>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
