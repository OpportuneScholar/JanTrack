import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { homeForRole, useAuth } from '../../lib/auth';
import {
  BadgeCheck,
  Check,
  KeyRound,
  ShieldCheck,
  Sparkles,
  Users,
  Wrench,
} from 'lucide-react';
import { get } from '../../lib/api';
import { Alert, Button, Card, PageLoader } from '../../components/ui';

interface JudgeAccount {
  key: string;
  label: string;
  role: string;
  name: string;
  email: string;
  password: string;
  description: string;
  capabilities: string[];
}

interface JudgeDemoResponse {
  available: boolean;
  demoBaseUrl: string;
  accounts: JudgeAccount[];
}

const ROLE_ICON: Record<string, any> = {
  citizen: Users,
  officer: ShieldCheck,
  frontline: Wrench,
  admin: BadgeCheck,
};

export default function JudgeDemo() {
  const navigate = useNavigate();
  const { login } = useAuth();
  const [data, setData] = useState<JudgeDemoResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [handoffMessage, setHandoffMessage] = useState('');
  const [pendingKey, setPendingKey] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    get<JudgeDemoResponse>('/meta/judge-demo')
      .then((d) => {
        if (alive) setData(d);
      })
      .catch((e: any) => {
        if (alive) setError(e?.message || 'Could not load the judge demo.');
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  const accounts = data?.accounts || [];
  const enterDemo = async (account: JudgeAccount) => {
    setHandoffMessage('');
    const base = (data?.demoBaseUrl || '').trim();
    let sameOrigin = true;
    let demoOrigin = window.location.origin;
    if (base) {
      try {
        const url = new URL(base, window.location.origin);
        demoOrigin = url.origin;
        sameOrigin = demoOrigin === window.location.origin;
      } catch {
        sameOrigin = true;
      }
    }
    if (sameOrigin) {
      setPendingKey(account.key);
      try {
        const loggedIn = await login(account.email, account.password);
        navigate(homeForRole(loggedIn.role), { replace: true });
      } catch (err: any) {
        setHandoffMessage(err?.message || 'Could not open this demo account. Please try again.');
      } finally {
        setPendingKey(null);
      }
      return;
    }
    // Separate demo deployment: open its login page (no credentials in the URL),
    // wait for its ready message, then send credentials with postMessage.
    const win = window.open(`${demoOrigin}/login#judge-demo`, '_blank');
    if (!win) {
      setHandoffMessage('The browser blocked the new tab. Allow pop-ups for this site and try again.');
      return;
    }
    setPendingKey(account.key);
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== demoOrigin) return;
      if (event.data?.type !== 'jantrack-judge-ready') return;
      win.postMessage(
        { type: 'jantrack-demo-autofill', email: account.email, password: account.password, role: account.role },
        demoOrigin
      );
      window.removeEventListener('message', onMessage);
      setPendingKey(null);
      setHandoffMessage('Demo workspace opened in a new tab. Signing in automatically…');
    };
    window.addEventListener('message', onMessage);
  };

  return (
    <div className="min-h-full bg-gradient-to-b from-brand-50/70 via-white to-white">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
        <div className="max-w-3xl">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-semibold text-brand-800 ring-1 ring-brand-200">
            <Sparkles className="h-3.5 w-3.5" /> Demo for Judges
          </span>
          <h1 className="mt-4 text-3xl font-bold tracking-tight text-navy-900 sm:text-4xl">
            Experience JanTrack in Action
          </h1>
          <p className="mt-3 text-base leading-relaxed text-slate-600">
            Explore how citizens report problems, officers take action and the public verifies resolution. Choose a role
            to enter its workspace instantly. All demo accounts run in an isolated demo database and never touch real JanTrack data.
          </p>
        </div>

        {loading ? (
          <PageLoader label="Checking the demo environment…" />
        ) : error ? (
          <div className="mt-8 max-w-2xl">
            <Alert tone="error" title="Demo unavailable">
              {error}
            </Alert>
          </div>
        ) : !data?.available || accounts.length === 0 ? (
          <Card className="mt-8 max-w-2xl border-amber-200 bg-amber-50/60">
            <div className="p-6">
              <h2 className="text-lg font-semibold text-navy-900">Demo environment is currently unavailable</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-700">
                The isolated demo accounts could not be verified right now. No demo credentials are shown until the demo
                environment is ready. Please try again shortly, or use a normal JanTrack account to log in.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link to="/login">
                  <Button variant="secondary">Go to normal login</Button>
                </Link>
                <Link to="/">
                  <Button variant="ghost">Back to home</Button>
                </Link>
              </div>
            </div>
          </Card>
        ) : (
          <>
            <div className="mt-8 grid gap-5 md:grid-cols-2">
              {accounts.map((account) => {
                const Icon = ROLE_ICON[account.role] || Users;
                return (
                  <Card
                    key={account.key}
                    className="flex h-full flex-col transition hover:border-brand-300"
                  >
                    <div className="flex flex-1 flex-col p-5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <span className="inline-flex rounded-xl bg-brand-50 p-2.5 text-brand-700 ring-1 ring-brand-100">
                            <Icon className="h-5 w-5" />
                          </span>
                          <div>
                            <h2 className="text-base font-semibold text-navy-900">{account.label}</h2>
                            <p className="text-xs text-slate-500">{account.name}</p>
                          </div>
                        </div>

                      </div>
                      <p className="mt-3 text-sm leading-relaxed text-slate-600">{account.description}</p>
                      <ul className="mt-4 space-y-1.5">
                        {account.capabilities.map((cap) => (
                          <li key={cap} className="flex items-start gap-2 text-sm text-slate-700">
                            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600" />
                            <span>{cap}</span>
                          </li>
                        ))}
                      </ul>
                      <div className="mt-5 flex-1" />
                      <Button
                        className="w-full"
                        onClick={() => enterDemo(account)}
                        loading={pendingKey === account.key}
                        disabled={pendingKey !== null && pendingKey !== account.key}
                      >
                        <KeyRound className="h-4 w-4" />
                        {pendingKey === account.key ? 'Opening workspace…' : `Continue as ${account.label}`}
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>

            {handoffMessage && (
              <div className="mt-6 max-w-2xl">
                <Alert tone="info">{handoffMessage}</Alert>
              </div>
            )}
          </>
        )}

        <div className="mt-8">
          <Link to="/" className="jt-link text-sm">
            Back to JanTrack home
          </Link>
        </div>
      </div>
    </div>
  );
}
