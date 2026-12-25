import { FormEvent, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, ClipboardList, Search, X } from 'lucide-react';
import { buildQuery, get } from '../../lib/api';
import { deadlineInfo, timeAgo, STATUS_LABELS } from '../../lib/format';
import type { Category, Department, User } from '../../lib/types';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  PageHeader,
  PageLoader,
  Pagination,
  PriorityBadge,
  Select,
  StatusBadge,
} from '../../components/ui';

export default function AdminComplaints() {
  const [params, setParams] = useSearchParams();
  const [qInput, setQInput] = useState(params.get('q') || '');
  const [categories, setCategories] = useState<Category[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [officers, setOfficers] = useState<User[]>([]);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const filters = {
    q: params.get('q') || '',
    status: params.get('status') || '',
    priority: params.get('priority') || '',
    department: params.get('department') || '',
    category: params.get('category') || '',
    officer: params.get('officer') || '',
    overdue: params.get('overdue') || '',
    isDemo: params.get('isDemo') || '',
    page: Number(params.get('page') || '1') || 1,
  };

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');
    setParams(next, { replace: true });
  };

  useEffect(() => {
    Promise.all([get('/meta/categories'), get('/admin/departments'), get('/admin/users?role=officer&limit=100')])
      .then(([c, d, u]) => {
        setCategories(c.categories || []);
        setDepartments(d.departments || []);
        setOfficers(u.items || []);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    get(`/admin/complaints${buildQuery({ ...filters, limit: 12 })}`)
      .then((d) => alive && setData(d))
      .catch((e: any) => alive && setError(e.message || 'Could not load complaints.'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.toString()]);

  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    setFilter('q', qInput.trim());
  };

  const hasFilters = Boolean(Object.entries(filters).some(([k, v]) => k !== 'page' && v));
  const clear = () => {
    setQInput('');
    setParams(new URLSearchParams(), { replace: true });
  };

  return (
    <div>
      <PageHeader
        title="All complaints"
        description="Every complaint in JanTrack. Open a complaint to assign an officer, change its priority or move its status (valid transitions only)."
      />

      <Card>
        <div className="grid gap-3 p-4 md:grid-cols-3 lg:grid-cols-5">
          <form onSubmit={onSearch} className="flex gap-2 md:col-span-2">
            <Input aria-label="Search complaints" placeholder="Search title, ID, area, PIN…" value={qInput} onChange={(e) => setQInput(e.target.value)} />
            <Button type="submit" variant="secondary" aria-label="Search">
              <Search className="h-4 w-4" />
            </Button>
          </form>
          <Select aria-label="Status" value={filters.status} onChange={(e) => setFilter('status', e.target.value)}>
            <option value="">All statuses</option>
            {Object.entries(STATUS_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
          <Select aria-label="Priority" value={filters.priority} onChange={(e) => setFilter('priority', e.target.value)}>
            <option value="">All priorities</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </Select>
          <Select aria-label="Department" value={filters.department} onChange={(e) => setFilter('department', e.target.value)}>
            <option value="">All departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
          <Select aria-label="Category" value={filters.category} onChange={(e) => setFilter('category', e.target.value)}>
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Select aria-label="Officer" value={filters.officer} onChange={(e) => setFilter('officer', e.target.value)}>
            <option value="">Any officer</option>
            <option value="unassigned">Unassigned</option>
            {officers.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </Select>
          <Select aria-label="Record source" value={filters.isDemo} onChange={(e) => setFilter('isDemo', e.target.value)}>
            <option value="">Demo + live records</option>
            <option value="false">Live records only</option>
            <option value="true">Demo records only</option>
          </Select>
          <div className="flex items-center gap-4">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" className="h-4 w-4 rounded border-slate-300 text-brand-600" checked={filters.overdue === 'true'} onChange={(e) => setFilter('overdue', e.target.checked ? 'true' : '')} />
              Overdue only
            </label>
            {hasFilters && (
              <Button variant="ghost" size="sm" onClick={clear}>
                <X className="h-4 w-4" /> Clear
              </Button>
            )}
          </div>
        </div>
      </Card>

      <div className="mt-5">
        {loading ? (
          <PageLoader label="Loading complaints…" />
        ) : error ? (
          <ErrorState message={error} onRetry={() => setFilter('page', String(filters.page))} />
        ) : !data || data.items.length === 0 ? (
          <Card>
            <EmptyState
              icon={ClipboardList}
              title="No complaints match these filters"
              description="Try a different filter or clear the filters."
              action={hasFilters ? <Button variant="secondary" onClick={clear}>Clear filters</Button> : undefined}
            />
          </Card>
        ) : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="jt-table min-w-[1020px]">
                <thead>
                  <tr>
                    <th>Complaint</th>
                    <th>Citizen</th>
                    <th>Department / Officer</th>
                    <th>Status</th>
                    <th>Priority</th>
                    <th>Deadline</th>
                    <th>Created</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((c: any) => {
                    const dl = deadlineInfo(c.slaDueAt, c.status);
                    return (
                      <tr key={c.id}>
                        <td className="max-w-[300px]">
                          <Link to={`/app/complaints/${c.id}`} className="font-semibold text-navy-900 hover:text-brand-700">
                            {c.title}
                          </Link>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                            <span className="font-mono font-semibold text-brand-700">{c.complaintId}</span>
                            <span>· {c.category}</span>
                            {c.isDemo && <Badge className="bg-amber-50 text-amber-800 ring-amber-200">Demo</Badge>}
                          </div>
                        </td>
                        <td className="text-sm text-slate-600">{c.citizenName}</td>
                        <td className="text-sm text-slate-600">
                          {c.department}
                          <div className="text-xs text-slate-500">{c.officer?.name || <span className="text-amber-700">Unassigned</span>}</div>
                        </td>
                        <td>
                          <StatusBadge status={c.status} />
                          {c.reopenCount > 0 && <div className="mt-1 text-[11px] text-orange-700">Reopened {c.reopenCount}×</div>}
                        </td>
                        <td>
                          <PriorityBadge priority={c.priority} />
                        </td>
                        <td>
                          <span className={`text-xs font-medium ${dl.tone === 'overdue' ? 'text-rose-700' : dl.tone === 'soon' ? 'text-amber-700' : 'text-slate-600'}`}>
                            {dl.text}
                          </span>
                        </td>
                        <td className="whitespace-nowrap text-xs text-slate-500">{timeAgo(c.createdAt)}</td>
                        <td className="text-right">
                          <Link to={`/app/complaints/${c.id}`}>
                            <Button variant="secondary" size="sm">
                              Manage <ArrowRight className="h-3.5 w-3.5" />
                            </Button>
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination page={data.page} pages={data.pages} total={data.total} onChange={(p) => setFilter('page', String(p))} />
          </Card>
        )}
      </div>
    </div>
  );
}
