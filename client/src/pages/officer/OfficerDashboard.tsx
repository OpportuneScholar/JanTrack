import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileCheck2,
  Inbox,
  RotateCcw,
  Timer,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { get } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { deadlineInfo, formatHours, formatMonth, greeting, timeAgo } from '../../lib/format';
import type { Complaint } from '../../lib/types';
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

export default function OfficerDashboard() {
  const { user } = useAuth();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = () => {
    setLoading(true);
    setError('');
    get('/officer/dashboard')
      .then((d) => setData(d))
      .catch((e: any) => setError(e.message || 'Could not load the department dashboard.'))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  if (loading) return <PageLoader label="Loading department dashboard…" />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  const c = data.counts;
  const chartData = (data.monthly || []).map((m: any) => ({ ...m, label: formatMonth(m.month) }));
  const queue: Complaint[] = data.queue || [];
  const overdueList: Complaint[] = data.overdueList || [];

  return (
    <div>
      <PageHeader
        eyebrow={data.department ? `${data.department.name} · ${data.department.code}` : 'Department workspace'}
        title={`${greeting()}, ${user?.name}`}
        description="Your department's queue, deadlines and verification results. You can only access complaints in your department."
        actions={
          <>
            <Link to="/app/officer/complaints">
              <Button>
                <ClipboardList className="h-4 w-4" /> Assigned Complaints
              </Button>
            </Link>
            <Link to="/app/officer/performance">
              <Button variant="secondary">
                <BarChart3 className="h-4 w-4" /> Reports
              </Button>
            </Link>
          </>
        }
      />

      {c.overdue > 0 && (
        <Alert tone="error" className="mb-5" title={`${c.overdue} complaint${c.overdue === 1 ? ' is' : 's are'} overdue`}>
          Overdue complaints need action now. Review the list below and update each complaint.
        </Alert>
      )}
      {c.awaitingAcceptance > 0 && (
        <Alert tone="warning" className="mb-5" title={`${c.awaitingAcceptance} complaint${c.awaitingAcceptance === 1 ? '' : 's'} waiting for acceptance`}>
          Accept new complaints from the queue so the SLA clock and work assignment are confirmed.
        </Alert>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="My open complaints" value={c.mineOpen} icon={FileCheck2} />
        <StatCard label="Awaiting acceptance" value={c.awaitingAcceptance} icon={Inbox} tone="amber" />
        <StatCard label="In progress" value={c.inProgress} icon={Clock} tone="sky" />
        <StatCard label="Overdue" value={c.overdue} icon={AlertTriangle} tone="rose" />
        <StatCard label="Awaiting citizen verification" value={c.awaitingVerification} icon={BadgeCheck} tone="violet" />
        <StatCard label="Reopened by citizens" value={c.reopened} icon={RotateCcw} tone="orange" />
        <StatCard label="Resolved this month" value={c.resolvedThisMonth} icon={CheckCircle2} tone="brand" />
        <StatCard label="Citizen verified" value={c.citizenVerified} icon={BadgeCheck} tone="brand" hint={`Avg resolution: ${formatHours(data.avgResolutionHours)}`} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          <Card className="overflow-hidden">
            <CardHeader
              title="Department queue"
              description="Next complaints by SLA deadline (open work only)"
              actions={
                <Link to="/app/officer/complaints" className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
                  All complaints <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              }
            />
            {queue.length === 0 ? (
              <EmptyState icon={CheckCircle2} title="No open complaints in the queue" description="New assignments will appear here. You can still browse resolved complaints." />
            ) : (
              <div className="overflow-x-auto">
                <table className="jt-table min-w-[760px]">
                  <thead>
                    <tr>
                      <th>Complaint</th>
                      <th>Status</th>
                      <th>Priority</th>
                      <th>Deadline</th>
                    </tr>
                  </thead>
                  <tbody>
                    {queue.map((item) => {
                      const dl = deadlineInfo(item.slaDueAt, item.status);
                      return (
                        <tr key={item.id}>
                          <td className="max-w-[320px]">
                            <Link to={`/app/complaints/${item.id}`} className="font-semibold text-navy-900 hover:text-brand-700">
                              {item.title}
                            </Link>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                              <span className="font-mono font-semibold text-brand-700">{item.complaintId}</span>
                              <span>· {item.category?.name || '—'}</span>
                              {item.isDemo && <Badge className="bg-amber-50 text-amber-800 ring-amber-200">Demo</Badge>}
                            </div>
                          </td>
                          <td>
                            <StatusBadge status={item.status} />
                          </td>
                          <td>
                            <PriorityBadge priority={item.priority} />
                          </td>
                          <td>
                            <span className={`text-xs font-medium ${dl.tone === 'overdue' ? 'text-rose-700' : dl.tone === 'soon' ? 'text-amber-700' : 'text-slate-600'}`}>
                              {dl.text}
                            </span>
                            <div className="text-[11px] text-slate-400">{timeAgo(item.createdAt)}</div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card>
            <CardHeader title="Department activity" description="Last 6 months: submitted, work marked complete, citizen verified" icon={BarChart3} />
            <div className="h-64 p-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e2e8f0' }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="submitted" name="Submitted" fill="#94a3b8" radius={[3, 3, 0, 0]} maxBarSize={24} />
                  <Bar dataKey="resolved" name="Completed" fill="#0f766e" radius={[3, 3, 0, 0]} maxBarSize={24} />
                  <Bar dataKey="verified" name="Citizen verified" fill="#7c3aed" radius={[3, 3, 0, 0]} maxBarSize={24} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>

        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader title="Overdue complaints" description="Passed the SLA deadline" icon={Timer} />
            {overdueList.length === 0 ? (
              <div className="flex flex-col items-center px-5 py-8 text-center">
                <CheckCircle2 className="mb-2 h-7 w-7 text-brand-600" />
                <p className="text-sm font-semibold text-navy-900">No overdue complaints</p>
                <p className="mt-1 text-xs text-slate-500">Every open complaint in your department is within its deadline.</p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {overdueList.map((item) => {
                  const dl = deadlineInfo(item.slaDueAt, item.status);
                  return (
                    <li key={item.id}>
                      <Link to={`/app/complaints/${item.id}`} className="block px-5 py-3 transition hover:bg-rose-50/40">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] font-semibold text-brand-700">{item.complaintId}</span>
                          <span className="text-xs font-semibold text-rose-700">{dl.text}</span>
                        </div>
                        <p className="mt-1 text-sm font-semibold text-navy-900">{item.title}</p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {item.status.replace(/_/g, ' ')} · {item.priority} priority · due {new Date(item.slaDueAt).toLocaleDateString()}
                        </p>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card className="p-5">
            <h3 className="text-sm font-semibold text-navy-900">How complaints close</h3>
            <ol className="mt-3 space-y-2 text-sm text-slate-600">
              <li>1. Accept the complaint, then start work.</li>
              <li>2. Post progress notes and photos for the citizen.</li>
              <li>3. Mark work complete with a clear note and after-repair photos.</li>
              <li>4. Submit for citizen verification. Citizens decide whether the repair is done.</li>
            </ol>
            <p className="mt-3 text-xs leading-relaxed text-slate-500">
              Officers cannot mark a complaint Citizen Verified. Closures that look unusual (very fast, missing photo or
              note, repeated reopening) are flagged for administrator review. Flags are review triggers, not accusations.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
