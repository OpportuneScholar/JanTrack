import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  ClipboardList,
  Clock,
  PlusCircle,
  ShieldCheck,
} from 'lucide-react';
import { get } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { deadlineInfo, formatDate, greeting, timeAgo, STATUS_LABELS } from '../../lib/format';
import type { Complaint } from '../../lib/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  PageLoader,
  PriorityBadge,
  StatCard,
  StatusBadge,
} from '../../components/ui';

const ACTIVE = ['submitted', 'under_review', 'assigned', 'in_progress', 'marked_resolved', 'reopened', 'escalated'];

export default function CitizenDashboard() {
  const { user } = useAuth();
  const [mine, setMine] = useState<{ items: Complaint[]; total: number } | null>(null);
  const [queue, setQueue] = useState<Complaint[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    setError('');
    Promise.all([get('/complaints/mine?limit=50'), get('/complaints/verification-queue')])
      .then(([m, q]) => {
        setMine(m);
        setQueue(q.items || []);
      })
      .catch((e: any) => setError(e.message || 'Could not load your dashboard.'))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  if (loading) return <PageLoader label="Loading your dashboard…" />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  const items = mine?.items || [];
  const total = mine?.total || 0;
  const open = items.filter((c) => ACTIVE.includes(c.status)).length;
  const verified = items.filter((c) => c.status === 'citizen_verified').length;
  const pendingMyAction = items.filter((c) => c.status === 'reopened').length;
  const toVerify = queue.length;

  return (
    <div>
      <div className="mb-6">
        <div>
          <p className="text-sm text-slate-500">{greeting()},</p>
          <h1 className="text-2xl font-bold tracking-tight text-navy-900 sm:text-[28px]">{user?.name}</h1>
          <p className="mt-1 text-sm text-slate-600">Track your complaints and help verify repairs in your city.</p>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link to="/app/citizen/submit">
            <Button size="lg">
              <PlusCircle className="h-4 w-4" /> Report a problem
            </Button>
          </Link>
          <Link to="/app/citizen/complaints">
            <Button variant="secondary" size="lg">
              My complaints
            </Button>
          </Link>
          <Link to="/app/citizen/area">
            <Button variant="secondary" size="lg">
              My area
            </Button>
          </Link>
        </div>
      </div>

      {user?.isDemo && (
        <Alert tone="info" className="mb-5">
          You are logged in with a demo account. Demo records are labelled as demonstration data.
        </Alert>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="My complaints" value={total} icon={ClipboardList} />
        <StatCard label="Open" value={open} icon={Clock} tone="sky" />
        <StatCard label="Citizen verified" value={verified} icon={BadgeCheck} tone="brand" />
        <StatCard label="Repairs to verify" value={toVerify} icon={ShieldCheck} tone="violet" hint="Awaiting your verification" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-6">
          <Card>
            <CardHeader
              titleAs="h2"
              title="Your recent complaints"
              description="Latest complaints you reported"
              actions={
                <Link to="/app/citizen/complaints" className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
                  View all <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              }
            />
            {items.length === 0 ? (
              <EmptyState
                icon={ClipboardList}
                title="You have not reported a problem yet"
                description="Report a pothole, garbage pile, broken streetlight or any other public problem. Add a photo and location to get started."
                action={
                  <Link to="/app/citizen/submit">
                    <Button>
                      <PlusCircle className="h-4 w-4" /> Report a problem
                    </Button>
                  </Link>
                }
              />
            ) : (
              <ul className="divide-y divide-slate-100">
                {items.slice(0, 6).map((c) => {
                  const dl = deadlineInfo(c.slaDueAt, c.status);
                  return (
                    <li key={c.id}>
                      <Link to={`/app/complaints/${c.id}`} className="flex items-start gap-3 px-5 py-3.5 transition hover:bg-slate-50">
                        {c.images?.length > 0 ? (
                          <img src={c.images[0].url} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" />
                        ) : (
                          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
                            <ClipboardList className="h-5 w-5" />
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-[11px] font-semibold text-brand-700">{c.complaintId}</span>
                            <StatusBadge status={c.status} />
                            <PriorityBadge priority={c.priority} />
                            {c.isDemo && <Badge className="bg-amber-50 text-amber-800 ring-amber-200">Demo</Badge>}
                          </div>
                          <p className="mt-1 truncate text-sm font-semibold text-navy-900">{c.title}</p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {c.department?.name || 'Department pending'} · {timeAgo(c.createdAt)}
                            {dl.tone === 'overdue' && <span className="ml-1 font-medium text-rose-700">· {dl.text}</span>}
                          </p>
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader
              titleAs="h2"
              title="Repairs to verify"
              description="Repairs on complaints you filed in your area"
              actions={
                <Link
                  to="/app/citizen/verification"
                  className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline"
                >
                  View all <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              }
            />
            {queue.length === 0 ? (
              <div className="flex flex-col items-center px-5 py-8 text-center">
                <CheckCircle2 className="mb-2 h-7 w-7 text-brand-600" />
                <p className="text-sm font-semibold text-navy-900">Nothing is waiting for your verification</p>
                <p className="mt-1 text-xs text-slate-500">When a department submits a repair on a complaint you filed, it appears here.</p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {queue.slice(0, 3).map((c) => {
                  const after = c.images?.find((i) => i.kind === 'after');
                  return (
                    <li key={c.id} className="px-5 py-4">
                      <div className="flex items-start gap-3">
                        {after ? (
                          <img src={after.url} alt="After repair evidence" className="h-16 w-16 shrink-0 rounded-lg object-cover" />
                        ) : (
                          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700" title="No after photo">
                            <ShieldCheck className="h-6 w-6" />
                          </span>
                        )}
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <p className="truncate text-sm font-semibold text-navy-900">{c.title}</p>
                          <p className="text-xs text-slate-500">
                            {c.complaintId} · {c.verifiedCount}/{c.verificationRequired} verified
                          </p>
                          <Link
                            to={`/app/complaints/${c.id}`}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
                          >
                            Review &amp; verify <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {pendingMyAction > 0 && (
            <Alert tone="warning" title="A repair was rejected by citizens">
              {pendingMyAction} of your complaints {pendingMyAction === 1 ? 'is' : 'are'} reopened. The department must act
              again. You can also request escalation from the complaint page.{' '}
              <Link to="/app/citizen/complaints?status=reopened" className="font-semibold underline">
                View reopened
              </Link>
            </Alert>
          )}

          <Card className="p-5">
            <h2 className="text-sm font-semibold text-navy-900">How verification works</h2>
            <ol className="mt-3 space-y-2 text-sm text-slate-600">
              <li>1. An officer adds repair evidence and submits it for verification.</li>
              <li>2. Only the citizen who filed the complaint can verify or reject the repair.</li>
              <li>3. One verification makes the complaint Citizen Verified.</li>
              <li>4. One rejection reopens the complaint for the department.</li>
            </ol>
            <p className="mt-3 text-xs text-slate-500">
              Citizen verification is a community check by JanTrack users, not official government certification.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
