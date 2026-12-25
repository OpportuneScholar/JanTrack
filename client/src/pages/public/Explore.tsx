import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, BadgeCheck, Filter, MapPin, Search, X } from 'lucide-react';
import { buildQuery, get } from '../../lib/api';
import { formatDate, timeAgo } from '../../lib/format';
import type { Category, Complaint, Department } from '../../lib/types';
import { Alert, Badge, Button, Card, EmptyState, ErrorState, Field, Input, PageLoader, Pagination, PriorityBadge, Select, StatusBadge } from '../../components/ui';

const STATUS_OPTIONS = [
  'under_review',
  'assigned',
  'in_progress',
  'marked_resolved',
  'awaiting_verification',
  'citizen_verified',
  'reopened',
  'escalated',
];

export default function Explore() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [qInput, setQInput] = useState(searchParams.get('q') || '');
  const [categories, setCategories] = useState<Category[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const filters = {
    q: searchParams.get('q') || '',
    category: searchParams.get('category') || '',
    status: searchParams.get('status') || '',
    priority: searchParams.get('priority') || '',
    department: searchParams.get('department') || '',
    sort: searchParams.get('sort') || 'newest',
    page: Number(searchParams.get('page') || '1') || 1,
  };

  const setFilter = useCallback(
    (key: string, value: string) => {
      const next = new URLSearchParams(searchParams);
      if (value) next.set(key, value);
      else next.delete(key);
      if (key !== 'page') next.delete('page');
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  useEffect(() => {
    Promise.all([get('/meta/categories'), get('/meta/departments')])
      .then(([c, d]) => {
        setCategories(c.categories || []);
        setDepartments(d.departments || []);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    get(`/public/complaints${buildQuery({ ...filters, limit: 9 })}`)
      .then((d) => {
        if (alive) setData(d);
      })
      .catch((e: any) => {
        if (alive) setError(e.message || 'Could not load complaints.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams.toString()]);

  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    setFilter('q', qInput.trim());
  };

  const clearFilters = () => {
    setQInput('');
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  const hasFilters = Boolean(filters.q || filters.category || filters.status || filters.priority || filters.department || filters.sort !== 'newest');

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">Public complaint explorer</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy-900">Public complaints and repairs</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Browse complaints reported through JanTrack, see the responsible department, the evidence and the citizen
          verification result. Citizen details are masked. Demo seed records are labelled.
        </p>
      </div>

      <Card className="mt-6">
        <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
          <Filter className="h-4 w-4 text-slate-500" />
          <span className="text-sm font-semibold text-navy-900">Filters</span>
          {hasFilters && (
            <button onClick={clearFilters} className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline">
              <X className="h-3.5 w-3.5" /> Clear filters
            </button>
          )}
        </div>
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
          <form onSubmit={onSearch} className="sm:col-span-2 lg:col-span-2">
            <div className="flex gap-2">
              <Input
                aria-label="Search complaints"
                placeholder="Search title, complaint ID, area…"
                value={qInput}
                onChange={(e) => setQInput(e.target.value)}
              />
              <Button type="submit" variant="secondary" aria-label="Search">
                <Search className="h-4 w-4" />
              </Button>
            </div>
          </form>
          <Select aria-label="Filter by category" value={filters.category} onChange={(e) => setFilter('category', e.target.value)}>
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Select aria-label="Filter by status" value={filters.status} onChange={(e) => setFilter('status', e.target.value)}>
            <option value="">All statuses</option>
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase())}
              </option>
            ))}
          </Select>
          <Select aria-label="Filter by priority" value={filters.priority} onChange={(e) => setFilter('priority', e.target.value)}>
            <option value="">All priorities</option>
            <option value="high">High priority</option>
            <option value="medium">Medium priority</option>
            <option value="low">Low priority</option>
          </Select>
          <Select aria-label="Filter by department" value={filters.department} onChange={(e) => setFilter('department', e.target.value)}>
            <option value="">All departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-4 py-2.5 text-xs text-slate-500">
          <span>Demo seed records are included and marked with a "Demo record" badge.</span>
          <label className="inline-flex items-center gap-2">
            Sort:
            <Select
              aria-label="Sort order"
              className="!w-auto !py-1 text-xs"
              value={filters.sort}
              onChange={(e) => setFilter('sort', e.target.value)}
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </Select>
          </label>
        </div>
      </Card>

      <div className="mt-6">
        {loading ? (
          <PageLoader label="Loading public complaints…" />
        ) : error ? (
          <ErrorState message={error} onRetry={() => setFilter('page', String(filters.page))} />
        ) : !data || data.items.length === 0 ? (
          <Card>
            <EmptyState
              icon={Search}
              title="No complaints match these filters"
              description="Try a different search term, or clear the filters to see all public complaints."
              action={
                hasFilters ? (
                  <Button variant="secondary" onClick={clearFilters}>
                    Clear filters
                  </Button>
                ) : undefined
              }
            />
          </Card>
        ) : (
          <>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {data.items.map((c: Complaint) => (
                <Link key={c.id} to={`/explore/${c.id}`} className="group block">
                  <Card className="flex h-full flex-col overflow-hidden transition group-hover:border-brand-300 group-hover:shadow-lift">
                    {c.images?.length > 0 ? (
                      <div className="relative h-36 w-full bg-slate-100">
                        <img
                          src={c.images[c.images.length - 1].url}
                          alt={`Evidence for ${c.title}`}
                          className="h-full w-full object-cover"
                          loading="lazy"
                        />
                        <span className="absolute left-2.5 top-2.5 rounded-full bg-navy-950/75 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                          {c.images[c.images.length - 1].kind === 'after' ? 'After repair' : c.images[c.images.length - 1].kind === 'before' ? 'Reported photo' : 'Progress photo'}
                        </span>
                      </div>
                    ) : (
                      <div className="flex h-16 items-center gap-2 border-b border-slate-100 bg-slate-50 px-4 text-xs text-slate-500">
                        <MapPin className="h-3.5 w-3.5" /> {c.location?.area || c.location?.district || 'Location on record'}
                      </div>
                    )}
                    <div className="flex flex-1 flex-col p-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[11px] font-semibold text-brand-700">{c.complaintId}</span>
                        <StatusBadge status={c.status} />
                        <PriorityBadge priority={c.priority} />
                        {c.isDemo && <Badge className="bg-amber-50 text-amber-800 ring-amber-200">Demo record</Badge>}
                      </div>
                      <h2 className="mt-2 line-clamp-2 text-base font-semibold text-navy-900 group-hover:text-brand-800">{c.title}</h2>
                      <p className="mt-1 line-clamp-2 text-sm text-slate-600">{c.description}</p>
                      <div className="mt-3 space-y-1 text-xs text-slate-500">
                        <p className="flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">
                            {[c.location?.area, c.location?.pincode].filter(Boolean).join(' · ') || c.location?.district || 'Location on record'}
                          </span>
                        </p>
                        <p>
                          {c.department?.name || 'Department pending'} · Reported {timeAgo(c.createdAt)}
                        </p>
                      </div>
                      <div className="mt-auto flex items-center justify-between gap-2 pt-4">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                          <BadgeCheck className="h-3.5 w-3.5 text-brand-700" />
                          {c.verifiedCount}/{c.verificationRequired} verified
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700">
                          View record <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                        </span>
                      </div>
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
            <div className="mt-4">
              <Card>
                <Pagination page={data.page} pages={data.pages} total={data.total} onChange={(p) => setFilter('page', String(p))} />
              </Card>
            </div>
          </>
        )}
      </div>

      <Alert tone="info" className="mt-6">
        Figures and records on this page come from the JanTrack database and include labelled demonstration data. They
        are not official government records. Masked citizen names protect privacy. <Link to="/login" className="font-semibold underline">Log in</Link> to
        verify a repair, report a problem or track your own complaints.
      </Alert>
    </div>
  );
}
