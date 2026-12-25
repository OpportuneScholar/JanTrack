import { FormEvent, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, ClipboardList, PlusCircle, Search, X } from 'lucide-react';
import { buildQuery, get } from '../../lib/api';
import { deadlineInfo, timeAgo, STATUS_LABELS } from '../../lib/format';
import type { Category, Complaint } from '../../lib/types';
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

export default function MyComplaints() {
  const [params, setParams] = useSearchParams();
  const [categories, setCategories] = useState<Category[]>([]);
  const [qInput, setQInput] = useState(params.get('q') || '');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const filters = {
    status: params.get('status') || '',
    category: params.get('category') || '',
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
    get(`/complaints/mine${buildQuery({ ...filters, limit: 8 })}`)
      .then((d) => alive && setData(d))
      .catch((e: any) => alive && setError(e.message || 'Could not load your complaints.'))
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

  const hasFilters = Boolean(filters.status || filters.category || filters.q);
  const clear = () => {
    setQInput('');
    setParams(new URLSearchParams(), { replace: true });
  };

  return (
    <div>
      <PageHeader
        title="My complaints"
        description="Every complaint you reported, with its current status, deadline and citizen verification progress."
        actions={
          <Link to="/app/citizen/submit">
            <Button>
              <PlusCircle className="h-4 w-4" /> Report a problem
            </Button>
          </Link>
        }
      />

      <Card>
        <div className="grid gap-3 p-4 md:grid-cols-[1fr_200px_200px_auto]">
          <form onSubmit={onSearch} className="flex gap-2">
            <Input
              aria-label="Search my complaints"
              placeholder="Search title or complaint ID…"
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
          <Select aria-label="Filter by category" value={filters.category} onChange={(e) => setFilter('category', e.target.value)}>
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          {hasFilters ? (
            <Button variant="ghost" onClick={clear}>
              <X className="h-4 w-4" /> Clear
            </Button>
          ) : (
            <span />
          )}
        </div>
      </Card>

      <div className="mt-5">
        {loading ? (
          <PageLoader label="Loading your complaints…" />
        ) : error ? (
          <ErrorState message={error} onRetry={() => setFilter('page', String(filters.page))} />
        ) : !data || data.items.length === 0 ? (
          <Card>
            <EmptyState
              icon={ClipboardList}
              title={hasFilters ? 'No complaints match these filters' : 'You have not reported any complaints yet'}
              description={
                hasFilters
                  ? 'Try another status or search term, or clear the filters.'
                  : 'Report a pothole, garbage pile, streetlight problem or any other public issue with a photo and location.'
              }
              action={
                hasFilters ? (
                  <Button variant="secondary" onClick={clear}>
                    Clear filters
                  </Button>
                ) : (
                  <Link to="/app/citizen/submit">
                    <Button>
                      <PlusCircle className="h-4 w-4" /> Report a problem
                    </Button>
                  </Link>
                )
              }
            />
          </Card>
        ) : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="jt-table min-w-[840px]">
                <thead>
                  <tr>
                    <th>Complaint</th>
                    <th>Department</th>
                    <th>Status</th>
                    <th>Priority</th>
                    <th>Deadline</th>
                    <th>Verification</th>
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
                            {c.isDemo && <Badge className="bg-amber-50 text-amber-800 ring-amber-200">Demo</Badge>}
                          </div>
                        </td>
                        <td className="text-sm text-slate-600">{c.department?.name || 'Pending'}</td>
                        <td>
                          <StatusBadge status={c.status} />
                        </td>
                        <td>
                          <PriorityBadge priority={c.priority} />
                        </td>
                        <td>
                          <span
                            className={`text-xs font-medium ${
                              dl.tone === 'overdue' ? 'text-rose-700' : dl.tone === 'soon' ? 'text-amber-700' : 'text-slate-600'
                            }`}
                          >
                            {dl.text}
                          </span>
                          <div className="text-[11px] text-slate-400">{timeAgo(c.createdAt)}</div>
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
                              View <ArrowRight className="h-3.5 w-3.5" />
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
