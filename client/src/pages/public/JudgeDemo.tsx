import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  Check,
  ClipboardCopy,
  Copy,
  KeyRound,
  Loader2,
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
  const [data, setData] = useState<JudgeDemoResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [copied, setCopied] = useState<string>('');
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
  const selectedAccount = accounts.find((a) => a.key === selected) || null;

  const copyText = async (text: string, tag: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(tag);
      window.setTimeout(() => setCopied((v) => (v === tag ? '' : v)), 1800);
    } catch {
      setCopied('');
    }
  };

  const autofillAndContinue = (account: JudgeAccount) => {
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
      // Same-origin handoff uses in-memory router state, not URL parameters.
      navigate('/login', { state: { demo: { email: account.email, password: account.password, role: account.role } } });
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
      setHandoffMessage('Demo login opened in a new tab with the credentials filled in. Click Log in there to continue.');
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
            Explore how citizens report problems, officers take action and the public verifies resolution. Pick a role to
            see its demo login. All demo accounts run in an isolated demo database and never touch real JanTrack data.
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
                const isSelected = selected === account.key;
                return (
                  <Card
                    key={account.key}
                    className={`flex h-full flex-col transition ${
                      isSelected ? 'border-brand-400 ring-2 ring-brand-200' : 'hover:border-brand-300'
                    }`}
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
                        {isSelected && (
                          <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-semibold text-brand-800 ring-1 ring-brand-200">
                            Selected
                          </span>
                        )}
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
                      <Button className="w-full" onClick={() => { setSelected(account.key); setHandoffMessage(''); }}>
                        <KeyRound className="h-4 w-4" /> Access demo
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>

            {selectedAccount && (
              <Card className="mt-6 overflow-hidden border-brand-200">
                <div className="border-b border-brand-100 bg-brand-50/60 px-5 py-4">
                  <h2 className="text-base font-semibold text-navy-900">{selectedAccount.label} — demo credentials</h2>
                  <p className="mt-1 text-sm text-slate-600">
                    These verified demo credentials belong to the isolated demo environment. Copy them, or use Autofill
                    &amp; Continue to fill the login form. You still click Log in yourself.
                  </p>
                </div>
                <div className="space-y-4 p-5">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Email</p>
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <code className="min-w-0 truncate text-sm text-navy-900">{selectedAccount.email}</code>
                        <button
                          type="button"
                          onClick={() => copyText(selectedAccount.email, 'email')}
                          className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50"
                          aria-label="Copy demo email"
                        >
                          {copied === 'email' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                          {copied === 'email' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Password</p>
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <code className="min-w-0 truncate text-sm text-navy-900">{selectedAccount.password}</code>
                        <button
                          type="button"
                          onClick={() => copyText(selectedAccount.password, 'password')}
                          className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50"
                          aria-label="Copy demo password"
                        >
                          {copied === 'password' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                          {copied === 'password' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      onClick={() => autofillAndContinue(selectedAccount)}
                      loading={pendingKey === selectedAccount.key}
                    >
                      {pendingKey === selectedAccount.key ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <ArrowRight className="h-4 w-4" />
                      )}
                      Autofill &amp; Continue
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() =>
                        copyText(`${selectedAccount.email}\n${selectedAccount.password}`, 'both')
                      }
                    >
                      {copied === 'both' ? <Check className="h-4 w-4" /> : <ClipboardCopy className="h-4 w-4" />}
                      {copied === 'both' ? 'Copied email and password' : 'Copy email and password'}
                    </Button>
                  </div>
                  {handoffMessage && <Alert tone="info">{handoffMessage}</Alert>}
                  <p className="text-xs leading-relaxed text-slate-500">
                    Demo sessions use the isolated demo database. Production users, real complaints and Google login are
                    not affected.
                  </p>
                </div>
              </Card>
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
