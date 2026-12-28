import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  BarChart3,
  Bell,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  FileWarning,
  Layers,
  MapPin,
  ScanSearch,
  ShieldCheck,
  Timer,
  Workflow,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { get } from '../../lib/api';
import { homeForRole, useAuth } from '../../lib/auth';
import { Alert, Badge, Button, Card, PriorityBadge, Spinner, StatusBadge } from '../../components/ui';
import { assetUrl, formatHours, timeAgo } from '../../lib/format';
import { AiSourceBadge } from '../../components/ComplaintBits';

const FEATURES = [
  { icon: ScanSearch, title: 'AI complaint analysis', text: 'Photo and text analysis suggests the category, department, priority, severity and clearer wording. The citizen reviews and edits every field before submitting.' },
  { icon: MapPin, title: 'GPS, search and map picker', text: 'Use the browser location, search an address or PIN code, or click the map. JanTrack never invents coordinates.' },
  { icon: Workflow, title: 'Smart department routing', text: 'Each category maps to a responsible department. Assignment is workload-aware, and SLA deadlines come from priority.' },
  { icon: Camera, title: 'Evidence-based updates', text: 'Officers add progress notes and before, progress and after photos. Citizens see the evidence, not only a status label.' },
  { icon: ClipboardCheck, title: 'Complainant verification', text: 'The citizen who filed the complaint verifies the repair. One verification makes it Citizen Verified. One rejection reopens it.' },
  { icon: FileWarning, title: 'Suspicious closure review', text: 'Unusually fast closures, missing photos, missing notes and repeated flags are sent to administrators for human review.' },
  { icon: Timer, title: 'SLA deadlines and overdue alerts', text: 'Every complaint has a deadline. Officers are warned before it passes, and administrators see critical overdue items.' },
  { icon: BarChart3, title: 'Transparent analytics', text: 'Live dashboards show status, category, department, priority, monthly trends, resolution time and officer performance.' },
];

export default function Landing() {
  const { user } = useAuth();
  const [stats, setStats] = useState<any>(null);
  const [featured, setFeatured] = useState<any>(null);
  const [featuredDetail, setFeaturedDetail] = useState<any>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    get('/public/stats')
      .then((d) => {
        if (alive) setStats(d);
      })
      .catch((e: any) => alive && setError(e.message || 'Could not load platform statistics.'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!stats?.recent?.length) return;
    const pick = stats.recent.find((c: any) => (c.images || []).length >= 2) || stats.recent[0];
    setFeatured(pick);
    get(`/public/complaints/${pick.id}`)
      .then((d) => setFeaturedDetail(d.complaint))
      .catch(() => undefined);
  }, [stats]);

  const reportLink = user ? (user.role === 'citizen' ? '/app/citizen/submit' : homeForRole(user.role)) : '/register';
  const featuredComplaint = featuredDetail || featured;
  const beforeImgs = (featuredComplaint?.images || []).filter((i: any) => i.kind === 'before');
  const afterImgs = (featuredComplaint?.images || []).filter((i: any) => i.kind === 'after');
  const allImages = featuredComplaint?.images || [];
  const heroImage = afterImgs[0]?.url || allImages[0]?.url || null;
  const beforeSrc = beforeImgs[0]?.url || null;
  const afterSrc = afterImgs[0]?.url || null;
  const quorum = featuredDetail?.verificationRequired || 1;
  const votes = featuredDetail?.verifiedCount || 0;

  return (
    <div>
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-slate-200 bg-gradient-to-b from-brand-50/70 via-white to-white">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:px-8 lg:py-20">
          <div>
            <Badge className="bg-white text-brand-800 ring-brand-200" icon={ShieldCheck}>
              Report. Track. Verify.
            </Badge>
            <h1 className="mt-4 text-4xl font-bold leading-[1.1] tracking-tight text-navy-900 sm:text-5xl">
              Report Civic Issues.
              <br />
              Track Government Action.
              <br />
              <span className="text-brand-700">Verify the Repair.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600">
              A transparent platform where citizens report public problems, track official action with deadlines, and
              verify that the issue is truly resolved.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link to={reportLink}>
                <Button size="lg">
                  Report a problem <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link to="/explore">
                <Button variant="secondary" size="lg">
                  Explore public complaints
                </Button>
              </Link>
              <Link to="/how-it-works">
                <Button variant="ghost" size="lg">
                  See how it works
                </Button>
              </Link>
            </div>
            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-brand-600" /> AI-assisted triage you can edit
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-brand-600" /> Before / after evidence photos
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-brand-600" /> Complainant-verified repairs
              </span>
            </div>
          </div>

          {/* Live example card */}
          <Card className="overflow-hidden shadow-lift">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Example from JanTrack</span>
              {featuredComplaint && <StatusBadge status={featuredComplaint.status} />}
            </div>
            {loading ? (
              <div className="flex h-72 items-center justify-center">
                <Spinner className="h-6 w-6" />
              </div>
            ) : featuredComplaint ? (
              <>
                <div className="relative h-44 w-full bg-slate-100">
                  {heroImage ? (
                    <img
                      src={assetUrl(heroImage)}
                      alt={`Evidence from ${featuredComplaint?.title || 'a JanTrack complaint'}`}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-slate-100 text-slate-400">
                      <Camera className="h-10 w-10" />
                    </div>
                  )}
                  <span className="absolute left-3 top-3 rounded-full bg-navy-950/75 px-2.5 py-1 text-xs font-medium text-white">
                    {afterImgs.length > 0 ? 'After-repair evidence' : 'Complaint evidence'}
                  </span>
                </div>
                <div className="space-y-2.5 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-brand-700">{featuredComplaint.complaintId}</span>
                    <PriorityBadge priority={featuredComplaint.priority} />
                    {featuredComplaint.isDemo && <Badge className="bg-amber-50 text-amber-800 ring-amber-200">Demo record</Badge>}
                  </div>
                  <h3 className="text-base font-semibold text-navy-900">{featuredComplaint.title}</h3>
                  <p className="text-sm text-slate-600">
                    {featuredComplaint.category?.name || featuredComplaint.department?.name} · {featuredComplaint.location?.area || featuredComplaint.location?.district}
                  </p>
                  <div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-brand-600"
                        style={{ width: `${Math.min(100, Math.round((votes / quorum) * 100))}%` }}
                      />
                    </div>
                    <p className="mt-1.5 text-xs text-slate-500">
                      {votes} of {quorum} verification{quorum === 1 ? '' : 's'} recorded
                    </p>
                  </div>
                  <Link
                    to={`/explore/${featuredComplaint?.id}`}
                    className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline"
                  >
                    Open public complaint record <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </>
            ) : (
              <div className="p-6 text-sm text-slate-600">
                No complaints yet. <Link to="/register" className="jt-link">Create an account</Link> and report the first problem.
              </div>
            )}
          </Card>
        </div>
      </section>

      {/* Live stats strip */}
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
          {error && (
            <Alert tone="warning" className="mb-4">
              {error}
            </Alert>
          )}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[
              { label: 'Complaints recorded', value: stats?.totals?.all, icon: Layers },
              { label: 'Citizen verified', value: stats?.citizenVerified, icon: BadgeCheck },
              { label: 'Awaiting verification', value: stats?.awaitingVerification, icon: ClipboardCheck },
              { label: 'Departments', value: stats?.departments, icon: ShieldCheck },
            ].map((s) => (
              <div key={s.label} className="rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3.5">
                <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-slate-500">
                  <s.icon className="h-4 w-4 text-brand-700" /> {s.label}
                </div>
                <p className="mt-1 text-2xl font-bold text-navy-900">{stats ? s.value ?? 0 : '—'}</p>
              </div>
            ))}
          </div>
          {stats && (
            <p className="mt-3 text-xs text-slate-500">
              Calculated live from JanTrack records. Includes {stats.totals.demo} labelled demo seed record
              {stats.totals.demo === 1 ? '' : 's'} and {stats.totals.live} live record{stats.totals.live === 1 ? '' : 's'}. These are
              not government statistics.
            </p>
          )}
        </div>
      </section>

      {/* Judge demo promotion */}
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-navy-900 via-navy-800 to-brand-900 px-6 py-10 shadow-lift sm:px-10">
            <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-brand-500/20 blur-2xl" aria-hidden="true" />
            <div className="pointer-events-none absolute -bottom-20 -left-10 h-56 w-56 rounded-full bg-emerald-400/10 blur-2xl" aria-hidden="true" />
            <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
              <div className="max-w-2xl">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-emerald-200 ring-1 ring-white/20">
                  <ShieldCheck className="h-3.5 w-3.5" /> Demo for Judges
                </span>
                <h2 className="mt-3 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  Experience JanTrack in Action
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-200 sm:text-base">
                  Explore how citizens report problems, officers take action and the public verifies resolution.
                </p>
              </div>
              <div className="shrink-0">
                <Link
                  to="/judge-demo"
                  aria-label="Explore the JanTrack judge demonstration"
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg px-5 py-3 text-sm font-semibold shadow-sm transition hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-navy-900"
                  style={{ backgroundColor: '#ffffff', color: '#0f172a' }}
                >
                  <span style={{ color: '#0f172a' }}>Explore Judge Demo</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" style={{ color: '#0f172a' }} />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Problem statement */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr]">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">The problem</p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-navy-900 sm:text-3xl">
              A complaint should not disappear into a black box.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              Potholes, garbage, broken streetlights, water leaks and open manholes are reported every day. Citizens
              often do not know which department received the complaint, what happened next, or whether the problem was
              really fixed.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {[
              { icon: Workflow, title: 'Sent to the wrong desk or delayed', text: 'Complaints are misrouted or sit without an owner and a deadline.' },
              { icon: FileWarning, title: 'Closed without proof', text: 'A status changes to "resolved" with no photo evidence and no clear work note.' },
              { icon: UsersIcon, title: 'No feedback loop', text: 'Citizens cannot say "the problem is still there" and get it reopened.' },
            ].map((p) => (
              <Card key={p.title} className="p-4">
                <span className="inline-flex rounded-lg bg-rose-50 p-2 text-rose-700">
                  <p.icon className="h-5 w-5" />
                </span>
                <h3 className="mt-3 text-sm font-semibold text-navy-900">{p.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{p.text}</p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="border-y border-slate-200 bg-slate-50">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">How it works</p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-navy-900 sm:text-3xl">
              From report to verified repair in four steps
            </h2>
          </div>
          <div className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
            {[
              { icon: Camera, step: '01', title: 'Citizen reports', text: 'Add a photo, describe the problem and set the location with GPS, search or map.' },
              { icon: ScanSearch, step: '02', title: 'AI suggests, citizen confirms', text: 'Category, department, priority and clearer wording are suggested. The citizen edits and submits.' },
              { icon: Workflow, step: '03', title: 'Department fixes it with evidence', text: 'The complaint is routed to the right department. The officer updates progress and uploads repair photos.' },
              { icon: BadgeCheck, step: '04', title: 'Complainant verifies', text: 'The citizen who filed the complaint verifies the repair. Any rejection reopens the complaint for more work.' },
            ].map((s, i) => (
              <div key={s.step} className="relative">
                <Card className="h-full p-5">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex rounded-lg bg-brand-50 p-2 text-brand-700">
                      <s.icon className="h-5 w-5" />
                    </span>
                    <span className="text-2xl font-bold text-slate-200">{s.step}</span>
                  </div>
                  <h3 className="mt-4 text-base font-semibold text-navy-900">{s.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{s.text}</p>
                </Card>
                {i < 3 && (
                  <span className="pointer-events-none absolute inset-y-0 -right-3.5 z-10 hidden items-center lg:flex">
                    <ArrowRight className="h-5 w-5 text-slate-400" aria-hidden="true" />
                  </span>
                )}
              </div>
            ))}
          </div>
          <div className="mt-6">
            <Link to="/how-it-works" className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
              Read the full workflow and status lifecycle <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </section>

      {/* Core features */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">Core features</p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-navy-900 sm:text-3xl">
            Built for real accountability, not just status updates
          </h2>
        </div>
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f) => (
            <Card key={f.title} className="p-5">
              <span className="inline-flex rounded-lg bg-brand-50 p-2 text-brand-700">
                <f.icon className="h-5 w-5" />
              </span>
              <h3 className="mt-3 text-sm font-semibold text-navy-900">{f.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{f.text}</p>
            </Card>
          ))}
        </div>
      </section>

      {/* Tracking demonstration */}
      <section className="border-y border-slate-200 bg-slate-50">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-2 lg:items-start">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">Complaint tracking</p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-navy-900 sm:text-3xl">
                Every step is recorded with who, when and why
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                Each status change is written to the complaint history with the previous status, new status, actor,
                role, timestamp and note. A complaint cannot skip steps, and the server blocks invalid transitions.
              </p>
              {featuredComplaint && (
                <Card className="mt-6 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-brand-700">{featuredComplaint.complaintId}</span>
                    <StatusBadge status={featuredComplaint.status} />
                  </div>
                  <h3 className="mt-2 text-base font-semibold text-navy-900">{featuredComplaint.title}</h3>
                  <p className="mt-1 text-sm text-slate-600">
                    {featuredComplaint.category?.name || 'Uncategorised'} → {featuredComplaint.department?.name || 'Department pending'}
                  </p>
                  <Link
                    to={`/explore/${featuredComplaint?.id}`}
                    className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline"
                  >
                    View full timeline <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </Card>
              )}
            </div>
                        <Card className="p-5">
              <h3 className="text-sm font-semibold text-navy-900">Status lifecycle</h3>
              <ol className="mt-4 space-y-4">
                {[
                  ['Submitted', 'Citizen submits with photo and location.'],
                  ['Under Review', 'Auto-routed to the department and assigned to an officer for acceptance.'],
                  ['Assigned', 'Officer accepts the complaint.'],
                  ['In Progress', 'Work starts; progress notes and photos are added.'],
                  ['Marked Resolved', 'Officer records a resolution note and repair evidence.'],
                  ['Awaiting Citizen Verification', 'Eligible citizens are notified and review the evidence.'],
                  ['Citizen Verified', 'The complainant verifies the repair. Complaint closed.'],
                ].map(([title, text], i, arr) => (
                  <li key={title} className="flex items-start gap-3">
                    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${i === arr.length - 1 ? 'bg-brand-600 text-white' : 'bg-brand-50 text-brand-800 ring-1 ring-brand-200'}`}>
                      {i + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-navy-900">{title}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-600">{text}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <div className="mt-4 flex flex-wrap gap-2">
                <Badge className="bg-orange-50 text-orange-800 ring-orange-200">Reopened: a citizen rejected the repair</Badge>
                <Badge className="bg-rose-50 text-rose-800 ring-rose-200">Escalated: administrator review</Badge>
              </div>
            </Card>
          </div>
        </div>
      </section>

      {/* Before / after evidence */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">Before and after evidence</p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-navy-900 sm:text-3xl">
            See the problem. See the repair.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-600">
            Citizens attach a "before" photo when they report a problem. The department adds "after" photos when it
            marks the work complete. Both are shown on the public complaint record.
          </p>
        </div>
        <div className="mt-8 grid gap-5 lg:grid-cols-2">
          <Card className="overflow-hidden">
            <div className="relative h-64 bg-slate-100 sm:h-80">
              {beforeSrc ? (
                <img src={assetUrl(beforeSrc)} alt={`Before repair evidence for ${featuredComplaint?.title || 'complaint'}`} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-slate-100 text-slate-400">
                  <Camera className="h-12 w-12" />
                </div>
              )}
              <span className="absolute left-3 top-3 rounded-full bg-navy-950/80 px-3 py-1 text-xs font-semibold text-white">
                Before repair
              </span>
            </div>
            <p className="px-4 py-3 text-sm text-slate-600">Photo attached by the citizen when the complaint was submitted.</p>
          </Card>
          <Card className="overflow-hidden ring-1 ring-brand-200">
            <div className="relative h-64 bg-slate-100 sm:h-80">
              {afterSrc ? (
                <img src={assetUrl(afterSrc)} alt={`After repair evidence for ${featuredComplaint?.title || 'complaint'}`} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-slate-100 text-slate-400">
                  <Camera className="h-12 w-12" />
                </div>
              )}
              <span className="absolute left-3 top-3 rounded-full bg-brand-700/95 px-3 py-1 text-xs font-semibold text-white">
                After repair · department evidence
              </span>
            </div>
            <p className="px-4 py-3 text-sm text-slate-600">
              Photo added by the officer. Citizens still decide whether the repair is acceptable.
            </p>
          </Card>
        </div>
        <p className="mt-3 text-xs text-slate-500">
          {featuredComplaint
            ? `Example: ${featuredComplaint.complaintId} — ${featuredComplaint.title}${featuredComplaint.isDemo ? ' (demonstration record)' : ''}.`
            : 'No complaints available yet.'}
        </p>
      </section>

      {/* Citizen verification */}
      <section className="border-y border-slate-200 bg-brand-950 text-white">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-[1fr_1fr]">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-brand-300">Citizen verification</p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
                An officer's "resolved" is the start of verification, not the end.
              </h2>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-brand-100/90">
                When the department submits a repair, eligible citizens are notified. They look at the after-repair
                evidence and verify. The complaint becomes Citizen Verified when the citizen who filed it confirms
                the repair.
              </p>
              <Link to="/how-it-works#verification" className="mt-6 inline-flex items-center gap-1 text-sm font-medium text-brand-200 hover:text-white">
                Read the verification rules <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                { n: '1', t: 'complainant verifies', d: 'Only the citizen who filed the complaint can verify or reject the repair. One verification closes it.' },
                { n: '1', t: 'rejection reopens', d: 'A rejection reopens the complaint. The department must act again.' },
                { n: `${featuredDetail?.verifiedCount ?? 0}/${quorum}`, t: 'verification recorded', d: 'Live count from the example complaint.' },
                { n: '0', t: 'skipped steps', d: 'Officers and administrators cannot mark a complaint Citizen Verified.' },
              ].map((s) => (
                <div key={s.t} className="rounded-xl border border-white/10 bg-white/5 p-4">
                  <p className="text-2xl font-bold text-white">{s.n}</p>
                  <p className="mt-0.5 text-sm font-semibold text-brand-100">{s.t}</p>
                  <p className="mt-1 text-xs leading-relaxed text-brand-100/70">{s.d}</p>
                </div>
              ))}
            </div>
          </div>
          <p className="mt-8 text-xs leading-relaxed text-brand-100/60">
            Citizen verification is a community accountability mechanism by JanTrack users. It is not official
            government certification or inspection.
          </p>
        </div>
      </section>

      {/* Public accountability stats */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">Public accountability</p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-navy-900 sm:text-3xl">
              What the records show right now
            </h2>
          </div>
          <Link to="/explore" className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
            Open the complaint explorer <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {!stats ? (
          <div className="mt-8 flex h-48 items-center justify-center rounded-xl border border-slate-200 bg-white">
            <Spinner className="h-6 w-6" />
          </div>
        ) : (
          <div className="mt-8 grid gap-5 lg:grid-cols-3">
            <Card className="p-5 lg:col-span-2">
              <h3 className="text-sm font-semibold text-navy-900">Complaints by department</h3>
              <p className="text-xs text-slate-500">All JanTrack records, including labelled demo data</p>
              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stats.departmentWise || []} margin={{ top: 5, right: 10, left: -15, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="code" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e2e8f0' }} />
                    <Bar dataKey="count" name="Complaints" fill="#0f766e" radius={[4, 4, 0, 0]} maxBarSize={44} />
                    <Bar dataKey="verified" name="Citizen verified" fill="#99f6e4" radius={[4, 4, 0, 0]} maxBarSize={44} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-1">
              {[
                { label: 'Overdue complaints', value: stats.overdue, tone: 'text-rose-700' },
                { label: 'Reopened', value: stats.reopened, tone: 'text-orange-700' },
                { label: 'Escalated', value: stats.escalated, tone: 'text-rose-700' },
                { label: 'Average resolution time', value: formatHours(stats.avgResolutionHours), tone: 'text-navy-900' },
                { label: 'Citizen verification votes', value: `${stats.verificationVotes.verified} verified · ${stats.verificationVotes.rejected} rejected`, tone: 'text-navy-900' },
                { label: 'Live citizen reports', value: `${stats.totals.live} live · ${stats.totals.demo} demo`, tone: 'text-navy-900' },
              ].map((s) => (
                <div key={s.label} className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-card">
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{s.label}</p>
                  <p className={`mt-1 text-lg font-bold ${s.tone}`}>{s.value ?? 0}</p>
                </div>
              ))}
            </div>
          </div>
        )}
        <p className="mt-3 text-xs text-slate-500">
          {stats?.note || 'Statistics are calculated from JanTrack records and are not government statistics.'}
        </p>
      </section>

      {/* CTA */}
      <section className="border-t border-slate-200 bg-slate-50">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="flex flex-col items-start justify-between gap-6 rounded-2xl border border-brand-200 bg-gradient-to-br from-brand-50 to-white p-8 shadow-card sm:flex-row sm:items-center">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-navy-900">See a public problem?</h2>
              <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-slate-600">
                Report it with a photo and location in a few minutes. Then follow the evidence and help verify repairs
                reported by others.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link to={reportLink}>
                <Button size="lg">
                  Report a problem <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link to="/login">
                <Button variant="secondary" size="lg">
                  Log in to verify
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function UsersIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

export { timeAgo, AiSourceBadge };
