import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  BarChart3,
  ClipboardList,
  Database,
  FileWarning,
  Layers,
  RotateCcw,
  ShieldAlert,
  Timer,
  Users,
} from 'lucide-react';
import { get } from '../../lib/api';
import { deadlineInfo, formatDateTime, formatHours, statusLabel, timeAgo } from '../../lib/format';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  PageHeader,
  PageLoader,
  PriorityBadge,
  StatCard,
  StatusBadge,
} from '../../components/ui';

const RISK_STYLE: Record<string, string> = {
  high: 'bg-rose-100 text-rose-800 ring-rose-200',
  medium: 'bg-amber-100 text-amber-800 ring-amber-200',
  low: 'bg-slate-100 text-slate-700 ring-slate-200',
};

export default function AdminDashboard() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = () => {
    setLoading(true);
    setError('');
    get('/admin/dashboard')
      .then((d) => setData(d))
      .catch((e: any) => setError(e.message || 'Could not load the admin dashboard.'))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  if (loading) return <PageLoader label="Loading administration overview…" />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  const t = data.totals;
  const s = data.statusCounts;
  const statusOrder = ['under_review', 'assigned', 'in_progress', 'marked_resolved', 'awaiting_verification', 'reopened', 'escalated', 'citizen_verified'];
  const maxStatus = Math.max(1, ...statusOrder.map((k) => s[k] || 0));

  return (
    <div>
      <PageHeader
        eyebrow="Administration"
        title="Platform overview"
        description="Live monitoring of complaints, deadlines, citizen verification and closure review flags."
        actions={
          <>
            <Link to="/app/admin/complaints">
              <Button>
                <ClipboardList className="h-4 w-4" /> Complaints
              </Button>
            </Link>
            <Link to="/app/admin/analytics">
              <Button variant="secondary">
                <BarChart3 className="h-4 w-4" /> Reports
              </Button>
            </Link>
          </>
        }
      />

      <Alert tone="info" className="mb-5" icon={Database}>
        <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
          <span>
            {t.demo} labelled demo record{t.demo === 1 ? '' : 's'} · {t.live} live citizen record{t.live === 1 ? '' : 's'}.
          </span>
          <span>Demo records are clearly marked. Figures are calculated live from the database and are not government statistics.</span>
        </span>
      </Alert>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Total complaints" value={t.all} icon={ClipboardList} hint={`${t.live} live · ${t.demo} demo`} />
        <StatCard label="Open work" value={t.open} icon={Activity} tone="sky" />
        <StatCard label="Awaiting verification" value={s.awaiting_verification || 0} icon={BadgeCheck} tone="violet" />
        <StatCard label="Citizen verified" value={s.citizen_verified || 0} icon={BadgeCheck} tone="brand" />
        <StatCard label="Overdue" value={t.overdue} icon={Timer} tone="rose" />
        <StatCard label="Escalated (pending review)" value={t.pendingEscalations} icon={ShieldAlert} tone="rose" hint={`${s.escalated || 0} complaints in Escalated status`} />
        <StatCard label="Closure review flags" value={t.pendingFlags} icon={FileWarning} tone="amber" hint="Pending human review" />
        <StatCard label="Reopened complaints" value={s.reopened || 0} icon={RotateCcw} tone="orange" hint={`Avg resolution: ${formatHours(data.avgResolutionHours)}`} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader
              title="Recent complaints"
              description="Newest records across all departments"
              actions={
                <Link to="/app/admin/complaints" className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
                  View all <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              }
            />
            {data.recentComplaints.length === 0 ? (
              <EmptyState icon={ClipboardList} title="No complaints recorded yet" />
            ) : (
              <div className="overflow-x-auto">
                <table className="jt-table min-w-[640px]">
                  <thead>
                    <tr>
                      <th>Complaint</th>
                      <th>Department</th>
                      <th>Status</th>
                      <th>Priority</th>
                      <th>Created</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recentComplaints.map((c: any) => (
                      <tr key={c.id}>
                        <td className="max-w-[280px]">
                          <Link to={`/app/complaints/${c.id}`} className="font-semibold text-navy-900 hover:text-brand-700">
                            {c.title}
                          </Link>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                            <span className="font-mono font-semibold text-brand-700">{c.complaintId}</span>
                            <span>· {c.category}</span>
                            {c.isDemo && <Badge className="bg-amber-50 text-amber-800 ring-amber-200">Demo</Badge>}
                          </div>
                        </td>
                        <td className="text-sm text-slate-600">{c.department}</td>
                        <td>
                          <StatusBadge status={c.status} />
                        </td>
                        <td>
                          <PriorityBadge priority={c.priority} />
                        </td>
                        <td className="whitespace-nowrap text-xs text-slate-500">{timeAgo(c.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card className="p-5">
            <h3 className="text-sm font-semibold text-navy-900">Complaints by current status</h3>
            <div className="mt-4 space-y-2.5">
              {statusOrder.map((key) => (
                <div key={key} className="flex items-center gap-3 text-sm">
                  <span className="w-52 shrink-0 truncate text-slate-600">{statusLabel(key)}</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.round(((s[key] || 0) / maxStatus) * 100)}%` }} />
                  </div>
                  <span className="w-8 text-right font-semibold text-navy-900">{s[key] || 0}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div className="min-w-0 space-y-6">
          {t.pendingFlags > 0 && (
            <Alert tone="warning" title={`${t.pendingFlags} closure review flag${t.pendingFlags === 1 ? '' : 's'} need attention`}>
              Flags are indicators for human review, not proof of misconduct.{' '}
              <Link to="/app/admin/suspicious" className="font-semibold underline">
                Open review dashboard
              </Link>
            </Alert>
          )}
          {t.pendingEscalations > 0 && (
            <Alert tone="error" title={`${t.pendingEscalations} escalation${t.pendingEscalations === 1 ? '' : 's'} pending`}>
              <Link to="/app/admin/escalations" className="font-semibold underline">
                Review escalations
              </Link>
            </Alert>
          )}

          <Card>
            <CardHeader
              title="Pending closure reviews"
              icon={FileWarning}
              actions={
                <Link to="/app/admin/suspicious" className="text-sm font-medium text-brand-700 hover:underline">
                  All
                </Link>
              }
            />
            {data.pendingSuspiciousList.length === 0 ? (
              <div className="px-5 py-8 text-center text-sm text-slate-500">No closure review flags right now.</div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {data.pendingSuspiciousList.map((f: any) => (
                  <li key={f.id} className="px-5 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge className={RISK_STYLE[f.riskLevel]}>{f.riskLevel} risk</Badge>
                      <Badge className="bg-slate-100 text-slate-700 ring-slate-200">{f.status.replace('_', ' ')}</Badge>
                      <span className="text-xs text-slate-400">{timeAgo(f.createdAt)}</span>
                    </div>
                    <Link to={f.complaintMongoId ? `/app/complaints/${f.complaintMongoId}` : '/app/admin/suspicious'} className="mt-1 block text-sm font-semibold text-navy-900 hover:text-brand-700">
                      {f.complaintId} · {f.complaintTitle}
                    </Link>
                    <p className="mt-0.5 text-xs text-slate-500">Officer: {f.officerName}</p>
                    <p className="mt-1 text-xs text-slate-600">{f.reasons[0]}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader
              title="Pending escalations"
              icon={ShieldAlert}
              actions={
                <Link to="/app/admin/escalations" className="text-sm font-medium text-brand-700 hover:underline">
                  All
                </Link>
              }
            />
            {data.pendingEscalationsList.length === 0 ? (
              <div className="px-5 py-8 text-center text-sm text-slate-500">No pending escalations.</div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {data.pendingEscalationsList.map((e: any) => (
                  <li key={e.id} className="px-5 py-3">
                    <Link to="/app/admin/escalations" className="text-sm font-semibold text-navy-900 hover:text-brand-700">
                      {e.complaintId} · {e.complaintTitle}
                    </Link>
                    <p className="mt-1 text-xs text-slate-600">{e.reason}</p>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {e.requestedByName} · {timeAgo(e.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader title="Recent administrator activity" icon={Users} />
            <ul className="divide-y divide-slate-100">
              {data.recentAudit.map((a: any) => (
                <li key={a.id} className="px-5 py-2.5 text-sm">
                  <p className="font-medium text-navy-900">{a.action.replace(/[._]/g, ' ')}</p>
                  <p className="text-xs text-slate-500">
                    {a.actorName} ({a.actorRole}) · {formatDateTime(a.createdAt)}
                  </p>
                </li>
              ))}
              {data.recentAudit.length === 0 && <li className="px-5 py-6 text-center text-sm text-slate-500">No activity yet.</li>}
            </ul>
          </Card>
        </div>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { to: '/app/admin/users', label: 'Manage users', icon: Users, hint: `${t.citizens} citizens · ${t.officers} officers` },
          { to: '/app/admin/departments', label: 'Manage departments', icon: Layers, hint: `${t.departments} active departments` },
          { to: '/app/admin/sla', label: 'SLA deadlines', icon: Timer, hint: 'Configure deadlines by priority' },
          { to: '/app/admin/settings', label: 'System settings', icon: AlertTriangle, hint: 'Quorum, review rules, audit log' },
        ].map((q) => (
          <Link key={q.to} to={q.to}>
            <Card className="flex h-full items-center gap-3 p-4 transition hover:border-brand-300 hover:shadow-lift">
              <span className="rounded-lg bg-brand-50 p-2 text-brand-700">
                <q.icon className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm font-semibold text-navy-900">{q.label}</p>
                <p className="text-xs text-slate-500">{q.hint}</p>
              </div>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
