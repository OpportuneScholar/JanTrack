import { FormEvent, useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, LogIn } from 'lucide-react';
import { useAuth, homeForRole } from '../../lib/auth';
import { ApiError, post } from '../../lib/api';
import { Alert, Button, Card, Field, Input } from '../../components/ui';
import GoogleAuthButton from '../../components/GoogleAuthButton';
import GoogleRegistrationForm from '../../components/GoogleRegistrationForm';

const GOOGLE_CLIENT_ID = (import.meta as any).env?.VITE_GOOGLE_CLIENT_ID || '';
// Origins allowed to send judge-demo credentials to this login page (cross-domain mode).
const JUDGE_PORTAL_ORIGINS = String((import.meta as any).env?.VITE_JUDGE_PORTAL_URL || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

interface LoginLocationState {
  from?: string;
  demo?: { email?: string; password?: string; role?: string };
}

export default function Login() {
  const { user, login, setUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation() as { state?: LoginLocationState };
  const [email, setEmail] = useState(location.state?.demo?.email || '');
  const [password, setPassword] = useState(location.state?.demo?.password || '');
  const [demoNotice, setDemoNotice] = useState(Boolean(location.state?.demo));
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googlePending, setGooglePending] = useState<any>(null);

  // Cross-domain judge demo handoff: the judge portal opens this page and sends
  // the credentials through postMessage. Passwords never appear in the URL.
  useEffect(() => {
    if (window.opener) {
      try {
        window.opener.postMessage({ type: 'jantrack-judge-ready' }, '*');
      } catch {
        // Ignore: the login page still works normally.
      }
    }
    const onMessage = (event: MessageEvent) => {
      const allowed = [window.location.origin, ...JUDGE_PORTAL_ORIGINS];
      if (!allowed.includes(event.origin)) return;
      const data = event.data;
      if (!data || data.type !== 'jantrack-demo-autofill') return;
      if (typeof data.email === 'string' && typeof data.password === 'string') {
        setEmail(data.email);
        setPassword(data.password);
        setDemoNotice(true);
        setError('');
        setBusy(true);
        void login(data.email, data.password)
          .then((loggedIn) => {
            const requested = location.state?.from;
            const target = requested && requested.startsWith('/app') ? requested : homeForRole(loggedIn.role);
            navigate(target, { replace: true });
          })
          .catch((err: any) => {
            setError(err instanceof ApiError ? err.message : 'Demo login failed. Please try again.');
          })
          .finally(() => setBusy(false));
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [login, location.state?.from, navigate]);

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

  const handleGoogleCredential = async (credential: string) => {
    setError('');
    setGoogleBusy(true);
    try {
      const data = await post<{ user: any; requiresRegistration?: boolean; requiresProfileCompletion?: boolean; registrationToken?: string; profile?: any }>('/auth/google', { idToken: credential });
      if (data.requiresRegistration || data.requiresProfileCompletion) {
        setGooglePending(data);
        return;
      }
      const loggedIn = data.user;
      const target = location.state?.from && location.state.from.startsWith('/app') ? location.state.from : homeForRole(loggedIn.role);
      navigate(target, { replace: true });
    } catch (err: any) {
      setError(err instanceof ApiError ? err.message : 'Google sign-in failed. Please try again.');
    } finally {
      setGoogleBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:px-6 lg:py-16">
      <div className="text-center">
        <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">Welcome back</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy-900">Log in to JanTrack</h1>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-600">
          Use your JanTrack account to report a problem, update complaint progress, or review accountability records.
        </p>
      </div>

      <Card className="mt-8">
        {googlePending ? (
          <GoogleRegistrationForm
            pending={googlePending}
            onCancel={() => setGooglePending(null)}
            onDone={(u) => {
              setUser(u);
              const target = location.state?.from && location.state.from.startsWith('/app') ? location.state.from : homeForRole(u.role);
              navigate(target, { replace: true });
            }}
          />
        ) : (
          <form onSubmit={onSubmit} className="space-y-4 p-5" noValidate>
            {demoNotice && (
              <Alert tone="info">
                Signing in to the selected demo workspace. Demo accounts use an isolated demo database.
              </Alert>
            )}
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

            <div className="relative my-4">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-slate-200" />
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="bg-white px-3 text-slate-500">OR</span>
              </div>
            </div>

            <GoogleAuthButton onCredential={handleGoogleCredential} busy={googleBusy} text="continue_with" />

            <p className="text-center text-sm text-slate-600">
              New to JanTrack?{' '}
              <Link to="/register" className="jt-link">
                Create a citizen account
              </Link>
            </p>
          </form>
        )}
      </Card>

      <p className="mt-6 text-center text-xs leading-relaxed text-slate-500">
        By continuing, you agree to our{' '}
        <Link to="/privacy" className="jt-link">
          Privacy Policy
        </Link>{' '}
        and{' '}
        <Link to="/terms" className="jt-link">
          Terms and Conditions
        </Link>
        .
      </p>
    </div>
  );
}
