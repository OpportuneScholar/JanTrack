import { ReactNode } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Bot,
  Check,
  FileText,
  ShieldCheck,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import clsx from 'clsx';
import type { Complaint, EvidenceImage, TimelineEvent } from '../lib/types';
import { assetUrl, formatDateTime, statusLabel } from '../lib/format';
import { Alert, Badge, PriorityBadge, StatusBadge } from './ui';

const STEPS = [
  'Submitted',
  'Under Review',
  'Assigned',
  'In Progress',
  'Marked Resolved',
  'Awaiting Verification',
  'Citizen Verified',
];

const STATUS_STEP: Record<string, number> = {
  submitted: 0,
  under_review: 1,
  assigned: 2,
  in_progress: 3,
  marked_resolved: 4,
  awaiting_verification: 5,
  citizen_verified: 6,
  reopened: 3,
  escalated: 2,
};

export function StatusTracker({ status }: { status: string }) {
  const current = STATUS_STEP[status] ?? 0;
  const finished = status === 'citizen_verified';
  return (
    <div>
      <div className="overflow-x-auto">
        <ol className="flex min-w-[700px] items-start">
          {STEPS.map((label, index) => {
            const done = index < current || finished;
            const isCurrent = index === current && !finished;
            return (
              <li key={label} className="relative flex flex-1 flex-col items-center text-center">
                {index > 0 && (
                  <span
                    className={clsx(
                      'absolute right-1/2 top-3.5 h-0.5 w-full -translate-y-1/2',
                      index <= current || finished ? 'bg-brand-500' : 'bg-slate-200'
                    )}
                  />
                )}
                <span
                  className={clsx(
                    'relative z-10 flex h-7 w-7 items-center justify-center rounded-full border-2 text-xs font-bold',
                    done && 'border-brand-600 bg-brand-600 text-white',
                    isCurrent && 'border-brand-600 bg-white text-brand-700 ring-4 ring-brand-100',
                    !done && !isCurrent && 'border-slate-200 bg-white text-slate-400'
                  )}
                >
                  {done ? <Check className="h-3.5 w-3.5" /> : index + 1}
                </span>
                <span
                  className={clsx(
                    'mt-2 px-1 text-[11px] font-medium leading-tight',
                    isCurrent ? 'text-brand-800' : done ? 'text-slate-700' : 'text-slate-400'
                  )}
                >
                  {label}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
      {status === 'reopened' && (
        <Alert tone="warning" className="mt-4" title="Complaint reopened">
          A citizen rejected the submitted repair. The complaint was returned to the department for further action.
          {statusLabel(status) && ` Current status: ${statusLabel(status)}.`}
        </Alert>
      )}
      {status === 'escalated' && (
        <Alert tone="error" className="mt-4" title="Complaint escalated">
          The complainant requested escalation. An administrator will review the escalation and decide the next step.
        </Alert>
      )}
    </div>
  );
}

export function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-slate-100 py-2.5 text-sm last:border-b-0">
      <dt className="shrink-0 text-slate-500">{label}</dt>
      <dd className="min-w-0 text-right font-medium text-navy-900">{children}</dd>
    </div>
  );
}

const EVIDENCE_GROUPS: Array<{ kind: EvidenceImage['kind']; label: string; desc: string; ring: string }> = [
  { kind: 'before', label: 'Before repair', desc: 'Photo attached by the citizen', ring: 'border-slate-200' },
  { kind: 'progress', label: 'Work in progress', desc: 'Photos added by the department', ring: 'border-indigo-200' },
  { kind: 'after', label: 'After repair (evidence)', desc: 'Photos added by the department at completion', ring: 'border-brand-300' },
];

export function EvidenceGallery({ images }: { images: EvidenceImage[] }) {
  if (!images || images.length === 0) return null;
  const groups = EVIDENCE_GROUPS.map((g) => ({ ...g, items: images.filter((i) => i.kind === g.kind) })).filter(
    (g) => g.items.length > 0
  );
  if (groups.length === 0) return null;
  return (
    <div className="space-y-5">
      {groups.map((g) => (
        <div key={g.kind}>
          <div className="mb-2 flex flex-wrap items-baseline gap-2">
            <h4 className="text-sm font-semibold text-navy-900">{g.label}</h4>
            <span className="text-xs text-slate-500">
              {g.desc} · {g.items.length} photo{g.items.length > 1 ? 's' : ''}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {g.items.map((img, i) => (
              <a
                key={img.id || `${img.url}-${i}`}
                href={assetUrl(img.url)}
                target="_blank"
                rel="noreferrer"
                className={clsx('group block overflow-hidden rounded-lg border bg-slate-100', g.ring)}
                title="Open full image in a new tab"
              >
                <img
                  src={assetUrl(img.url)}
                  alt={`${g.label} photo ${i + 1}`}
                  className="h-48 w-full object-cover transition duration-200 group-hover:scale-[1.02]"
                  loading="lazy"
                />
                <div className="flex items-center justify-between gap-2 bg-white px-2.5 py-1.5 text-[11px] text-slate-500">
                  <span>{img.uploadedAt ? formatDateTime(img.uploadedAt) : ''}</span>
                  {img.kind === 'after' && <span className="font-semibold text-brand-700">Repair evidence</span>}
                </div>
              </a>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function VerificationPanel({ complaint }: { complaint: Complaint }) {
  const round = complaint.verificationRound;
  const required = complaint.verificationRequired || 1;
  const currentVotes = complaint.votes.filter((v) => v.round === round);
  const earlierVotes = complaint.votes.filter((v) => v.round !== round);
  const verified = complaint.verifiedCount;
  const percent = Math.min(100, Math.round((verified / required) * 100));
  const isVerified = complaint.status === 'citizen_verified';
  const rejected = complaint.status === 'reopened';

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600">
          {isVerified ? (
            <span className="inline-flex items-center gap-1.5 font-medium text-brand-800">
              <ShieldCheck className="h-4 w-4" /> Verified by the complainant
            </span>
          ) : rejected ? (
            <span className="font-medium text-orange-700">The previous repair was rejected by a citizen</span>
          ) : complaint.status === 'awaiting_verification' ? (
            <span className="font-medium text-violet-800">
              Waiting for verification by the complainant
            </span>
          ) : (
            <span className="text-slate-600">Citizen verification starts after the department submits the repair</span>
          )}
        </p>
        <Badge className="bg-slate-100 text-slate-700 ring-slate-200">
          Verification round {round}
        </Badge>
      </div>

      <div className="mt-3">
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuemin={0} aria-valuemax={required} aria-valuenow={verified}>
          <div
            className={clsx('h-full rounded-full transition-all', isVerified ? 'bg-brand-600' : 'bg-violet-500')}
            style={{ width: `${percent}%` }}
          />
        </div>
        <div className="mt-1.5 flex justify-between text-xs text-slate-500">
          <span>
            {verified} of {required} verification{required === 1 ? '' : 's'} recorded
          </span>
          <span>{required === 1 ? 'Complainant verification needed' : `${required} needed`}</span>
        </div>
      </div>

      {rejected && (
        <Alert tone="warning" className="mt-4">
          A rejected repair is reopened automatically. The department must fix the problem and submit new evidence.
          This is verification round {round}; earlier votes stay in the audit history below.
        </Alert>
      )}

      <div className="mt-4">
        <h4 className="mb-2 text-sm font-semibold text-navy-900">This round</h4>
        {currentVotes.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-300 px-4 py-3 text-sm text-slate-500">
            The complainant has not voted on this repair yet.
          </p>
        ) : (
          <ul className="space-y-2">
            {currentVotes.map((v) => (
              <li key={v.id} className="flex items-start gap-3 rounded-lg border border-slate-200 px-3 py-2.5">
                <span
                  className={clsx(
                    'mt-0.5 rounded-full p-1.5',
                    v.decision === 'verified' ? 'bg-brand-50 text-brand-700' : v.decision === 'partially_fixed' ? 'bg-amber-50 text-amber-700' : 'bg-rose-50 text-rose-700'
                  )}
                >
                  {v.decision === 'verified' ? <ThumbsUp className="h-3.5 w-3.5" /> : <ThumbsDown className="h-3.5 w-3.5" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium text-navy-900">{v.displayName}</span>
                    {v.isComplainant && (
                      <Badge className="bg-sky-50 text-sky-800 ring-sky-200">Complainant</Badge>
                    )}
                    <Badge
                      className={
                        v.decision === 'verified'
                          ? 'bg-brand-50 text-brand-800 ring-brand-200'
                          : 'bg-rose-50 text-rose-800 ring-rose-200'
                      }
                    >
                      {v.decision === 'verified' ? 'Verified' : v.decision === 'partially_fixed' ? 'Partly fixed' : 'Not fixed'}
                    </Badge>
                    <span className="text-xs text-slate-400">{formatDateTime(v.createdAt)}</span>
                  </div>
                  {v.comment && <p className="mt-1 text-sm text-slate-600">“{v.comment}”</p>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {earlierVotes.length > 0 && (
        <div className="mt-4">
          <h4 className="mb-2 text-sm font-semibold text-navy-900">Earlier verification rounds</h4>
          <ul className="space-y-1.5">
            {earlierVotes.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
                <span className="font-medium text-navy-800">{v.displayName}</span>
                <Badge
                  className={
                    v.decision === 'verified'
                      ? 'bg-brand-50 text-brand-800 ring-brand-200'
                      : 'bg-rose-50 text-rose-800 ring-rose-200'
                  }
                >
                  {v.decision === 'verified' ? 'Verified' : v.decision === 'partially_fixed' ? 'Partly fixed' : 'Not fixed'} · round {v.round}
                </Badge>
                {v.comment && <span className="w-full text-xs text-slate-500">“{v.comment}”</span>}
                <span className="ml-auto text-xs text-slate-400">{formatDateTime(v.createdAt)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="mt-4 text-xs leading-relaxed text-slate-500">
        How this works: only the citizen who filed the complaint, registered in the same area, can verify or reject a
        repair once per verification round. One verification marks the complaint Citizen Verified. One rejection reopens
        the complaint. Citizen verification is a community check by JanTrack users. It is not official government
        certification.
      </p>
    </div>
  );
}

export function ComplaintTimeline({ events }: { events: TimelineEvent[] }) {
  if (!events || events.length === 0) {
    return <p className="text-sm text-slate-500">No history records yet.</p>;
  }
  return (
    <ol className="relative ml-1.5 space-y-5 border-l-2 border-slate-200 pl-5">
      {events.map((e) => (
        <li key={e.id} className="relative">
          <span className="absolute -left-[27px] top-1.5 h-3 w-3 rounded-full border-2 border-white bg-brand-600 ring-2 ring-brand-100" />
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-sm font-semibold text-navy-900">{statusLabel(e.toStatus)}</span>
            {e.fromStatus && e.fromStatus !== e.toStatus && (
              <span className="text-xs text-slate-500">
                from {statusLabel(e.fromStatus)}
              </span>
            )}
            <span className="text-xs text-slate-400">· {e.changedByName}</span>
          </div>
          {e.note && <p className="mt-1 whitespace-pre-line break-words text-sm text-slate-600">{e.note}</p>}
          <p className="mt-1 text-xs text-slate-400">{formatDateTime(e.createdAt)}</p>
        </li>
      ))}
    </ol>
  );
}

export function AiSourceBadge({ source }: { source: string }) {
  if (source === 'gemini') {
    return (
      <Badge className="bg-brand-50 text-brand-800 ring-brand-200" icon={Sparkles}>
        Google Gemini analysis
      </Badge>
    );
  }
  if (source === 'fallback') {
    return (
      <Badge className="bg-amber-50 text-amber-800 ring-amber-200" icon={Bot}>
        Rule-based fallback
      </Badge>
    );
  }
  return (
    <Badge className="bg-slate-100 text-slate-700 ring-slate-200" icon={FileText}>
      Not analysed by AI
    </Badge>
  );
}

export function AiAnalysisCard({ complaint }: { complaint: Complaint }) {
  const ai = complaint.ai;
  if (!ai || ai.source === 'none') {
    return (
      <p className="text-sm text-slate-500">
        No AI analysis was saved with this complaint. Category and priority were chosen by the citizen.
      </p>
    );
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <AiSourceBadge source={ai.source} />
        {ai.confidence !== null && ai.confidence !== undefined && (
          <Badge className="bg-slate-100 text-slate-700 ring-slate-200">
            Confidence {Math.round(Number(ai.confidence) * 100)}%
          </Badge>
        )}
        {ai.analyzedAt && <span className="text-xs text-slate-400">{formatDateTime(ai.analyzedAt)}</span>}
      </div>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg bg-slate-50 px-3 py-2">
          <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Suggested category</dt>
          <dd className="mt-0.5 text-sm font-semibold text-navy-900">{ai.categoryName || '—'}</dd>
        </div>
        <div className="rounded-lg bg-slate-50 px-3 py-2">
          <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Department</dt>
          <dd className="mt-0.5 text-sm font-semibold text-navy-900">{ai.suggestedDepartment || '—'}</dd>
        </div>
        <div className="rounded-lg bg-slate-50 px-3 py-2">
          <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Suggested priority</dt>
          <dd className="mt-0.5">
            <PriorityBadge priority={ai.suggestedPriority || 'medium'} />
          </dd>
        </div>
        <div className="rounded-lg bg-slate-50 px-3 py-2">
          <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Severity</dt>
          <dd className="mt-0.5 text-sm font-semibold capitalize text-navy-900">{ai.severity || '—'}</dd>
        </div>
      </dl>

      {ai.summary && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Summary</p>
          <p className="mt-1 text-sm text-navy-900">{ai.summary}</p>
        </div>
      )}

      {ai.reasoning && (
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Reasoning</p>
          <p className="mt-1 text-sm leading-relaxed text-slate-700">{ai.reasoning}</p>
        </div>
      )}

      {(ai.improvedTitle || ai.improvedDescription) && (
        <details className="rounded-lg border border-slate-200 px-4 py-3">
          <summary className="cursor-pointer text-sm font-medium text-navy-900">Show the suggested title and description</summary>
          <div className="mt-3 space-y-2 text-sm">
            {ai.improvedTitle && (
              <p>
                <span className="font-medium text-slate-500">Suggested title: </span>
                {ai.improvedTitle}
              </p>
            )}
            {ai.improvedDescription && (
              <p className="whitespace-pre-line">
                <span className="font-medium text-slate-500">Suggested description: </span>
                {ai.improvedDescription}
              </p>
            )}
          </div>
        </details>
      )}

      <p className="flex items-start gap-1.5 text-xs leading-relaxed text-slate-500">
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        AI output is a suggestion only. The citizen reviewed and could edit it before submission. AI is instructed not
        to add facts that were not in the complaint.
      </p>
    </div>
  );
}

export function ComplaintStatusLine({ complaint }: { complaint: Complaint }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <StatusBadge status={complaint.status} />
      <PriorityBadge priority={complaint.priority} />
      <Badge className="bg-slate-100 capitalize text-slate-700 ring-slate-200">{complaint.severity} severity</Badge>
      {complaint.isDemo && <Badge className="bg-amber-50 text-amber-800 ring-amber-200">Demo record</Badge>}
    </div>
  );
}

export function VerificationIcon() {
  return <BadgeCheck className="h-4 w-4" />;
}
