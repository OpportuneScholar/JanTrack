import { FormEvent, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, ClipboardList, Search, X } from 'lucide-react';
import { buildQuery, get } from '../../lib/api';
import { deadlineInfo, timeAgo, STATUS_LABELS } from '../../lib/format';
import type { Complaint } from '../../lib/types';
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

export default function FrontlineComplaints() {
  const [params, setParams] = useSearchParams();
  const [qInput, setQInput] = useState(params.get('q') || '');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const filters = {
    status: params.get('status') || '',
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
    let alive = true;
    setLoading(true);
    setError('');
    get(`/frontline/complaints${buildQuery({ ...filters, limit: 10 })}`)
      .then((d) => alive && setData(d))
      .catch((e: any) => alive && setError(e.message || 'Could not load your assignments.'))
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

  const hasFilters = Boolean(filters.status || filters.q);
  const clear = () => {
    setQInput('');
    setParams(new URLSearchParams(), { replace: true });
  };

  return (
    <div>
      <PageHeader
        title="My field assignments"
        description="Complaints assigned to you by the responsible officer. You can only view and update complaints assigned to you."
      />

      <Card>
        <div className="grid gap-3 p-4 md:grid-cols-3">
          <form onSubmit={onSearch} className="flex gap-2 md:col-span-2">
            <Input
              aria-label="Search assignments"
              placeholder="Search title, complaint ID or area…"
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
            />
            <Button type="submit" variant="secondary" aria-label="Search">
              <Search className="h-4 w-4" />
            </Button>
          </form>
          <div className="flex gap-2">
            <Select aria-label="Filter by status" value={filters.status} onChange={(e) => setFilter('status', e.target.value)}>
              <option value="">All statuses</option>
              {Object.entries(STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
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
          <PageLoader label="Loading assignments…" />
        ) : error ? (
          <ErrorState message={error} onRetry={() => setFilter('page', String(filters.page))} />
        ) : !data || data.items.length === 0 ? (
          <Card>
            <EmptyState
              icon={ClipboardList}
              title={hasFilters ? 'No assignments match these filters' : 'No complaints assigned to you yet'}
              description={hasFilters ? 'Try a different status or clear the filters.' : 'Your officer can assign field work to you from a complaint.'}
              action={hasFilters ? <Button variant="secondary" onClick={clear}>Clear filters</Button> : undefined}
            />
          </Card>
        ) : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="jt-table min-w-[760px]">
                <thead>
                  <tr>
                    <th>Complaint</th>
                    <th>Status</th>
                    <th>Priority</th>
                    <th>Location</th>
                    <th>Deadline</th>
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
                            {c.isDemo && <Badge className="bg-amber-50 text-amber-800 ring-amber-200">Demo</Badge>}
                            {c.frontlineCompletionAt && (
                              <Badge className="bg-violet-50 text-violet-800 ring-violet-200">Sent for officer review</Badge>
                            )}
                          </div>
                        </td>
                        <td><StatusBadge status={c.status} /></td>
                        <td><PriorityBadge priority={c.priority} /></td>
                        <td className="text-sm text-slate-600">
                          {[c.location?.area, c.location?.pincode].filter(Boolean).join(' · ') || '—'}
                        </td>
                        <td>
                          <span className={`text-xs font-medium ${dl.tone === 'overdue' ? 'text-rose-700' : dl.tone === 'soon' ? 'text-amber-700' : 'text-slate-600'}`}>
                            {dl.text}
                          </span>
                          <div className="text-[11px] text-slate-400">created {timeAgo(c.createdAt)}</div>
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
