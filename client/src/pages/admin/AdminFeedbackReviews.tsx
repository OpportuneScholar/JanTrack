import { FormEvent, useCallback, useEffect, useState } from 'react';
import { MessageSquareWarning } from 'lucide-react';
import { get, patch } from '../../lib/api';
import { useToast } from '../../lib/toast';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  PageHeader,
  PageLoader,
  Pagination,
} from '../../components/ui';

interface Review {
  id: string;
  type: string;
  status: string;
  round: number;
  comment: string;
  reviewNote: string;
  createdAt: string;
  citizenName: string;
  complaint: {
    id: string;
    complaintId: string;
    title: string;
    status: string;
    verificationRound: number;
    verifiedCount: number;
    negativeCount: number;
  } | null;
}

export default function AdminFeedbackReviews() {
  const toast = useToast();
  const [status, setStatus] = useState('pending');
  const [items, setItems] = useState<Review[]>([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pendingCount, setPendingCount] = useState(0);
  const [note, setNote] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await get(`/admin/feedback-reviews?status=${status}&page=${page}&limit=15`);
      setItems(data.items || []);
      setPages(data.pages || 1);
      setPendingCount(data.pendingCount || 0);
    } catch (e: any) {
      setError(e?.message || 'Could not load feedback reviews.');
    } finally {
      setLoading(false);
    }
  }, [status, page]);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (id: string, action: 'dismiss' | 'confirm' | 'reopen') => {
    setBusy(id);
    try {
      const data = await patch(`/admin/feedback-reviews/${id}`, { action, note: note[id] || 'Reviewed by administrator.' });
      toast.success(data.message || 'Review updated.');
      await load();
    } catch (e: any) {
      toast.error(e?.message || 'Could not update review.');
    } finally {
      setBusy(null);
    }
  };

  if (loading) return <PageLoader label="Loading feedback reviews…" />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  return (
    <div>
      <PageHeader eyebrow="Administration" title="Citizen feedback reviews" description="Review disputed, not-fixed and cycle-limit feedback separately from suspicious closure flags." />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {['pending', 'under_review', 'dismissed', 'confirmed', 'reopened', ''].map((s) => (
          <button
            key={s || 'all'}
            onClick={() => { setStatus(s); setPage(1); }}
            className={`rounded-full px-3 py-1 text-sm ${status === s ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-700'}`}
          >
            {s || 'all'} {s === 'pending' ? `(${pendingCount})` : ''}
          </button>
        ))}
      </div>

      {items.length === 0 ? (
        <Card>
          <EmptyState icon={MessageSquareWarning} title="No feedback reviews" />
        </Card>
      ) : (
        <div className="space-y-4">
          {items.map((r) => (
            <Card key={r.id}>
              <div className="p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge className="bg-slate-100 text-slate-700 ring-slate-200">{r.type}</Badge>
                  <Badge className="bg-amber-50 text-amber-800 ring-amber-200">{r.status}</Badge>
                  <span className="text-xs text-slate-500">Round {r.round} · {new Date(r.createdAt).toLocaleString()}</span>
                </div>
                <p className="mt-2 text-sm font-medium text-navy-900">{r.complaint?.complaintId} — {r.complaint?.title}</p>
                <p className="mt-1 text-sm text-slate-600">Citizen: {r.citizenName || 'Unknown'}</p>
                <p className="mt-1 text-sm text-slate-700">{r.comment || 'No comment.'}</p>
                {r.complaint && (
                  <p className="mt-1 text-xs text-slate-500">
                    Status {r.complaint.status} · Verified {r.complaint.verifiedCount} · Negative {r.complaint.negativeCount}
                  </p>
                )}
                <div className="mt-3">
                  <input
                    className="jt-input w-full"
                    placeholder="Review note"
                    value={note[r.id] || ''}
                    onChange={(e) => setNote({ ...note, [r.id]: e.target.value })}
                  />
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" loading={busy === r.id} onClick={() => act(r.id, 'dismiss')}>Dismiss</Button>
                  <Button size="sm" loading={busy === r.id} onClick={() => act(r.id, 'confirm')}>Confirm concern</Button>
                  <Button size="sm" variant="dangerOutline" loading={busy === r.id} onClick={() => act(r.id, 'reopen')}>Reopen complaint</Button>
                </div>
              </div>
            </Card>
          ))}
          <Pagination page={page} pages={pages} total={items.length} onChange={setPage} />
        </div>
      )}
    </div>
  );
}
