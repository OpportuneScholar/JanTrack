import { FormEvent, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, ClipboardList, Search, X } from 'lucide-react';
import { buildQuery, get } from '../../lib/api';
import { deadlineInfo, timeAgo, STATUS_LABELS } from '../../lib/format';
import type { Category, Complaint } from '../../lib/types';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Input,
  PageHeader,
  PageLoader,
  Pagination,
  PriorityBadge,
  Select,
  StatusBadge,
} from '../../components/ui';

export default function OfficerComplaints() {
  const [params, setParams] = useSearchParams();
  const [categories, setCategories] = useState<Category[]>([]);
  const [qInput, setQInput] = useState(params.get('q') || '');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const filters = {
    status: params.get('status') || '',
    priority: params.get('priority') || '',
    category: params.get('category') || '',
    overdue: params.get('overdue') || '',
    mine: params.get('mine') || '',
    from: params.get('from') || '',
    to: params.get('to') || '',
    q: params.get('q') || '',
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
    get('/meta/categories')
      .then((d) => setCategories(d.categories || []))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    get(`/officer/complaints${buildQuery({ ...filters, limit: 10 })}`)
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

  const hasFilters = Boolean(filters.status || filters.priority || filters.category || filters.overdue || filters.mine || filters.from || filters.to || filters.q);
  const clear = () => {
    setQInput('');
    setParams(new URLSearchParams(), { replace: true });
  };

  return (
    <div>
      <PageHeader
        title="Assigned complaints"
        description="All complaints routed to your department. You can only open and update complaints in your own department."
      />

      <Card>
        <div className="grid gap-3 p-4 md:grid-cols-2 lg:grid-cols-4">
          <form onSubmit={onSearch} className="flex gap-2 md:col-span-2">
            <Input
              aria-label="Search complaints"
              placeholder="Search title, complaint ID, area, PIN…"
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
            />
            <Button type="submit" variant="secondary" aria-label="Search">
              <Search className="h-4 w-4" />
            </Button>
          </form>
          <Select aria-label="Filter by status" value={filters.status} onChange={(e) => setFilter('status', e.target.value)}>
            <option value="">All statuses</option>
            {Object.entries(STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          <Select aria-label="Filter by priority" value={filters.priority} onChange={(e) => setFilter('priority', e.target.value)}>
            <option value="">All priorities</option>
            <option value="high">High priority</option>
            <option value="medium">Medium priority</option>
            <option value="low">Low priority</option>
          </Select>
          <Select aria-label="Filter by category" value={filters.category} onChange={(e) => setFilter('category', e.target.value)}>
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Field label="Created from" htmlFor="off-from" className="!mb-0">
            <Input id="off-from" type="date" value={filters.from} onChange={(e) => setFilter('from', e.target.value)} />
          </Field>
          <Field label="Created to" htmlFor="off-to" className="!mb-0">
            <Input id="off-to" type="date" value={filters.to} onChange={(e) => setFilter('to', e.target.value)} />
          </Field>
          <div className="flex flex-wrap items-end gap-4 md:col-span-2 lg:justify-end">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-600/30" checked={filters.mine === 'true'} onChange={(e) => setFilter('mine', e.target.checked ? 'true' : '')} />
              Only my complaints
            </label>
            <label className="inline-flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-600/30" checked={filters.overdue === 'true'} onChange={(e) => setFilter('overdue', e.target.checked ? 'true' : '')} />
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
              title={hasFilters ? 'No complaints match these filters' : 'No complaints in your department yet'}
              description={hasFilters ? 'Try a wider date range or clear the filters.' : 'New complaints routed to your department will appear here.'}
              action={hasFilters ? <Button variant="secondary" onClick={clear}>Clear filters</Button> : undefined}
            />
          </Card>
        ) : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="jt-table min-w-[920px]">
                <thead>
                  <tr>
                    <th>Complaint</th>
                    <th>Status</th>
                    <th>Priority</th>
                    <th>Officer</th>
                    <th>Deadline</th>
                    <th>Citizen verification</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((c: Complaint) => {
                    const dl = deadlineInfo(c.slaDueAt, c.status);
                    return (
                      <tr key={c.id}>
                        <td className="max-w-[300px]">
                          <Link to={`/app/complaints/${c.id}`} className="font-semibold text-navy-900 hover:text-brand-700">
                            {c.title}
                          </Link>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                            <span className="font-mono font-semibold text-brand-700">{c.complaintId}</span>
                            <span>· {c.category?.name || '—'}</span>
                            {c.location?.area && <span>· {c.location.area}</span>}
                            {c.isDemo && <Badge className="bg-amber-50 text-amber-800 ring-amber-200">Demo</Badge>}
                          </div>
                        </td>
                        <td>
                          <StatusBadge status={c.status} />
                        </td>
                        <td>
                          <PriorityBadge priority={c.priority} />
                        </td>
                        <td className="text-sm text-slate-600">{c.officer?.name || <span className="text-amber-700">Unassigned</span>}</td>
                        <td>
                          <span className={`text-xs font-medium ${dl.tone === 'overdue' ? 'text-rose-700' : dl.tone === 'soon' ? 'text-amber-700' : 'text-slate-600'}`}>
                            {dl.text}
                          </span>
                          <div className="text-[11px] text-slate-400">
                            {c.status === 'under_review' || c.status === 'assigned' || c.status === 'in_progress' ? `created ${timeAgo(c.createdAt)}` : timeAgo(c.createdAt)}
                          </div>
                        </td>
                        <td>
                          <span className="text-xs text-slate-600">
                            {c.verifiedCount}/{c.verificationRequired} verified
                          </span>
                          {c.reopenCount > 0 && <div className="text-[11px] text-orange-700">Reopened {c.reopenCount}×</div>}
                        </td>
                        <td className="text-right">
                          <Link to={`/app/complaints/${c.id}`}>
                            <Button variant="secondary" size="sm">
                              Open <ArrowRight className="h-3.5 w-3.5" />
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
