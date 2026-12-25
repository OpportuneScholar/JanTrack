import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { buildQuery, get, patch } from '../../lib/api';
import { useToast } from '../../lib/toast';
import { formatDateTime, statusLabel, timeAgo } from '../../lib/format';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  PageLoader,
  Pagination,
  Select,
  Textarea,
} from '../../components/ui';

const STATUS_STYLE: Record<string, string> = {
  pending: 'bg-amber-50 text-amber-800 ring-amber-200',
  accepted: 'bg-brand-50 text-brand-800 ring-brand-200',
  rejected: 'bg-slate-100 text-slate-700 ring-slate-200',
};

function EscalationCard({ item, onDone }: { item: any; onDone: () => void }) {
  const toast = useToast();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'accepted' | 'rejected' | null>(null);
  const [error, setError] = useState('');

  const decide = async (decision: 'accepted' | 'rejected') => {
    setError('');
    if (note.trim().length < 3) {
      setError('Add a short note that explains your decision before you continue.');
      return;
    }
    setBusy(decision);
    try {
      const data = await patch(`/admin/escalations/${item.id}`, { decision, note: note.trim() });
      toast.success(
        decision === 'accepted'
          ? 'Escalation accepted. The complaint was reopened for the department.'
          : 'Escalation rejected. The complaint returned to its previous status.'
      );
      void data;
      onDone();
    } catch (err: any) {
      setError(err?.message || 'Could not record the escalation decision.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge className={STATUS_STYLE[item.status]}>{item.status}</Badge>
            {item.complaint?.isDemo && <Badge className="bg-amber-50 text-amber-800 ring-amber-200">Demo record</Badge>}
            <span className="text-xs text-slate-400">Requested {timeAgo(item.createdAt)}</span>
          </div>
          {item.complaint ? (
            <Link to={`/app/complaints/${item.complaint.id}`} className="mt-2 block text-base font-semibold text-navy-900 hover:text-brand-700">
              {item.complaint.complaintId} · {item.complaint.title}
            </Link>
          ) : (
            <p className="mt-2 font-semibold text-navy-900">Complaint unavailable</p>
          )}
          <p className="mt-1 text-xs text-slate-500">
            Requested by {item.requestedBy?.name || 'Citizen'}
            {item.requestedBy?.email ? ` (${item.requestedBy.email})` : ''} · Previous status:{' '}
            <span className="font-medium text-navy-800">{statusLabel(item.previousStatus)}</span>
            {item.complaint ? ` · Current status: ${statusLabel(item.complaint.status)}` : ''}
          </p>
        </div>
      </div>

      <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Reason given by the citizen</p>
        <p className="mt-1 text-sm leading-relaxed text-navy-900">{item.reason}</p>
      </div>

      {item.status === 'pending' ? (
        <div className="mt-4 space-y-3">
          <Textarea
            aria-label="Decision note"
            rows={2}
            placeholder="Decision note: explain what you checked and why you accept or reject the escalation."
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          {error && <Alert tone="error">{error}</Alert>}
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => decide('accepted')} loading={busy === 'accepted'} disabled={busy !== null}>
              Accept escalation &amp; reopen complaint
            </Button>
            <Button variant="secondary" onClick={() => decide('rejected')} loading={busy === 'rejected'} disabled={busy !== null}>
              Reject escalation (return to previous status)
            </Button>
          </div>
          <p className="text-xs leading-relaxed text-slate-500">
            Accepting moves the complaint to Reopened so the department must act. Rejecting returns the complaint to "
            {statusLabel(item.previousStatus)}". The citizen and the department officers are notified.
          </p>
        </div>
      ) : (
        <div className="mt-4 rounded-lg border border-slate-200 p-4 text-sm">
          <p className="font-semibold text-navy-900">
            Decision: {item.status === 'accepted' ? 'Escalation accepted' : 'Escalation rejected'}
          </p>
          <p className="mt-1 whitespace-pre-line text-slate-700">{item.decisionNote}</p>
          <p className="mt-2 text-xs text-slate-500">
            Decided by {item.decidedByName || 'administrator'} on {formatDateTime(item.decidedAt)}
          </p>
        </div>
      )}
    </Card>
  );
}

export default function AdminEscalations() {
  const [status, setStatus] = useState('pending');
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
    get(`/admin/escalations${buildQuery({ status, page, limit: 8 })}`)
      .then((d) => alive && setData(d))
      .catch((e: any) => alive && setError(e.message || 'Could not load escalations.'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [status, page, reloadKey]);

  return (
    <div>
      <PageHeader
        eyebrow="Accountability"
        title="Escalation management"
        description="Citizens can request escalation when a complaint is delayed or a rejected repair is still not fixed. Review each request and record a decision."
        actions={data ? <Badge className="bg-amber-50 text-amber-800 ring-amber-200">{data.pendingCount} pending</Badge> : undefined}
      />

      <Alert tone="info" className="mb-5">
        Accepting an escalation moves the complaint to <strong>Reopened</strong> and notifies the department. Rejecting
        it returns the complaint to the status it had before the escalation. Both actions notify the citizen. Every
        decision is recorded in the audit log.
      </Alert>

      <Card className="mb-5">
        <div className="flex flex-wrap items-center gap-3 p-4">
          <label className="text-sm font-medium text-slate-700" htmlFor="esc-filter">
            Show
          </label>
          <Select
            id="esc-filter"
            className="!w-56"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All escalations</option>
            <option value="pending">Pending decisions</option>
            <option value="accepted">Accepted</option>
            <option value="rejected">Rejected</option>
          </Select>
          <span className="ml-auto text-xs text-slate-500">{data ? `${data.total} escalation${data.total === 1 ? '' : 's'}` : ''}</span>
        </div>
      </Card>

      {loading ? (
        <PageLoader label="Loading escalations…" />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : !data || data.items.length === 0 ? (
        <Card>
          <EmptyState
            icon={ShieldAlert}
            title={status === 'pending' ? 'No pending escalations' : 'No escalations match this filter'}
            description="Escalation requests from citizens appear here for administrator review."
          />
        </Card>
      ) : (
        <>
          <div className="space-y-5">
            {data.items.map((item: any) => (
              <EscalationCard key={item.id} item={item} onDone={reload} />
            ))}
          </div>
          <div className="mt-4">
            <Card>
              <Pagination page={data.page} pages={data.pages} total={data.total} onChange={setPage} />
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
