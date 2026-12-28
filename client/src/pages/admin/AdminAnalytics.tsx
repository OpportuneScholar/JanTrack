import { useEffect, useState } from 'react';
import { BarChart3, BadgeCheck, Database, Timer } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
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
  Alert,
  Card,
  CardHeader,
  ErrorState,
  PageHeader,
  PageLoader,
  StatCard,
} from '../../components/ui';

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
const PRIORITY_COLORS: Record<string, string> = { high: '#e11d48', medium: '#d97706', low: '#94a3b8' };

export default function AdminAnalytics() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = () => {
    setLoading(true);
    setError('');
    get('/admin/analytics')
      .then((d) => setData(d))
      .catch((e: any) => setError(e.message || 'Could not load analytics.'))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  if (loading) return <PageLoader label="Calculating analytics…" />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  const monthly = (data.monthlyTrend || []).map((m: any) => ({ ...m, label: formatMonth(m.month) }));
  const statusData = Object.entries(data.statusCounts || {})
    .filter(([, count]) => Number(count) > 0)
    .map(([status, count]) => ({ name: STATUS_LABELS[status] || status, value: count as number, color: STATUS_COLORS[status] || '#94a3b8' }));
  const priorityData = Object.entries(data.priorityCounts || {}).map(([p, count]) => ({ name: p, value: count as number, color: PRIORITY_COLORS[p] || '#94a3b8' }));
  const categoryData: any[] = data.categoryWise || [];
  const deptData: any[] = data.departmentWise || [];
  const officers: any[] = data.officerPerformance || [];

  return (
    <div>
      <PageHeader
        eyebrow="Analytics & reporting"
        title="System analytics"
        description="Live complaint statistics calculated from the JanTrack database: volume, resolution, citizen verification and officer performance."
      />

      <Alert tone="info" className="mb-5" icon={Database}>
        {data.note} Generated {new Date(data.generatedAt).toLocaleString()}.
      </Alert>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Total complaints" value={data.totals.all} icon={BarChart3} hint={`${data.totals.live} live · ${data.totals.demo} demo`} />
        <StatCard label="Average resolution time" value={formatHours(data.avgResolutionHours)} icon={Timer} tone="sky" hint="Report to work marked complete" />
        <StatCard label="Overdue open complaints" value={data.totals.overdue} icon={Timer} tone="rose" />
        <StatCard label="Awaiting citizen verification" value={data.totals.awaitingVerification} icon={BadgeCheck} tone="violet" hint={`${data.verification.verifiedVotes} verified votes · ${data.verification.rejectedVotes} rejected votes`} />
      </div>

      <Card className="mt-6">
        <CardHeader title="Monthly complaint trends" description="Last 12 months: submitted, work completed, citizen verified" icon={BarChart3} />
        <div className="h-80 overflow-hidden p-4">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={monthly} margin={{ top: 10, right: 20, left: -15, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e2e8f0' }} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line type="monotone" dataKey="submitted" name="Submitted" stroke="#64748b" strokeWidth={2} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="resolved" name="Work completed" stroke="#0f766e" strokeWidth={2} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="verified" name="Citizen verified" stroke="#7c3aed" strokeWidth={2} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Status distribution" description="Current status of all complaints" />
          <div className="h-72 overflow-hidden p-4">
            {statusData.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={statusData} dataKey="value" nameKey="name" innerRadius={50} outerRadius={85} paddingAngle={2}>
                    {statusData.map((s) => (
                      <Cell key={s.name} fill={s.color} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e2e8f0' }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <p className="pt-20 text-center text-sm text-slate-500">No complaints yet.</p>
            )}
          </div>
        </Card>
        <Card>
          <CardHeader title="Priority distribution" description="High, medium and low priority complaints" />
          <div className="h-72 overflow-hidden p-4">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={priorityData} dataKey="value" nameKey="name" innerRadius={50} outerRadius={85} paddingAngle={3}>
                  {priorityData.map((p) => (
                    <Cell key={p.name} fill={p.color} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e2e8f0' }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Complaints by category" description="All records, including demo data" />
          <div className="overflow-hidden p-4" style={{ height: Math.max(280, categoryData.length * 42 + 60) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categoryData} layout="vertical" margin={{ top: 5, right: 25, left: 30, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" width={150} tick={{ fontSize: 10, fill: '#475569' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e2e8f0' }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="count" name="Complaints" fill="#0f766e" radius={[0, 4, 4, 0]} maxBarSize={18} />
                <Bar dataKey="verified" name="Citizen verified" fill="#99f6e4" radius={[0, 4, 4, 0]} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card>
          <CardHeader title="Complaints by department" description="Volume, verification and overdue status" />
          <div className="overflow-hidden p-4" style={{ height: Math.max(280, deptData.length * 46 + 60) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={deptData} layout="vertical" margin={{ top: 5, right: 25, left: 40, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="code" width={60} tick={{ fontSize: 10, fill: '#475569' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e2e8f0' }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="total" name="Total" fill="#475569" radius={[0, 4, 4, 0]} maxBarSize={16} />
                <Bar dataKey="verified" name="Citizen verified" fill="#0f766e" radius={[0, 4, 4, 0]} maxBarSize={16} />
                <Bar dataKey="overdue" name="Overdue" fill="#e11d48" radius={[0, 4, 4, 0]} maxBarSize={16} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <Card className="mt-6 overflow-hidden">
        <CardHeader title="Department performance" description="Resolved, verified, overdue and average resolution time" />
        <div className="overflow-x-auto">
          <table className="jt-table min-w-[780px]">
            <thead>
              <tr>
                <th>Department</th>
                <th>Total</th>
                <th>Open</th>
                <th>Resolved</th>
                <th>Citizen verified</th>
                <th>Overdue</th>
                <th>Avg resolution time</th>
              </tr>
            </thead>
            <tbody>
              {deptData.map((d: any) => (
                <tr key={d.code || d.name}>
                  <td className="font-semibold text-navy-900">
                    {d.name} <span className="font-normal text-slate-500">({d.code})</span>
                  </td>
                  <td>{d.total}</td>
                  <td>{d.open}</td>
                  <td>{d.resolved}</td>
                  <td className="font-semibold text-brand-700">{d.verified}</td>
                  <td className={d.overdue > 0 ? 'font-semibold text-rose-700' : ''}>{d.overdue}</td>
                  <td>{formatHours(d.avgResolutionHours)}</td>
                </tr>
              ))}
              {deptData.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    No department data yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="mt-6 overflow-hidden">
        <CardHeader title="Officer performance" description="Complaints assigned to each officer (all time)" />
        <div className="overflow-x-auto">
          <table className="jt-table min-w-[1040px]">
            <thead>
              <tr>
                <th>Officer</th>
                <th>Department</th>
                <th>Total</th>
                <th>Open</th>
                <th>Resolved</th>
                <th>Verified</th>
                <th>Rejected</th>
                <th>Reopened</th>
                <th>Overdue</th>
                <th>Avg time</th>
                <th>Review flags</th>
              </tr>
            </thead>
            <tbody>
              {officers.map((o: any) => (
                <tr key={o.officerId || o.email || o.name}>
                  <td>
                    <p className="font-semibold text-navy-900">{o.name}</p>
                    <p className="text-xs text-slate-500">{o.email}</p>
                  </td>
                  <td className="text-sm text-slate-600">{o.department || '—'}</td>
                  <td>{o.total}</td>
                  <td>{o.open}</td>
                  <td>{o.resolved}</td>
                  <td className="font-semibold text-brand-700">{o.verified}</td>
                  <td>{o.rejected}</td>
                  <td>{o.reopened}</td>
                  <td className={o.overdue > 0 ? 'font-semibold text-rose-700' : ''}>{o.overdue}</td>
                  <td>{formatHours(o.avgResolutionHours)}</td>
                  <td>
                    {o.flags > 0 ? (
                      <span className="font-semibold text-amber-700">
                        {o.flags} total{o.pendingFlags ? ` · ${o.pendingFlags} pending` : ''}
                      </span>
                    ) : (
                      '0'
                    )}
                  </td>
                </tr>
              ))}
              {officers.length === 0 && (
                <tr>
                  <td colSpan={11} className="py-8 text-center text-slate-500">
                    No officer performance data yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <p className="mt-4 text-xs leading-relaxed text-slate-500">
        Review flags are indicators for human review, not findings against an officer. Average resolution time is
        measured from complaint creation to the moment an officer marks work complete. It does not include waiting time
        for citizen verification. All figures are live database queries and must not be presented as government
        statistics.
      </p>
    </div>
  );
}
