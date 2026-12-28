import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, CheckCircle2, ClipboardList, Clock } from 'lucide-react';
import { get } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { greeting, timeAgo } from '../../lib/format';
import type { Complaint } from '../../lib/types';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  PageLoader,
  PriorityBadge,
  StatCard,
  StatusBadge,
} from '../../components/ui';

export default function FrontlineDashboard() {
  const { user } = useAuth();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = () => {
    setLoading(true);
    setError('');
    get('/frontline/dashboard')
      .then((d) => setData(d))
      .catch((e: any) => setError(e.message || 'Could not load your field dashboard.'))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  if (loading) return <PageLoader label="Loading field dashboard…" />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  const c = data.counts || {};
  const items: Complaint[] = data.items || [];

  return (
    <div>
      <PageHeader
        eyebrow={data.department ? `${data.department.name} · ${data.department.code}` : 'Frontline workspace'}
        title={`${greeting()}, ${user?.name}`}
        description="Complaints assigned to you by the responsible officer. Post field progress, upload before/after evidence and send a completion update for officer review."
        actions={
          <Link to="/app/frontline/complaints">
            <Button>
              <ClipboardList className="h-4 w-4" /> My Assignments
            </Button>
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Assigned to me" value={c.assigned ?? 0} icon={ClipboardList} tone="brand" />
        <StatCard label="Work in progress" value={c.inProgress ?? 0} icon={Clock} tone="sky" />
        <StatCard label="Sent for officer review" value={c.awaitingOfficer ?? 0} icon={CheckCircle2} tone="violet" />
        <StatCard label="Overdue" value={c.overdue ?? 0} icon={AlertTriangle} tone={c.overdue ? 'rose' : 'slate'} />
      </div>

      <Card className="mt-6">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-semibold text-navy-900">Recent field assignments</h2>
          <Link to="/app/frontline/complaints" className="text-sm font-medium text-brand-700 hover:underline">
            View all
          </Link>
        </div>
        {items.length === 0 ? (
          <EmptyState
            icon={ClipboardList}
            title="No complaints assigned yet"
            description="When an officer assigns field work to you, the complaint will appear here."
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-brand-700">{item.complaintId}</span>
                    <StatusBadge status={item.status} />
                    <PriorityBadge priority={item.priority} />
                    {item.isDemo && <Badge className="bg-amber-50 text-amber-800 ring-amber-200">Demo</Badge>}
                    {item.frontlineCompletionAt && (
                      <Badge className="bg-violet-50 text-violet-800 ring-violet-200">Sent for officer review</Badge>
                    )}
                  </div>
                  <Link to={`/app/complaints/${item.id}`} className="mt-1 block truncate text-sm font-semibold text-navy-900 hover:text-brand-700">
                    {item.title}
                  </Link>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {item.location?.area || item.location?.district || 'Location not set'} · updated {timeAgo(item.updatedAt)}
                  </p>
                </div>
                <Link to={`/app/complaints/${item.id}`}>
                  <Button variant="secondary" size="sm">
                    Open <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
