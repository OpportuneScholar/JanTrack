import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileWarning, Info } from 'lucide-react';
import { buildQuery, get, patch } from '../../lib/api';
import { useToast } from '../../lib/toast';
import { formatDateTime, timeAgo } from '../../lib/format';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  PageHeader,
  PageLoader,
  Pagination,
  Select,
  StatCard,
  StatusBadge,
  Textarea,
} from '../../components/ui';

const RISK_STYLE: Record<string, string> = {
  high: 'bg-rose-100 text-rose-800 ring-rose-200',
  medium: 'bg-amber-100 text-amber-800 ring-amber-200',
  low: 'bg-slate-100 text-slate-700 ring-slate-200',
};

const REVIEW_LABEL: Record<string, string> = {
  pending: 'Pending review',
  under_review: 'Under review',
  dismissed: 'Dismissed',
  confirmed: 'Confirmed — action needed',
};

const REVIEW_STYLE: Record<string, string> = {
  pending: 'bg-amber-50 text-amber-800 ring-amber-200',
  under_review: 'bg-sky-50 text-sky-800 ring-sky-200',
  dismissed: 'bg-slate-100 text-slate-700 ring-slate-200',
  confirmed: 'bg-rose-50 text-rose-800 ring-rose-200',
};

function FlagCard({ flag, onReviewed }: { flag: any; onReviewed: () => void }) {
  const toast = useToast();
  const [status, setStatus] = useState<'under_review' | 'dismissed' | 'confirmed'>(
    flag.status === 'pending' ? 'under_review' : flag.status
  );
  const [note, setNote] = useState(flag.reviewNote || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    setError('');
    if (note.trim().length < 3) {
      setError('Add a short note that explains your decision.');
      return;
    }
    setBusy(true);
    try {
      const data = await patch(`/admin/suspicious/${flag.id}`, { status, reviewNote: note.trim() });
      toast.success(data.message);
      onReviewed();
    } catch (err: any) {
      setError(err?.message || 'Could not save the review.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge className={RISK_STYLE[flag.riskLevel]}>{flag.riskLevel} risk</Badge>
            <Badge className={REVIEW_STYLE[flag.status]}>{REVIEW_LABEL[flag.status] || flag.status}</Badge>
            <Badge className="bg-slate-100 text-slate-700 ring-slate-200">Indicator score {flag.score}</Badge>
            {flag.complaint?.isDemo && <Badge className="bg-amber-50 text-amber-800 ring-amber-200">Demo record</Badge>}
            <span className="text-xs text-slate-400">
              Round {flag.round} · flagged {timeAgo(flag.createdAt)}
            </span>
          </div>
          {flag.complaint ? (
            <Link to={`/app/complaints/${flag.complaint.id}`} className="mt-2 block text-base font-semibold text-navy-900 hover:text-brand-700">
              {flag.complaint.complaintId} · {flag.complaint.title}
            </Link>
          ) : (
            <p className="mt-2 font-semibold text-navy-900">Complaint unavailable</p>
          )}
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            {flag.complaint && <StatusBadge status={flag.complaint.status} />}
            <span>
              Officer: {flag.officer ? `${flag.officer.name} (${flag.officer.email})` : 'Unassigned'}
            </span>
          </div>
        </div>
      </div>

      <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50/60 p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">Detected indicators</p>
        <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-slate-700">
          {flag.reasons.map((r: string, i: number) => (
            <li key={i}>{r}</li>
          ))}
        </ul>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-[200px_1fr_auto] sm:items-end">
        <Field label="Review decision" htmlFor={`status-${flag.id}`}>
          <Select id={`status-${flag.id}`} value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            <option value="under_review">Under review</option>
            <option value="dismissed">Dismiss (no issue found)</option>
            <option value="confirmed">Confirmed — action needed</option>
          </Select>
        </Field>
        <Field label="Investigation note" htmlFor={`note-${flag.id}`} error={error}>
          <Textarea id={`note-${flag.id}`} rows={2} placeholder="What did you check? What is your decision based on?" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <Button onClick={save} loading={busy}>
          Save review
        </Button>
      </div>

      {flag.status !== 'pending' && (
        <p className="mt-3 text-xs text-slate-500">
          Last reviewed by {flag.reviewedByName || 'administrator'} on {formatDateTime(flag.reviewedAt)}.
        </p>
      )}
    </Card>
  );
}

export default function AdminSuspicious() {
  const [status, setStatus] = useState('');
  const [risk, setRisk] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    get(`/admin/suspicious${buildQuery({ status, risk, page, limit: 8 })}`)
      .then((d) => alive && setData(d))
      .catch((e: any) => alive && setError(e.message || 'Could not load review flags.'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [status, risk, page, reloadKey]);

  return (
    <div>
      <PageHeader
        eyebrow="Accountability"
        title="Suspicious closure review"
        description="Closures that look unusual are flagged for human review. Investigate each flag and record your decision."
      />

      <Alert tone="warning" className="mb-5" icon={Info} title="Important: these are indicators, not proof">
        A flag means JanTrack detected one or more unusual patterns: a very fast closure, a missing after-repair photo,
        a missing or unclear resolution note, repeated reopening, or several flags for the same officer. A flag is not a
        finding of corruption or misconduct. Review the complaint, the evidence, the history and the officer's response
        before you record a decision. Your decision and note are stored in the audit log.
      </Alert>

      {data && (
        <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatCard label="Pending review" value={data.statusCounts.pending} icon={FileWarning} tone="amber" />
          <StatCard label="Under review" value={data.statusCounts.under_review} icon={FileWarning} tone="sky" />
          <StatCard label="Dismissed" value={data.statusCounts.dismissed} icon={FileWarning} tone="slate" />
          <StatCard label="Confirmed — action needed" value={data.statusCounts.confirmed} icon={FileWarning} tone="rose" />
        </div>
      )}

      <Card className="mb-5">
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <Select
            aria-label="Filter by review status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All review statuses</option>
            <option value="pending">Pending review</option>
            <option value="under_review">Under review</option>
            <option value="dismissed">Dismissed</option>
            <option value="confirmed">Confirmed — action needed</option>
          </Select>
          <Select
            aria-label="Filter by risk level"
            value={risk}
            onChange={(e) => {
              setRisk(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All risk levels</option>
            <option value="high">High risk</option>
            <option value="medium">Medium risk</option>
            <option value="low">Low risk</option>
          </Select>
          <div className="text-xs text-slate-500 sm:col-span-2 lg:flex lg:items-center lg:justify-end">
            {data ? `Showing ${data.items.length} of ${data.total} flag${data.total === 1 ? '' : 's'}` : ''}
          </div>
        </div>
      </Card>

      {loading ? (
        <PageLoader label="Loading review flags…" />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : !data || data.items.length === 0 ? (
        <Card>
          <EmptyState
            icon={FileWarning}
            title="No closure review flags match these filters"
            description="When an officer submits a resolved complaint for verification, JanTrack checks it for unusual patterns. Flags appear here for review."
          />
        </Card>
      ) : (
        <>
          <div className="space-y-5">
            {data.items.map((flag: any) => (
              <FlagCard key={flag.id} flag={flag} onReviewed={reload} />
            ))}
          </div>
          <div className="mt-4">
            <Card>
              <Pagination page={data.page} pages={data.pages} total={data.total} onChange={setPage} />
            </Card>
          </div>
        </>
      )}

      <div className="mt-6 rounded-lg border border-slate-200 bg-white px-4 py-3 text-xs leading-relaxed text-slate-500">
        Detection rules (configurable in <Link to="/app/admin/settings" className="jt-link">System Settings</Link>): closure within
        the fast-resolution threshold, no after-repair photograph, resolution note missing or under 10 characters,
        complaint reopened at or above the threshold, and three or more existing flags for the same officer in 30 days.
        One flag is created per complaint per verification round.
      </div>
    </div>
  );
}
