import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Save, Timer } from 'lucide-react';
import { get, patch } from '../../lib/api';
import { useToast } from '../../lib/toast';
import type { Department } from '../../lib/types';
import { Alert, Badge, Button, Card, CardHeader, ErrorState, Input, PageHeader, PageLoader } from '../../components/ui';

function SlaRow({ dept, onSaved }: { dept: Department; onSaved: () => void }) {
  const toast = useToast();
  const [high, setHigh] = useState(String(dept.slaHours.high));
  const [medium, setMedium] = useState(String(dept.slaHours.medium));
  const [low, setLow] = useState(String(dept.slaHours.low));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const dirty =
    high !== String(dept.slaHours.high) || medium !== String(dept.slaHours.medium) || low !== String(dept.slaHours.low);

  const save = async () => {
    setError('');
    const payload = { slaHours: { high: Number(high), medium: Number(medium), low: Number(low) } };
    if ([payload.slaHours.high, payload.slaHours.medium, payload.slaHours.low].some((n) => !Number.isFinite(n) || n < 1 || n > 8760)) {
      setError('SLA hours must be whole numbers between 1 and 8760.');
      return;
    }
    setBusy(true);
    try {
      await patch(`/admin/departments/${dept.id}`, payload);
      toast.success(`SLA deadlines updated for ${dept.name}.`);
      onSaved();
    } catch (err: any) {
      setError(err?.message || 'Could not save SLA deadlines.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <tr>
      <td>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-navy-900">{dept.name}</span>
          <Badge className="bg-slate-100 text-slate-700 ring-slate-200">{dept.code}</Badge>
          {dept.isActive === false && <Badge className="bg-rose-50 text-rose-800 ring-rose-200">Inactive</Badge>}
        </div>
        {error && <p className="mt-1 text-xs font-medium text-rose-600">{error}</p>}
      </td>
      <td>
        <Input aria-label={`${dept.name} high priority hours`} type="number" min={1} max={8760} className="!w-24" value={high} onChange={(e) => setHigh(e.target.value)} />
      </td>
      <td>
        <Input aria-label={`${dept.name} medium priority hours`} type="number" min={1} max={8760} className="!w-24" value={medium} onChange={(e) => setMedium(e.target.value)} />
      </td>
      <td>
        <Input aria-label={`${dept.name} low priority hours`} type="number" min={1} max={8760} className="!w-24" value={low} onChange={(e) => setLow(e.target.value)} />
      </td>
      <td className="text-right">
        <Button size="sm" onClick={save} loading={busy} disabled={!dirty}>
          <Save className="h-3.5 w-3.5" /> Save
        </Button>
      </td>
    </tr>
  );
}

export default function AdminSla() {
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    get('/admin/departments')
      .then((d) => setDepartments(d.departments || []))
      .catch((e: any) => setError(e.message || 'Could not load departments.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load, reloadKey]);

  return (
    <div>
      <PageHeader
        eyebrow="SLA management"
        title="SLA deadlines"
        description="Every complaint gets a deadline when it is submitted: creation time + the SLA hours for its priority. Change the hours here."
      />

      <Alert tone="info" className="mb-5" icon={Timer}>
        A category can override these hours on the <Link to="/app/admin/categories" className="font-semibold underline">Categories</Link> page.
        Changes apply to new complaints only. Existing complaints keep the deadline they already have. Overdue
        complaints are excluded once they are submitted for citizen verification.
      </Alert>

      {loading ? (
        <PageLoader label="Loading SLA configuration…" />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <Card className="overflow-hidden">
          <CardHeader title="Department SLA hours" description="Hours to deadline by complaint priority" icon={Timer} />
          <div className="overflow-x-auto">
            <table className="jt-table min-w-[760px]">
              <thead>
                <tr>
                  <th>Department</th>
                  <th>High priority (hours)</th>
                  <th>Medium priority (hours)</th>
                  <th>Low priority (hours)</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {departments.map((d) => (
                  <SlaRow key={d.id} dept={d} onSaved={() => setReloadKey((k) => k + 1)} />
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <div className="mt-6 grid gap-4 md:grid-cols-3">
        <Card className="p-4">
          <p className="text-sm font-semibold text-navy-900">Overdue</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            A complaint is overdue when its SLA deadline has passed and it is still with the department (Under Review,
            Assigned, In Progress, Marked Resolved, Reopened or Escalated).
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-sm font-semibold text-navy-900">Alerts</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            Officers get a notification 24 hours before the deadline and when a complaint becomes overdue. Administrators
            get an alert when a high priority complaint is more than 24 hours overdue.
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-sm font-semibold text-navy-900">Review thresholds</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            The fast-closure threshold and other suspicious closure rules are configured in{' '}
            <Link to="/app/admin/settings" className="jt-link">
              System Settings
            </Link>
            .
          </p>
        </Card>
      </div>
    </div>
  );
}
