import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BadgeCheck,
  Building2,
  CalendarClock,
  ClipboardList,
  ExternalLink,
  MapPin,
  ShieldCheck,
  Timer,
  UserRound,
} from 'lucide-react';
import { get } from '../../lib/api';
import { homeForRole, useAuth } from '../../lib/auth';
import { assetUrl, deadlineInfo, formatDateTime, formatHours, statusLabel } from '../../lib/format';
import type { Complaint } from '../../lib/types';
import MapView, { statusColor } from '../../components/MapView';
import {
  AiSourceBadge,
  ComplaintStatusLine,
  ComplaintTimeline,
  EvidenceGallery,
  InfoRow,
  StatusTracker,
  VerificationPanel,
} from '../../components/ComplaintBits';
import { Alert, Button, Card, CardHeader, ErrorState, PageLoader } from '../../components/ui';

export default function PublicComplaintDetail() {
  const { complaintId } = useParams();
  const { user } = useAuth();
  const [complaint, setComplaint] = useState<Complaint | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = () => {
    if (!complaintId) return;
    setLoading(true);
    setError('');
    get(`/public/complaints/${complaintId}`)
      .then((d) => setComplaint(d.complaint))
      .catch((e: any) => setError(e.message || 'Complaint not found.'))
      .finally(() => setLoading(false));
  };

  useEffect(load, [complaintId]);

  if (loading) return <PageLoader label="Loading public complaint record…" />;
  if (error || !complaint) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
        <ErrorState message={error || 'Complaint not found.'} onRetry={load} />
        <div className="mt-4 text-center">
          <Link to="/explore" className="jt-link">
            Back to the public explorer
          </Link>
        </div>
      </div>
    );
  }

  const deadline = deadlineInfo(complaint.slaDueAt, complaint.status);
  const hasLocation = Number.isFinite(complaint.location?.lat) && Number.isFinite(complaint.location?.lng);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Link to="/explore" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-brand-700">
        <ArrowLeft className="h-4 w-4" /> Back to public complaints
      </Link>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm font-semibold text-brand-700">{complaint.complaintId}</span>
            <ComplaintStatusLine complaint={complaint} />
            <AiSourceBadge source={complaint.aiSource} />
          </div>
          <h1 className="mt-2 max-w-3xl text-2xl font-bold tracking-tight text-navy-900 sm:text-3xl">{complaint.title}</h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Reported {formatDateTime(complaint.createdAt)} · {complaint.category?.name || 'Uncategorised'} ·{' '}
            {complaint.department?.name || 'Department pending'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {user ? (
            <Link to={`/app/complaints/${complaint.id}`}>
              <Button>
                Open in dashboard <ExternalLink className="h-4 w-4" />
              </Button>
            </Link>
          ) : (
            <>
              <Link to="/login" state={{ from: `/app/complaints/${complaint.id}` }}>
                <Button>
                  <BadgeCheck className="h-4 w-4" /> Log in to verify
                </Button>
              </Link>
              <Link to="/register">
                <Button variant="secondary">Create citizen account</Button>
              </Link>
            </>
          )}
        </div>
      </div>

      {complaint.isDemo && (
        <Alert tone="warning" className="mt-4" title="Demonstration record">
          This complaint is sample seed data created for the JanTrack demo. It does not describe a real government
          complaint, officer or office.
        </Alert>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.55fr_1fr]">
        <div className="min-w-0 space-y-6">
          <Card className="p-5">
            <h2 className="text-sm font-semibold text-navy-900">Progress</h2>
            <div className="mt-4">
              <StatusTracker status={complaint.status} />
            </div>
          </Card>

          <Card>
            <CardHeader title="Complaint details" icon={ClipboardList} />
            <div className="space-y-4 p-5">
              <p className="whitespace-pre-line text-sm leading-relaxed text-navy-900">{complaint.description}</p>
              {complaint.summary && complaint.summary !== complaint.description && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Complaint summary</p>
                  <p className="mt-1 text-sm text-navy-900">{complaint.summary}</p>
                </div>
              )}
              {complaint.resolutionNote && (
                <div className="rounded-lg border border-brand-200 bg-brand-50/60 px-4 py-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-brand-800">Resolution note from the department</p>
                  <p className="mt-1 whitespace-pre-line text-sm text-navy-900">{complaint.resolutionNote}</p>
                </div>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Repair evidence"
              description="Photos attached by the citizen and by the department"
              icon={ShieldCheck}
            />
            <div className="p-5">
              {complaint.images.length > 0 ? (
                <EvidenceGallery images={complaint.images} />
              ) : (
                <p className="rounded-lg border border-dashed border-slate-300 px-4 py-4 text-sm text-slate-500">
                  No photographs are attached to this complaint.
                </p>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Citizen verification" icon={BadgeCheck} />
            <div className="p-5">
              <VerificationPanel complaint={complaint} />
            </div>
          </Card>

          <Card>
            <CardHeader title="Complaint history" description="Every status change with actor, role, time and note" />
            <div className="p-5">
              <ComplaintTimeline events={complaint.timeline} />
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Complaint record" icon={ClipboardList} />
            <div className="px-5 py-3">
              <dl>
                <InfoRow label="Complaint ID">
                  <span className="font-mono">{complaint.complaintId}</span>
                </InfoRow>
                <InfoRow label="Status">{statusLabel(complaint.status)}</InfoRow>
                <InfoRow label="Category">{complaint.category?.name || '—'}</InfoRow>
                <InfoRow label="Department">{complaint.department?.name || 'Not assigned yet'}</InfoRow>
                <InfoRow label="Officer">
                  {complaint.officer?.name ? (
                    <span className="inline-flex items-center gap-1">
                      <UserRound className="h-3.5 w-3.5 text-slate-400" /> {complaint.officer.name}
                    </span>
                  ) : (
                    'Awaiting assignment'
                  )}
                </InfoRow>
                <InfoRow label="Priority">{complaint.priority}</InfoRow>
                <InfoRow label="Severity">{complaint.severity}</InfoRow>
                <InfoRow label="Reported">{formatDateTime(complaint.createdAt)}</InfoRow>
                <InfoRow label="SLA deadline">
                  <span className="inline-flex items-center gap-1">
                    <Timer className="h-3.5 w-3.5 text-slate-400" /> {formatDateTime(complaint.slaDueAt)} ({formatHours(complaint.slaHours)})
                  </span>
                </InfoRow>
                <InfoRow label="Deadline state">
                  <span
                    className={
                      deadline.tone === 'overdue'
                        ? 'text-rose-700'
                        : deadline.tone === 'soon'
                          ? 'text-amber-700'
                          : deadline.tone === 'done'
                            ? 'text-brand-800'
                            : 'text-slate-700'
                    }
                  >
                    {deadline.text}
                  </span>
                </InfoRow>
                {complaint.resolvedAt && <InfoRow label="Work marked complete">{formatDateTime(complaint.resolvedAt)}</InfoRow>}
                {complaint.verificationSubmittedAt && (
                  <InfoRow label="Submitted for verification">{formatDateTime(complaint.verificationSubmittedAt)}</InfoRow>
                )}
                {complaint.verifiedAt && <InfoRow label="Citizen verified">{formatDateTime(complaint.verifiedAt)}</InfoRow>}
                {complaint.reopenCount > 0 && <InfoRow label="Times reopened">{complaint.reopenCount}</InfoRow>}
              </dl>
            </div>
          </Card>

          <Card>
            <CardHeader title="Location" icon={MapPin} />
            <div className="space-y-3 p-5">
              <p className="text-sm leading-relaxed text-navy-900">
                {[complaint.location?.address, complaint.location?.area, complaint.location?.district, complaint.location?.state, complaint.location?.pincode]
                  .filter(Boolean)
                  .join(', ') || 'Address description not provided.'}
              </p>
              {hasLocation && (
                <MapView
                  height="250px"
                  zoom={15}
                  center={[complaint.location.lat, complaint.location.lng]}
                  picked={{ lat: complaint.location.lat, lng: complaint.location.lng }}
                  markers={[
                    {
                      id: complaint.id,
                      lat: complaint.location.lat,
                      lng: complaint.location.lng,
                      title: complaint.title,
                      subtitle: statusLabel(complaint.status),
                      color: statusColor(complaint.status),
                    },
                  ]}
                />
              )}
              {hasLocation && (
                <p className="text-xs text-slate-500">
                  Map coordinates: {complaint.location.lat.toFixed(5)}, {complaint.location.lng.toFixed(5)}. Map data ©
                  OpenStreetMap contributors.
                </p>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Accountability" icon={Building2} />
            <div className="space-y-3 p-5 text-sm text-slate-600">
              <p className="flex items-start gap-2">
                <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
                A complaint becomes Citizen Verified when the citizen who filed it verifies the repair. Any rejection
                reopens it.
              </p>
              <p className="text-xs leading-relaxed text-slate-500">
                Citizen verification is a community check by JanTrack users. It is not official government certification.
              </p>
              {user && (
                <Link to={`/app/complaints/${complaint.id}`} className="jt-link inline-flex items-center gap-1 text-sm">
                  Open in your dashboard <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
