import { useEffect, useState } from 'react';
import { BarChart3, BadgeCheck, ShieldAlert, Timer } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { get } from '../../lib/api';
import { formatHours, formatMonth, STATUS_LABELS } from '../../lib/format';
import {
  Card,
  CardHeader,
  ErrorState,
  PageHeader,
  PageLoader,
  StatCard,
  StatusBadge,
} from '../../components/ui';

const PRIORITY_COLORS: Record<string, string> = { high: '#e11d48', medium: '#d97706', low: '#94a3b8' };
const STATUS_COLORS: Record<string, string> = {
  submitted: '#94a3b8',
  under_review: '#d97706',
  assigned: '#0284c7',
  in_progress: '#4f46e5',
  marked_resolved: '#0d9488',
  awaiting_verification: '#7c3aed',
  citizen_verified: '#0f766e',
  reopened: '#ea580c',
  escalated: '#e11d48',
};

export default function OfficerPerformance() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = () => {
    setLoading(true);
    setError('');
    get('/officer/performance')
      .then((d) => setData(d))
      .catch((e: any) => setError(e.message || 'Could not load department performance.'))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  if (loading) return <PageLoader label="Loading department performance…" />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  const monthly = (data.monthly || []).map((m: any) => ({ ...m, label: formatMonth(m.month) }));
  const statusData = Object.entries(data.statusCounts || {})
    .filter(([, count]) => Number(count) > 0)
    .map(([status, count]) => ({ name: STATUS_LABELS[status] || status, value: count as number, color: STATUS_COLORS[status] || '#94a3b8' }));
  const priorityData = Object.entries(data.priorityCounts || {}).map(([priority, count]) => ({ name: priority, value: count as number, color: PRIORITY_COLORS[priority] || '#94a3b8' }));
  const officers: any[] = data.officers || [];

  return (
    <div>
      <PageHeader
        eyebrow={data.department ? `${data.department.name} · ${data.department.code}` : 'Department'}
        title="Department performance"
        description="Live figures from complaints assigned to your department. Includes labelled demonstration records where present."
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Total complaints" value={data.totals.all} icon={BarChart3} />
        <StatCard label="Average resolution time" value={formatHours(data.avgResolutionHours)} icon={Timer} tone="sky" hint="From report to work marked complete" />
        <StatCard label="Overdue open complaints" value={data.totals.overdue} icon={ShieldAlert} tone="rose" />
        <StatCard label="Closure review flags" value={data.totals.suspiciousFlags} icon={ShieldAlert} tone="amber" hint="Indicators for admin review only" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Monthly complaint activity" description="Last 12 months" icon={BarChart3} />
          <div className="h-72 p-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthly} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e2e8f0' }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="submitted" name="Submitted" fill="#94a3b8" radius={[3, 3, 0, 0]} maxBarSize={22} />
                <Bar dataKey="resolved" name="Work completed" fill="#0f766e" radius={[3, 3, 0, 0]} maxBarSize={22} />
                <Bar dataKey="verified" name="Citizen verified" fill="#7c3aed" radius={[3, 3, 0, 0]} maxBarSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader title="Priority mix" description="All department complaints" />
          <div className="h-72 p-4">
            {priorityData.some((p) => p.value > 0) ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={priorityData} dataKey="value" nameKey="name" innerRadius={50} outerRadius={85} paddingAngle={2}>
                    {priorityData.map((p) => (
                      <Cell key={p.name} fill={p.color} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e2e8f0' }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <p className="pt-16 text-center text-sm text-slate-500">No complaints yet.</p>
            )}
          </div>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <Card>
          <CardHeader title="Complaints by status" description="Current distribution" />
          <div className="h-80 p-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={statusData} layout="vertical" margin={{ top: 5, right: 20, left: 30, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" width={130} tick={{ fontSize: 10, fill: '#475569' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e2e8f0' }} />
                <Bar dataKey="value" name="Complaints" radius={[0, 4, 4, 0]} maxBarSize={20}>
                  {statusData.map((s) => (
                    <Cell key={s.name} fill={s.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader title="Officer workload and results" description="Assigned complaints by officer" icon={BadgeCheck} />
          <div className="overflow-x-auto">
            <table className="jt-table min-w-[680px]">
              <thead>
                <tr>
                  <th>Officer</th>
                  <th>Total</th>
                  <th>Open</th>
                  <th>Resolved</th>
                  <th>Verified</th>
                  <th>Rejected</th>
                  <th>Overdue</th>
                  <th>Avg time</th>
                  <th>Flags</th>
                </tr>
              </thead>
              <tbody>
                {officers.map((o) => (
                  <tr key={o.id}>
                    <td>
                      <p className="font-semibold text-navy-900">{o.name}</p>
                      <p className="text-xs text-slate-500">
                        {o.designation}
                        {o.isActive === false ? ' · inactive' : ''}
                      </p>
                    </td>
                    <td>{o.total}</td>
                    <td>{o.open}</td>
                    <td>{o.resolved}</td>
                    <td className="font-semibold text-brand-700">{o.verified}</td>
                    <td>{o.rejected}</td>
                    <td className={o.overdue > 0 ? 'font-semibold text-rose-700' : ''}>{o.overdue}</td>
                    <td>{formatHours(o.avgResolutionHours)}</td>
                    <td>{o.flags > 0 ? <span className="font-semibold text-amber-700">{o.flags}</span> : '0'}</td>
                  </tr>
                ))}
                {officers.length === 0 && (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-500">
                      No officers are assigned to this department yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <Card className="mt-6 p-5">
        <h3 className="text-sm font-semibold text-navy-900">Citizen verification in your department</h3>
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          <div className="rounded-lg bg-brand-50 px-4 py-3">
            <p className="text-xs font-medium uppercase tracking-wide text-brand-700">Citizen confirmations</p>
            <p className="mt-1 text-2xl font-bold text-navy-900">{data.verification.verifiedVotes}</p>
          </div>
          <div className="rounded-lg bg-rose-50 px-4 py-3">
            <p className="text-xs font-medium uppercase tracking-wide text-rose-700">Citizen rejections</p>
            <p className="mt-1 text-2xl font-bold text-navy-900">{data.verification.rejectedVotes}</p>
          </div>
          <div className="rounded-lg bg-slate-50 px-4 py-3">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-600">Reopening rejection events</p>
            <p className="mt-1 text-2xl font-bold text-navy-900">{data.verification.rejectionEvents}</p>
          </div>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-slate-500">
          Figures cover all verification rounds, including earlier rounds of reopened complaints. Closure review flags
          are indicators for administrator review and are not findings of misconduct.
        </p>
      </Card>

      <div className="mt-6 flex flex-wrap gap-2">
        {statusData.map((s) => (
          <span key={s.name} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600">
            <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
            {s.name}: <strong className="text-navy-900">{s.value}</strong>
          </span>
        ))}
      </div>
      <div className="mt-2">
        <StatusBadge status="citizen_verified" />{' '}
        <span className="text-xs text-slate-500">set only when the complainant verifies the repair; officers and administrators cannot set it.</span>
      </div>
    </div>
  );
}
