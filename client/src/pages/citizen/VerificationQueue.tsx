import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BadgeCheck, CheckCircle2, Clock, MapPin, ShieldCheck } from 'lucide-react';
import { get } from '../../lib/api';
import { timeAgo } from '../../lib/format';
import type { Complaint } from '../../lib/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  PageLoader,
  PriorityBadge,
  StatusBadge,
} from '../../components/ui';

export default function VerificationQueue() {
  const [items, setItems] = useState<Complaint[]>([]);
  const [required, setRequired] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = () => {
    setLoading(true);
    setError('');
    get('/complaints/verification-queue')
      .then((d) => {
        setItems(d.items || []);
        setRequired(d.verificationRequired || 1);
      })
      .catch((e: any) => setError(e.message || 'Could not load the verification queue.'))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  return (
    <div>
      <PageHeader
        eyebrow="Citizen verification"
        title="Repairs waiting for your verification"
        description="Look at the after-repair evidence, then verify or reject the repair. Only the citizen who filed the complaint, from the same area, can verify it. One verification marks it Citizen Verified."
      />

      <Alert tone="info" className="mb-5">
        Only repairs on complaints that you filed in your registered area appear here. One rejection reopens the
        complaint for the department. Citizen verification is a community check, not official government certification.
      </Alert>

      {loading ? (
        <PageLoader label="Loading repairs to verify…" />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : items.length === 0 ? (
        <Card>
          <EmptyState
            icon={CheckCircle2}
            title="Nothing is waiting for your verification"
            description="You have no repair waiting for your verification. When a department submits a repair on a complaint you filed, it will appear here."
            action={
              <Link to="/app/citizen">
                <Button variant="secondary">Back to dashboard</Button>
              </Link>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {items.map((c) => {
            const after = c.images?.find((i) => i.kind === 'after');
            const before = c.images?.find((i) => i.kind === 'before');
            return (
              <Card key={c.id} className="flex flex-col overflow-hidden">
                <div className="grid grid-cols-2 gap-px bg-slate-200">
                  <div className="relative h-36 bg-slate-100">
                    {before ? (
                      <img src={before.url} alt="Before repair" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full items-center justify-center text-xs text-slate-400">No before photo</div>
                    )}
                    <span className="absolute left-2 top-2 rounded-full bg-navy-950/75 px-2 py-0.5 text-[10px] font-semibold text-white">BEFORE</span>
                  </div>
                  <div className="relative h-36 bg-slate-100">
                    {after ? (
                      <img src={after.url} alt="After repair evidence" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full flex-col items-center justify-center gap-1 px-2 text-center text-xs text-amber-700">
                        <ShieldCheck className="h-4 w-4" /> No after photo added
                      </div>
                    )}
                    <span className="absolute left-2 top-2 rounded-full bg-brand-700/95 px-2 py-0.5 text-[10px] font-semibold text-white">AFTER</span>
                  </div>
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[11px] font-semibold text-brand-700">{c.complaintId}</span>
                    <StatusBadge status={c.status} />
                    <PriorityBadge priority={c.priority} />
                    {c.isDemo && <Badge className="bg-amber-50 text-amber-800 ring-amber-200">Demo record</Badge>}
                  </div>
                  <h3 className="mt-2 text-base font-semibold text-navy-900">{c.title}</h3>
                  <p className="mt-1 text-sm text-slate-600">{c.resolutionNote || 'No resolution note was added by the department.'}</p>
                  <div className="mt-3 space-y-1 text-xs text-slate-500">
                    <p className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5" /> {c.location?.area || c.location?.district || 'Location on record'}
                    </p>
                    <p className="flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5" /> Submitted for verification {timeAgo(c.verificationSubmittedAt || c.updatedAt)}
                    </p>
                    <p className="flex items-center gap-1.5">
                      <BadgeCheck className="h-3.5 w-3.5 text-brand-700" /> {c.verifiedCount} of {c.verificationRequired} verification{c.verificationRequired === 1 ? '' : 's'} recorded
                    </p>
                  </div>
                  <div className="mt-3">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-violet-500"
                        style={{ width: `${Math.min(100, Math.round((c.verifiedCount / (c.verificationRequired || 1)) * 100))}%` }}
                      />
                    </div>
                  </div>
                  <div className="mt-auto pt-4">
                    <Link to={`/app/complaints/${c.id}`}>
                      <Button className="w-full">
                        Open, review and vote <ArrowRight className="h-4 w-4" />
                      </Button>
                    </Link>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
