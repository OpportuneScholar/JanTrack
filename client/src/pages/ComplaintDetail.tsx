import { ChangeEvent, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BadgeCheck,
  Bot,
  Camera,
  CheckCircle2,
  ClipboardList,
  FileWarning,
  ImagePlus,
  MapPin,
  PlayCircle,
  RotateCcw,
  Send,
  ShieldAlert,
  Timer,
  Upload,
  UserRound,
  Wrench,
} from 'lucide-react';
import { api, get } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import { deadlineInfo, formatDateTime, formatHours, statusLabel } from '../lib/format';
import type { Complaint, User } from '../lib/types';
import MapView, { statusColor } from '../components/MapView';
import {
  AiAnalysisCard,
  ComplaintStatusLine,
  ComplaintTimeline,
  EvidenceGallery,
  InfoRow,
  StatusTracker,
  VerificationPanel,
} from '../components/ComplaintBits';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  ErrorState,
  Field,
  Input,
  Modal,
  PageLoader,
  Select,
  Textarea,
} from '../components/ui';

const ADMIN_TRANSITIONS: Record<string, string[]> = {
  submitted: ['under_review', 'assigned', 'escalated'],
  under_review: ['assigned', 'in_progress', 'escalated'],
  assigned: ['in_progress', 'under_review', 'escalated'],
  in_progress: ['marked_resolved', 'escalated'],
  marked_resolved: ['awaiting_verification', 'in_progress', 'reopened', 'escalated'],
  awaiting_verification: ['reopened', 'escalated'],
  reopened: ['in_progress', 'assigned', 'escalated'],
  escalated: ['reopened', 'in_progress', 'assigned', 'marked_resolved', 'awaiting_verification'],
  citizen_verified: [],
};

function pickFiles(e: ChangeEvent<HTMLInputElement>, setter: (files: File[]) => void) {
  const list = Array.from(e.target.files || []);
  setter(list);
  e.target.value = '';
}

export default function ComplaintDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();

  const [complaint, setComplaint] = useState<Complaint | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [officialPortal, setOfficialPortal] = useState<'cpgrams' | 'jansunwai_up'>('cpgrams');
  const [officialReference, setOfficialReference] = useState('');
  const [officialBusy, setOfficialBusy] = useState(false);

  // Citizen dialogs
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [partialOpen, setPartialOpen] = useState(false);
  const [notFixedOpen, setNotFixedOpen] = useState(false);
  const [voteComment, setVoteComment] = useState('');
  const [voteBusy, setVoteBusy] = useState(false);
  const [escalateOpen, setEscalateOpen] = useState(false);
  const [escalateReason, setEscalateReason] = useState('');
  const [escalateBusy, setEscalateBusy] = useState(false);

  // Officer forms
  const [acceptBusy, setAcceptBusy] = useState(false);
  const [progressNote, setProgressNote] = useState('');
  const [progressFiles, setProgressFiles] = useState<File[]>([]);
  const [progressBusy, setProgressBusy] = useState(false);
  const [resolveNote, setResolveNote] = useState('');
  const [resolveFiles, setResolveFiles] = useState<File[]>([]);
  const [resolveBusy, setResolveBusy] = useState(false);
  const [evidenceKind, setEvidenceKind] = useState<'progress' | 'after' | 'before'>('after');
  const [evidenceNote, setEvidenceNote] = useState('');
  const [evidenceFiles, setEvidenceFiles] = useState<File[]>([]);
  const [evidenceBusy, setEvidenceBusy] = useState(false);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [submitNote, setSubmitNote] = useState('');
  const [submitBusy, setSubmitBusy] = useState(false);
  const [resumeNote, setResumeNote] = useState('');
  const [resumeBusy, setResumeBusy] = useState(false);
  const [staffList, setStaffList] = useState<Array<{ id: string; name: string; designation?: string }>>([]);
  const [selectedStaff, setSelectedStaff] = useState('');
  const [assignStaffBusy, setAssignStaffBusy] = useState(false);

  // Frontline staff forms
  const [fieldNote, setFieldNote] = useState('');
  const [fieldFiles, setFieldFiles] = useState<File[]>([]);
  const [fieldBusy, setFieldBusy] = useState(false);
  const [fieldEvidenceKind, setFieldEvidenceKind] = useState<'before' | 'progress' | 'after'>('after');
  const [fieldEvidenceNote, setFieldEvidenceNote] = useState('');
  const [fieldEvidenceFiles, setFieldEvidenceFiles] = useState<File[]>([]);
  const [fieldEvidenceBusy, setFieldEvidenceBusy] = useState(false);
  const [completionNote, setCompletionNote] = useState('');
  const [completionFiles, setCompletionFiles] = useState<File[]>([]);
  const [completionBusy, setCompletionBusy] = useState(false);

  // Admin controls
  const [officers, setOfficers] = useState<User[]>([]);
  const [adminOfficer, setAdminOfficer] = useState('');
  const [adminPriority, setAdminPriority] = useState('');
  const [adminStatus, setAdminStatus] = useState('');
  const [adminNote, setAdminNote] = useState('');
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminError, setAdminError] = useState('');

  const load = async () => {
    if (!id) return;
    setLoading(true);
    setError('');
    try {
      const data = await get<{ complaint: Complaint }>(`/complaints/${id}`);
      setComplaint(data.complaint);
    } catch (err: any) {
      setError(err?.message || 'Could not load this complaint.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (user?.role === 'admin') {
      get('/admin/users?role=officer&limit=100')
        .then((d) => setOfficers(d.items || []))
        .catch(() => undefined);
    }
    if (user?.role === 'officer') {
      get<{ staff: Array<{ id: string; name: string; designation?: string }> }>('/officer/staff')
        .then((d) => setStaffList(d.staff || []))
        .catch(() => setStaffList([]));
    }
  }, [user?.role]);

  if (loading) return <PageLoader label="Loading complaint…" />;
  if (error || !complaint) {
    const back = user?.role === 'admin' ? '/app/admin/complaints' : user?.role === 'officer' ? '/app/officer/complaints' : user?.role === 'frontline' ? '/app/frontline/complaints' : '/app/citizen/complaints';
    return (
      <div className="mx-auto max-w-2xl">
        <ErrorState message={error || 'Complaint not found.'} onRetry={load} />
        <div className="mt-4 text-center">
          <Link to={back} className="jt-link">
            Back to complaints
          </Link>
        </div>
      </div>
    );
  }

  const perm = complaint.permissions;
  const isOfficer = user?.role === 'officer';
  const isCitizen = user?.role === 'citizen';
  const isAdmin = user?.role === 'admin';
  const isFrontline = user?.role === 'frontline';
  const deadline = deadlineInfo(complaint.slaDueAt, complaint.status);
  const hasLocation = Number.isFinite(complaint.location?.lat) && Number.isFinite(complaint.location?.lng);
  const hasAfterPhoto = complaint.images.some((i) => i.kind === 'after');
  const backPath = isAdmin ? '/app/admin/complaints' : isOfficer ? '/app/officer/complaints' : isFrontline ? '/app/frontline/complaints' : '/app/citizen/complaints';

  const update = (updated: Complaint, message?: string) => {
    setComplaint(updated);
    if (message) toast.success(message);
  };

  const run = async (fn: () => Promise<any>, onDone?: (data: any) => void) => {
    try {
      const data = await fn();
      onDone?.(data);
    } catch (err: any) {
      toast.error(err?.message || 'The action could not be completed.');
    }
  };

  // ---------------- Citizen actions ----------------

  const submitVote = async (decision: 'verified' | 'partially_fixed' | 'not_fixed') => {
    setVoteBusy(true);
    await run(
      () => api(`/complaints/${complaint.id}/verify`, { method: 'POST', body: { decision, comment: voteComment.trim() } }),
      (data) => {
        update(data.complaint, data.message);
        setVerifyOpen(false);
        setPartialOpen(false);
        setNotFixedOpen(false);
        setVoteComment('');
      }
    );
    setVoteBusy(false);
  };

  const submitEscalation = async () => {
    if (escalateReason.trim().length < 10) {
      toast.error('Please explain why this complaint needs escalation (at least 10 characters).');
      return;
    }
    setEscalateBusy(true);
    await run(
      () => api(`/complaints/${complaint.id}/escalate`, { method: 'POST', body: { reason: escalateReason.trim() } }),
      (data) => {
        update(data.complaint, data.message);
        setEscalateOpen(false);
        setEscalateReason('');
      }
    );
    setEscalateBusy(false);
  };

  const isUpComplaint = ['uttarpradesh', 'up'].includes(
    (complaint.location?.state || '').toLowerCase().replaceAll(' ', '')
  );
  const officialPortalUrl =
    officialPortal === 'jansunwai_up'
      ? 'https://jansunwai.up.nic.in/'
      : 'https://pgportal.gov.in/';

  const buildOfficialSummary = () => [
    `JanTrack Complaint ID: ${complaint.complaintId}`,
    `Title: ${complaint.title}`,
    `Description: ${complaint.description}`,
    `Category: ${complaint.category?.name || 'Not specified'}`,
    `Department suggested by JanTrack: ${complaint.department?.name || 'Not specified'}`,
    `Priority: ${complaint.priority}`,
    `Location: ${[complaint.location?.address, complaint.location?.area, complaint.location?.district, complaint.location?.state, complaint.location?.pincode].filter(Boolean).join(', ')}`,
    'Source: Citizen-submitted information from JanTrack. Please verify all details before lodging.',
  ].join('\\n');

  const copyOfficialSummary = async () => {
    try {
      await navigator.clipboard.writeText(buildOfficialSummary());
      toast.success('Complaint summary copied. Review it before pasting into the government portal.');
    } catch {
      toast.error('Clipboard access was blocked. You can copy the complaint details manually.');
    }
  };

  const openOfficialPortal = async () => {
    // Open synchronously within the click so the browser does not block the popup.
    const popup = window.open(officialPortalUrl, '_blank');
    if (!popup) {
      toast.error('The portal tab was blocked. Allow pop-ups for JanTrack and try again.');
      return;
    }
    popup.opener = null;
    setOfficialBusy(true);
    try {
      const data = await api(`/complaints/${complaint.id}/official-submissions`, {
        method: 'POST',
        body: { portal: officialPortal },
      });
      update(data.complaint, data.message);
    } catch (err: any) {
      toast.error(err?.message || 'Could not record the portal hand-off in JanTrack.');
    } finally {
      setOfficialBusy(false);
    }
  };

  const saveOfficialReference = async () => {
    if (officialReference.trim().length < 4) {
      toast.error('Enter the reference / registration number shown by the government portal.');
      return;
    }
    setOfficialBusy(true);
    try {
      const data = await api(`/complaints/${complaint.id}/official-submissions`, {
        method: 'POST',
        body: { portal: officialPortal, referenceNumber: officialReference.trim() },
      });
      update(data.complaint, data.message);
      setOfficialReference('');
    } catch (err: any) {
      toast.error(err?.message || 'Could not save the government reference number.');
    } finally {
      setOfficialBusy(false);
    }
  };

  // ---------------- Officer actions ----------------

  const acceptComplaint = async () => {
    setAcceptBusy(true);
    await run(
      () => api(`/officer/complaints/${complaint.id}/accept`, { method: 'POST' }),
      (data) => update(data.complaint, data.message)
    );
    setAcceptBusy(false);
  };

  const postProgress = async () => {
    if (!progressNote.trim() && progressFiles.length === 0) {
      toast.error('Add a work note or at least one photo for the update.');
      return;
    }
    const fd = new FormData();
    fd.append('note', progressNote.trim());
    progressFiles.forEach((f) => fd.append('images', f));
    setProgressBusy(true);
    await run(
      () => api(`/officer/complaints/${complaint.id}/progress`, { method: 'POST', formData: fd }),
      (data) => {
        update(data.complaint, data.message);
        setProgressNote('');
        setProgressFiles([]);
      }
    );
    setProgressBusy(false);
  };

  const resolveComplaint = async () => {
    if (!resolveNote.trim()) {
      toast.error('Add a resolution note that describes the work done.');
      return;
    }
    const fd = new FormData();
    fd.append('note', resolveNote.trim());
    fd.append('kind', 'after');
    resolveFiles.forEach((f) => fd.append('images', f));
    setResolveBusy(true);
    await run(
      () => api(`/officer/complaints/${complaint.id}/resolve`, { method: 'POST', formData: fd }),
      (data) => {
        update(data.complaint, data.message);
        setResolveNote('');
        setResolveFiles([]);
      }
    );
    setResolveBusy(false);
  };

  const uploadEvidence = async () => {
    if (evidenceFiles.length === 0) {
      toast.error('Select at least one image to upload.');
      return;
    }
    const fd = new FormData();
    fd.append('kind', evidenceKind === 'after' ? 'after' : evidenceKind);
    fd.append('note', evidenceNote.trim());
    evidenceFiles.forEach((f) => fd.append('images', f));
    setEvidenceBusy(true);
    await run(
      () => api(`/officer/complaints/${complaint.id}/evidence`, { method: 'POST', formData: fd }),
      (data) => {
        update(data.complaint, data.message);
        setEvidenceFiles([]);
        setEvidenceNote('');
      }
    );
    setEvidenceBusy(false);
  };

  const submitForVerification = async () => {
    setSubmitBusy(true);
    await run(
      () => api(`/officer/complaints/${complaint.id}/submit-verification`, { method: 'POST', body: { note: submitNote.trim() } }),
      (data) => {
        update(data.complaint, data.message);
        setSubmitOpen(false);
        setSubmitNote('');
      }
    );
    setSubmitBusy(false);
  };

  const resumeWork = async () => {
    setResumeBusy(true);
    await run(
      () => api(`/officer/complaints/${complaint.id}/resume`, { method: 'POST', body: { note: resumeNote.trim() } }),
      (data) => {
        update(data.complaint, data.message);
        setResumeNote('');
      }
    );
    setResumeBusy(false);
  };

  // ---------------- Frontline staff actions ----------------

  const postFieldProgress = async () => {
    if (!fieldNote.trim() && fieldFiles.length === 0) {
      toast.error('Add a field note or at least one photo for the update.');
      return;
    }
    const fd = new FormData();
    fd.append('note', fieldNote.trim());
    fieldFiles.forEach((f) => fd.append('images', f));
    setFieldBusy(true);
    await run(
      () => api(`/frontline/complaints/${complaint.id}/progress`, { method: 'POST', formData: fd }),
      (data) => {
        update(data.complaint, data.message);
        setFieldNote('');
        setFieldFiles([]);
      }
    );
    setFieldBusy(false);
  };

  const uploadFieldEvidence = async () => {
    if (fieldEvidenceFiles.length === 0) {
      toast.error('Select at least one image to upload.');
      return;
    }
    const fd = new FormData();
    fd.append('kind', fieldEvidenceKind);
    fd.append('note', fieldEvidenceNote.trim());
    fieldEvidenceFiles.forEach((f) => fd.append('images', f));
    setFieldEvidenceBusy(true);
    await run(
      () => api(`/frontline/complaints/${complaint.id}/evidence`, { method: 'POST', formData: fd }),
      (data) => {
        update(data.complaint, data.message);
        setFieldEvidenceFiles([]);
        setFieldEvidenceNote('');
      }
    );
    setFieldEvidenceBusy(false);
  };

  const submitFieldCompletion = async () => {
    if (completionNote.trim().length < 5) {
      toast.error('Add a short completion note for the officer.');
      return;
    }
    const fd = new FormData();
    fd.append('note', completionNote.trim());
    completionFiles.forEach((f) => fd.append('images', f));
    setCompletionBusy(true);
    await run(
      () => api(`/frontline/complaints/${complaint.id}/submit-completion`, { method: 'POST', formData: fd }),
      (data) => {
        update(data.complaint, data.message);
        setCompletionNote('');
        setCompletionFiles([]);
      }
    );
    setCompletionBusy(false);
  };

  // ---------------- Officer staff assignment ----------------

  const assignStaff = async (staffId: string | null) => {
    setAssignStaffBusy(true);
    await run(
      () => api(`/officer/complaints/${complaint.id}/assign-staff`, { method: 'POST', body: { staffId } }),
      (data) => {
        update(data.complaint, data.message);
        setSelectedStaff('');
      }
    );
    setAssignStaffBusy(false);
  };

  // ---------------- Admin actions ----------------

  const applyAdminChanges = async () => {
    setAdminError('');
    const payload: Record<string, unknown> = {};
    if (adminOfficer === 'none') payload.officerId = null;
    else if (adminOfficer) payload.officerId = adminOfficer;
    if (adminPriority) payload.priority = adminPriority;
    if (adminStatus) payload.status = adminStatus;
    if (adminNote.trim()) payload.note = adminNote.trim();
    if (Object.keys(payload).length === 0) {
      setAdminError('Choose an officer, priority, status or add a note first.');
      return;
    }
    setAdminBusy(true);
    try {
      const data = await api(`/admin/complaints/${complaint.id}`, { method: 'PATCH', body: payload });
      update(data.complaint, data.message);
      setAdminOfficer('');
      setAdminPriority('');
      setAdminStatus('');
      setAdminNote('');
      await load();
    } catch (err: any) {
      setAdminError(err?.message || 'Could not apply the changes.');
    } finally {
      setAdminBusy(false);
    }
  };

  const nextStatuses = (ADMIN_TRANSITIONS[complaint.status] || []).filter((s) => s !== 'citizen_verified');
  const photoInput = (labelText: string, onPick: (files: File[]) => void, files: File[], inputId: string) => (
    <div>
      <label htmlFor={inputId} className="jt-label">
        {labelText}
      </label>
      <input
        id={inputId}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        onChange={(e) => pickFiles(e, onPick)}
        className="block w-full cursor-pointer rounded-lg border border-slate-300 bg-white text-sm text-slate-600 file:mr-3 file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-medium file:text-navy-900 hover:file:bg-slate-200"
      />
      {files.length > 0 && (
        <p className="mt-1 text-xs text-slate-600">
          {files.length} photo{files.length > 1 ? 's' : ''} selected: {files.map((f) => f.name).join(', ')}
        </p>
      )}
    </div>
  );

  return (
    <div>
      <Link to={backPath} className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-brand-700">
        <ArrowLeft className="h-4 w-4" /> Back to complaints
      </Link>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm font-semibold text-brand-700">{complaint.complaintId}</span>
            <ComplaintStatusLine complaint={complaint} />
          </div>
          <h1 className="mt-2 max-w-3xl text-2xl font-bold tracking-tight text-navy-900 sm:text-[28px]">{complaint.title}</h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Reported {formatDateTime(complaint.createdAt)}
            {complaint.complainant ? ` by ${complaint.complainant.name}` : ''}
            {complaint.department ? ` · ${complaint.department.name}` : ''}
            {complaint.officer?.name ? ` · Officer ${complaint.officer.name}` : ''}
          </p>
        </div>
      </div>

      {complaint.frontlineCompletionAt && complaint.status === 'in_progress' && (
        <Alert tone="info" className="mt-4" title="Frontline completion update ready for officer review">
          {complaint.staff?.name ? `${complaint.staff.name} (frontline staff) sent a completion update on ` : 'A completion update was sent on '}
          {formatDateTime(complaint.frontlineCompletionAt)}.{complaint.frontlineCompletionNote ? ` Note: ${complaint.frontlineCompletionNote}` : ''} The responsible officer must review it and mark the complaint as handled. Frontline staff cannot close the complaint.
        </Alert>
      )}

      {complaint.isDemo && (
        <Alert tone="warning" className="mt-4" title="Demonstration record">
          This complaint is sample seed data for the JanTrack demo. It does not describe a real government complaint,
          officer or office.
        </Alert>
      )}

      {complaint.status === 'awaiting_verification' && (
        <Alert tone="info" className="mt-4" title="Waiting for citizen verification">
          The department submitted this repair for verification. Only the citizen who filed this complaint, from the same
          area, can verify or reject the repair. One verification closes it.{' '}
          {isOfficer || isAdmin ? 'Officers and administrators cannot close this complaint. Only the complainant can verify it.' : ''}
        </Alert>
      )}
      {complaint.status === 'escalated' && (
        <Alert tone="error" className="mt-4" title="Escalated to administrator">
          The complainant requested escalation. An administrator must accept it (the complaint is reopened for action)
          or reject it (the complaint is reopened for further action).
        </Alert>
      )}
      {complaint.status === 'citizen_verified' && (
        <Alert tone="success" className="mt-4" title="Citizen Verified">
          The complainant verified this repair on {formatDateTime(complaint.verifiedAt)}. This is a community
          verification, not official government certification.
        </Alert>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        {/* Left column */}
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
              {complaint.resolutionNote ? (
                <div className="rounded-lg border border-brand-200 bg-brand-50/60 px-4 py-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-brand-800">Resolution note from the department</p>
                  <p className="mt-1 whitespace-pre-line text-sm text-navy-900">{complaint.resolutionNote}</p>
                </div>
              ) : (
                <p className="rounded-lg border border-dashed border-slate-300 px-4 py-3 text-sm text-slate-500">
                  No resolution note has been added yet.
                </p>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Repair evidence" description="Before, progress and after photos attached to this complaint" icon={Camera} />
            <div className="p-5">
              {complaint.images.length > 0 ? (
                <EvidenceGallery images={complaint.images} />
              ) : (
                <p className="rounded-lg border border-dashed border-slate-300 px-4 py-4 text-sm text-slate-500">
                  No photographs are attached to this complaint yet.
                </p>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="AI analysis" description="How this complaint was categorised at submission" icon={Bot} />
            <div className="p-5">
              <AiAnalysisCard complaint={complaint} />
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

        {/* Right column */}
        <div className="space-y-6">
          {/* Citizen actions */}
          {isCitizen && perm && (
            <>
              {perm.canVerify && (
                <Card className="border-violet-200">
                  <CardHeader title="Your verification" description="Check the repair evidence, then verify or reject it." icon={BadgeCheck} />
                  <div className="space-y-3 p-5">
                    <p className="text-sm leading-relaxed text-slate-600">
                      Only verify if the problem is actually fixed. If the repair is not done, reject it with a short
                      reason. Rejection reopens the complaint immediately.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button onClick={() => { setVoteComment(''); setVerifyOpen(true); }}>
                        <CheckCircle2 className="h-4 w-4" /> Problem resolved
                      </Button>
                      <Button variant="secondary" onClick={() => { setVoteComment(''); setPartialOpen(true); }}>
                        Partly fixed
                      </Button>
                      <Button variant="dangerOutline" onClick={() => { setVoteComment(''); setNotFixedOpen(true); }}>
                        Not fixed
                      </Button>
                    </div>
                    <p className="text-xs text-slate-500">
                      You filed this complaint in this area, so only you can verify or reject the repair. Your
                      verification closes it as Citizen Verified.
                    </p>
                  </div>
                </Card>
              )}
              {!perm.canVerify && perm.hasVerifiedThisRound && (
                <Alert tone="success" title="You voted on this repair">
                  You already recorded your verification in round {complaint.verificationRound}. One citizen can vote once
                  per complaint per round.
                </Alert>
              )}
              {perm.canEscalate && (
                <Card>
                  <CardHeader title="Not satisfied?" description="You can ask an administrator to review this complaint." icon={ShieldAlert} />
                  <div className="p-5">
                    <Button variant="secondary" onClick={() => setEscalateOpen(true)}>
                      <ShieldAlert className="h-4 w-4" /> Request escalation
                    </Button>
                    <p className="mt-2 text-xs leading-relaxed text-slate-500">
                      Use escalation if the deadline has passed without action, or if a rejected repair was not fixed.
                      An administrator will accept or reject your request with a note.
                    </p>
                  </div>
                </Card>
              )}
            </>
          )}

          {/* Frontline staff actions */}
          {isFrontline && perm?.isAssignedStaff && (
            <Card className="border-brand-200">
              <CardHeader title="Field work updates" description="Update progress, add evidence and send a completion update to the responsible officer" icon={Wrench} />
              <div className="divide-y divide-slate-100">
                {perm.canFrontlineProgress && (
                  <div className="space-y-3 p-5">
                    <h3 className="text-sm font-semibold text-navy-900">Post field progress</h3>
                    <Field label="Field note" htmlFor="fl-progress-note">
                      <Textarea
                        id="fl-progress-note"
                        rows={3}
                        placeholder="For example: Site inspected, barricade placed and repair material requested."
                        value={fieldNote}
                        onChange={(e) => setFieldNote(e.target.value)}
                      />
                    </Field>
                    {photoInput('Progress photos (optional)', setFieldFiles, fieldFiles, 'fl-progress-files')}
                    <Button onClick={postFieldProgress} loading={fieldBusy}>
                      Post field progress
                    </Button>
                  </div>
                )}

                {perm.canFrontlineEvidence && (
                  <div className="space-y-3 p-5">
                    <h3 className="text-sm font-semibold text-navy-900">Upload before / after evidence</h3>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Evidence type" htmlFor="fl-evidence-kind">
                        <Select id="fl-evidence-kind" value={fieldEvidenceKind} onChange={(e) => setFieldEvidenceKind(e.target.value as typeof fieldEvidenceKind)}>
                          <option value="before">Before repair</option>
                          <option value="progress">Work in progress</option>
                          <option value="after">After repair</option>
                        </Select>
                      </Field>
                      <Field label="Photo note (optional)" htmlFor="fl-evidence-note">
                        <Input id="fl-evidence-note" value={fieldEvidenceNote} onChange={(e) => setFieldEvidenceNote(e.target.value)} placeholder="Short caption" />
                      </Field>
                    </div>
                    {photoInput('Choose photos', setFieldEvidenceFiles, fieldEvidenceFiles, 'fl-evidence-files')}
                    <Button variant="secondary" onClick={uploadFieldEvidence} loading={fieldEvidenceBusy}>
                      <Upload className="h-4 w-4" /> Upload evidence
                    </Button>
                  </div>
                )}

                {perm.canFrontlineComplete && (
                  <div className="space-y-3 p-5">
                    <h3 className="text-sm font-semibold text-navy-900">Send completion update to officer</h3>
                    <p className="text-sm text-slate-600">
                      Describe the work done and attach after-repair photos. The responsible officer reviews your update
                      and marks the complaint as handled. You cannot close the complaint yourself.
                    </p>
                    <Field label="Completion note" htmlFor="fl-completion-note" required>
                      <Textarea
                        id="fl-completion-note"
                        rows={3}
                        placeholder="For example: Broken edge removed, gravel cleared and fresh asphalt laid and compacted."
                        value={completionNote}
                        onChange={(e) => setCompletionNote(e.target.value)}
                      />
                    </Field>
                    {photoInput('After-repair photos', setCompletionFiles, completionFiles, 'fl-completion-files')}
                    <Button onClick={submitFieldCompletion} loading={completionBusy}>
                      <Send className="h-4 w-4" /> Send completion update
                    </Button>
                  </div>
                )}

                <div className="p-5 text-xs leading-relaxed text-slate-500">
                  Frontline staff cannot assign complaints, approve final closure, submit for citizen verification or
                  change citizen verification responses.
                </div>
              </div>
            </Card>
          )}

          {isFrontline && perm && !perm.isAssignedStaff && (
            <Alert tone="warning" title="Not assigned to you">
              Only the frontline staff member assigned by the officer can view and update this complaint.
            </Alert>
          )}

          {/* Officer actions */}
          {isOfficer && perm?.sameDepartment && (
            <Card className="border-brand-200">
              <CardHeader title="Update this complaint" description="Officer actions for your department" icon={Wrench} />
              <div className="divide-y divide-slate-100">
                {(perm.isAssignedOfficer || !complaint.officer) && ['assigned', 'in_progress', 'reopened'].includes(complaint.status) && (
                  <div className="space-y-3 p-5">
                    <h3 className="text-sm font-semibold text-navy-900">Assign frontline staff</h3>
                    <p className="text-sm text-slate-600">
                      Choose a frontline staff member from your department to do the field work. The staff member will
                      post progress and evidence, then send a completion update for your review.
                    </p>
                    {complaint.staff?.name && (
                      <p className="text-sm text-slate-700">
                        Currently assigned to <strong>{complaint.staff.name}</strong>
                        {complaint.staff.designation ? ` (${complaint.staff.designation})` : ''}.
                      </p>
                    )}
                    {staffList.length === 0 ? (
                      <p className="text-xs text-slate-500">No active frontline staff are registered in your department yet.</p>
                    ) : (
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <Select aria-label="Select frontline staff" value={selectedStaff} onChange={(e) => setSelectedStaff(e.target.value)}>
                          <option value="">Select frontline staff…</option>
                          {staffList.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} {s.designation ? `— ${s.designation}` : ''}
                            </option>
                          ))}
                        </Select>
                        <Button onClick={() => assignStaff(selectedStaff)} loading={assignStaffBusy} disabled={!selectedStaff}>
                          Assign staff
                        </Button>
                        {complaint.staff && (
                          <Button variant="secondary" onClick={() => assignStaff(null)} loading={assignStaffBusy}>
                            Remove
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {!perm.isAssignedOfficer && !perm.canAccept && complaint.officer && (
                  <div className="p-5">
                    <Alert tone="info">
                      This complaint is assigned to {complaint.officer?.name || 'another officer'}. Only the assigned
                      officer can update it. An administrator can reassign it.
                    </Alert>
                  </div>
                )}

                {perm.canAccept && (
                  <div className="space-y-3 p-5">
                    <h3 className="text-sm font-semibold text-navy-900">Accept the complaint</h3>
                    <p className="text-sm text-slate-600">
                      Accepting confirms that your department owns this complaint. SLA deadline: {formatDateTime(complaint.slaDueAt)}{' '}
                      ({deadline.text}).
                    </p>
                    <Button onClick={acceptComplaint} loading={acceptBusy}>
                      <CheckCircle2 className="h-4 w-4" /> Accept complaint
                    </Button>
                  </div>
                )}

                {(perm.canStartWork || perm.canAddProgress) && (
                  <div className="space-y-3 p-5">
                    <h3 className="text-sm font-semibold text-navy-900">
                      {perm.canStartWork ? 'Start work' : 'Add a progress update'}
                    </h3>
                    <Field label="Work note" htmlFor="off-progress-note">
                      <Textarea
                        id="off-progress-note"
                        rows={3}
                        placeholder={perm.canStartWork ? 'For example: Team assigned, material ordered.' : 'What work was done today?'}
                        value={progressNote}
                        onChange={(e) => setProgressNote(e.target.value)}
                      />
                    </Field>
                    {photoInput('Progress photos (optional)', setProgressFiles, progressFiles, 'off-progress-files')}
                    <Button onClick={postProgress} loading={progressBusy}>
                      {perm.canStartWork ? 'Start work' : 'Post progress update'}
                    </Button>
                  </div>
                )}

                {perm.canResolve && (
                  <div className="space-y-3 p-5">
                    <h3 className="text-sm font-semibold text-navy-900">Mark work as completed</h3>
                    <p className="text-sm text-slate-600">
                      Describe the work done and attach clear after-repair photos. You will submit it for citizen
                      verification as the next step.
                    </p>
                    <Field label="Resolution note" htmlFor="off-resolve-note" required>
                      <Textarea
                        id="off-resolve-note"
                        rows={3}
                        placeholder="For example: The pothole was filled, compacted and sealed with fresh asphalt."
                        value={resolveNote}
                        onChange={(e) => setResolveNote(e.target.value)}
                      />
                    </Field>
                    {photoInput('After-repair photos', setResolveFiles, resolveFiles, 'off-resolve-files')}
                    {resolveFiles.length === 0 && !hasAfterPhoto && (
                      <Alert tone="warning">
                        No after-repair photo is attached yet. Add at least one clear after photo. Missing evidence can
                        create a closure review flag for administrators.
                      </Alert>
                    )}
                    <Button onClick={resolveComplaint} loading={resolveBusy}>
                      Mark work as completed
                    </Button>
                  </div>
                )}

                {perm.canAddEvidence && (
                  <div className="space-y-3 p-5">
                    <h3 className="text-sm font-semibold text-navy-900">Add evidence photos</h3>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Evidence type" htmlFor="off-evidence-kind">
                        <Select id="off-evidence-kind" value={evidenceKind} onChange={(e) => setEvidenceKind(e.target.value as typeof evidenceKind)}>
                          <option value="after">After repair (repair evidence)</option>
                          <option value="progress">Work in progress</option>
                          <option value="before">Before repair</option>
                        </Select>
                      </Field>
                      <Field label="Photo note (optional)" htmlFor="off-evidence-note">
                        <Input id="off-evidence-note" value={evidenceNote} onChange={(e) => setEvidenceNote(e.target.value)} placeholder="Short caption" />
                      </Field>
                    </div>
                    {photoInput('Choose photos', setEvidenceFiles, evidenceFiles, 'off-evidence-files')}
                    <Button variant="secondary" onClick={uploadEvidence} loading={evidenceBusy}>
                      <Upload className="h-4 w-4" /> Upload evidence
                    </Button>
                  </div>
                )}

                {perm.canSubmitVerification && (
                  <div className="space-y-3 p-5">
                    <h3 className="text-sm font-semibold text-navy-900">Submit for citizen verification</h3>
                    <ul className="space-y-1.5 text-sm">
                      <li className={hasAfterPhoto ? 'text-brand-800' : 'font-medium text-amber-800'}>
                        {hasAfterPhoto ? '✓' : '!'} After-repair photo: {hasAfterPhoto ? 'attached' : 'missing'}
                      </li>
                      <li className={complaint.resolutionNote && complaint.resolutionNote.trim().length >= 10 ? 'text-brand-800' : 'font-medium text-amber-800'}>
                        {complaint.resolutionNote && complaint.resolutionNote.trim().length >= 10 ? '✓' : '!'} Resolution note:{' '}
                        {complaint.resolutionNote && complaint.resolutionNote.trim().length >= 10 ? 'recorded' : 'missing or too short'}
                      </li>
                    </ul>
                    {(!hasAfterPhoto || !complaint.resolutionNote || complaint.resolutionNote.trim().length < 10) && (
                      <Alert tone="warning">
                        Some accountability checks are not met. You can still submit, but the closure will be flagged for
                        administrator review. It is better to add the evidence first.
                      </Alert>
                    )}
                    <Field label="Note for citizens (optional)" htmlFor="off-submit-note">
                      <Input id="off-submit-note" value={submitNote} onChange={(e) => setSubmitNote(e.target.value)} placeholder="Anything citizens should check" />
                    </Field>
                    <Button onClick={() => setSubmitOpen(true)}>
                      <Send className="h-4 w-4" /> Submit for citizen verification
                    </Button>
                    <p className="text-xs text-slate-500">
                      Officers cannot mark a complaint as Citizen Verified. Citizens decide whether the repair is done.
                    </p>
                  </div>
                )}

                {perm.canResume && (
                  <div className="space-y-3 p-5">
                    <h3 className="text-sm font-semibold text-navy-900">Resume work after rejection</h3>
                    <p className="text-sm text-slate-600">
                      A citizen rejected the repair. Resume work, fix the problem, add new evidence and submit for a new
                      verification round.
                    </p>
                    <Field label="Note (optional)" htmlFor="off-resume-note">
                      <Textarea id="off-resume-note" rows={2} value={resumeNote} onChange={(e) => setResumeNote(e.target.value)} placeholder="What will be done now?" />
                    </Field>
                    <Button onClick={resumeWork} loading={resumeBusy}>
                      <RotateCcw className="h-4 w-4" /> Resume work
                    </Button>
                  </div>
                )}

                {!perm.canAccept &&
                  !perm.canStartWork &&
                  !perm.canAddProgress &&
                  !perm.canResolve &&
                  !perm.canSubmitVerification &&
                  !perm.canResume &&
                  (perm.isAssignedOfficer || !complaint.officer) && (
                    <div className="p-5 text-sm text-slate-600">
                      {complaint.status === 'awaiting_verification' && 'No officer action is needed now. The complaint is waiting for citizen verification.'}
                      {complaint.status === 'citizen_verified' && 'This complaint is closed and Citizen Verified.'}
                      {complaint.status === 'escalated' && 'This complaint is escalated. An administrator must review the escalation first.'}
                      {complaint.status !== 'awaiting_verification' && complaint.status !== 'citizen_verified' && complaint.status !== 'escalated' && 'No officer action is available for the current status.'}
                    </div>
                  )}
              </div>
            </Card>
          )}

          {/* Admin controls */}
          {isAdmin && (
            <Card className="border-sky-200">
              <CardHeader title="Administrator controls" description="Reassign, change priority or move status (valid transitions only)" icon={ShieldAlert} />
              <div className="space-y-3 p-5">
                {adminError && <Alert tone="error">{adminError}</Alert>}
                <Field label="Assign officer" htmlFor="adm-officer" hint="Changing the officer also moves the complaint to that officer's department.">
                  <Select id="adm-officer" value={adminOfficer} onChange={(e) => setAdminOfficer(e.target.value)}>
                    <option value="">Keep current assignment</option>
                    <option value="none">Unassign officer</option>
                    {officers.map((o) => {
                      const dept = typeof o.department === 'object' && o.department ? o.department.name : '';
                      return (
                        <option key={o.id} value={o.id}>
                          {o.name} {dept ? `— ${dept}` : ''} {o.isActive ? '' : '(inactive)'}
                        </option>
                      );
                    })}
                  </Select>
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Change priority" htmlFor="adm-priority">
                    <Select id="adm-priority" value={adminPriority} onChange={(e) => setAdminPriority(e.target.value)}>
                      <option value="">Keep {complaint.priority}</option>
                      <option value="high">High</option>
                      <option value="medium">Medium</option>
                      <option value="low">Low</option>
                    </Select>
                  </Field>
                  <Field label="Change status" htmlFor="adm-status">
                    <Select id="adm-status" value={adminStatus} onChange={(e) => setAdminStatus(e.target.value)}>
                      <option value="">Keep "{statusLabel(complaint.status)}"</option>
                      {nextStatuses.map((s) => (
                        <option key={s} value={s}>
                          {statusLabel(s)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
                <Field label="Note (recorded in the complaint history)" htmlFor="adm-note">
                  <Textarea id="adm-note" rows={2} value={adminNote} onChange={(e) => setAdminNote(e.target.value)} placeholder="Reason for this change" />
                </Field>
                <Button onClick={applyAdminChanges} loading={adminBusy}>
                  Apply changes
                </Button>
                <p className="text-xs leading-relaxed text-slate-500">
                  Administrators cannot set a complaint to Citizen Verified. Only the citizen who filed the complaint
                  can verify the repair. Invalid status changes are rejected by the server.
                </p>
              </div>
            </Card>
          )}

          {isAdmin && complaint.flags && complaint.flags.length > 0 && (
            <Card className="border-amber-300">
              <CardHeader title="Closure review flags" description="Indicators for human review only. Not proof of misconduct." icon={FileWarning} />
              <div className="space-y-3 p-5">
                {complaint.flags.map((f) => (
                  <div key={f.id} className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge className={`${f.riskLevel === 'high' ? 'bg-rose-100 text-rose-800 ring-rose-200' : f.riskLevel === 'medium' ? 'bg-amber-100 text-amber-800 ring-amber-200' : 'bg-slate-100 text-slate-700 ring-slate-200'}`}>
                        {f.riskLevel} risk
                      </Badge>
                      <Badge className="bg-white text-slate-700 ring-slate-200">{f.status.replace('_', ' ')}</Badge>
                      <span className="text-xs text-slate-500">Round {f.round} · {formatDateTime(f.createdAt)}</span>
                    </div>
                    <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-slate-700">
                      {f.reasons.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                    {f.reviewNote && <p className="mt-2 text-xs text-slate-700"><span className="font-semibold">Review note:</span> {f.reviewNote}</p>}
                  </div>
                ))}
                <Link to="/app/admin/suspicious" className="jt-link text-sm">
                  Open the suspicious closure review dashboard
                </Link>
              </div>
            </Card>
          )}

          <Card>
            <CardHeader title="Complaint record" icon={ClipboardList} />
            <div className="px-5 py-3">
              <dl>
                <InfoRow label="Complaint ID"><span className="font-mono">{complaint.complaintId}</span></InfoRow>
                <InfoRow label="Status">{statusLabel(complaint.status)}</InfoRow>
                <InfoRow label="Category">{complaint.category?.name || '—'}</InfoRow>
                <InfoRow label="Department">{complaint.department?.name || 'Not assigned'}</InfoRow>
                <InfoRow label="Officer">
                  {complaint.officer?.name ? (
                    <span className="inline-flex items-center gap-1">
                      <UserRound className="h-3.5 w-3.5 text-slate-400" /> {complaint.officer.name}
                    </span>
                  ) : (
                    'Awaiting assignment'
                  )}
                </InfoRow>
                <InfoRow label="Frontline staff">
                  {complaint.staff?.name ? `${complaint.staff.name}${complaint.staff.designation ? ` · ${complaint.staff.designation}` : ''}` : 'Not assigned'}
                </InfoRow>
                {complaint.complainant && (
                  <InfoRow label="Complainant">
                    {complaint.complainant.name}
                    {complaint.complainant.email ? ` · ${complaint.complainant.email}` : ''}
                  </InfoRow>
                )}
                <InfoRow label="Priority">{complaint.priority}</InfoRow>
                <InfoRow label="Severity">{complaint.severity}</InfoRow>
                <InfoRow label="SLA">
                  <span className="inline-flex items-center gap-1">
                    <Timer className="h-3.5 w-3.5 text-slate-400" /> {formatDateTime(complaint.slaDueAt)} ({formatHours(complaint.slaHours)})
                  </span>
                </InfoRow>
                <InfoRow label="Deadline state">
                  <span className={deadline.tone === 'overdue' ? 'text-rose-700' : deadline.tone === 'soon' ? 'text-amber-700' : 'text-slate-700'}>
                    {deadline.text}
                  </span>
                </InfoRow>
                {complaint.resolvedAt && <InfoRow label="Work completed">{formatDateTime(complaint.resolvedAt)}</InfoRow>}
                {complaint.verificationSubmittedAt && <InfoRow label="Submitted for verification">{formatDateTime(complaint.verificationSubmittedAt)}</InfoRow>}
                {complaint.verifiedAt && <InfoRow label="Citizen verified">{formatDateTime(complaint.verifiedAt)}</InfoRow>}
                {complaint.reopenCount > 0 && <InfoRow label="Reopened">{complaint.reopenCount} time{complaint.reopenCount > 1 ? 's' : ''}</InfoRow>}
                {complaint.rejectionCount > 0 && <InfoRow label="Citizen rejections">{complaint.rejectionCount}</InfoRow>}
              </dl>
            </div>
          </Card>

          {isCitizen && perm?.isOwner && (
            <Card>
              <CardHeader
                title="Submit to an official grievance portal"
                description="Use this when you also want to lodge the issue with a government grievance system."
                icon={ShieldAlert}
              />
              <div className="space-y-4 p-5">
                <Alert tone="warning" title="JanTrack does not auto-submit to government portals">
                  Your complaint is already routed inside JanTrack to its configured department and officer. The official portal is a separate government filing. You must review the summary, complete its form yourself and save the reference number here.
                </Alert>
                <Field label="Government portal" htmlFor="official-portal">
                  <Select
                    id="official-portal"
                    value={officialPortal}
                    onChange={(e) => setOfficialPortal(e.target.value as 'cpgrams' | 'jansunwai_up')}
                  >
                    <option value="cpgrams">CPGRAMS — Central Government / States</option>
                    {isUpComplaint && <option value="jansunwai_up">Jansunwai — Uttar Pradesh</option>}
                  </Select>
                </Field>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="secondary" onClick={copyOfficialSummary}>
                    Copy complaint summary
                  </Button>
                  <Button type="button" onClick={openOfficialPortal} loading={officialBusy}>
                    Open official portal
                  </Button>
                </div>
                <p className="text-xs leading-relaxed text-slate-500">
                  CPGRAMS: <a className="jt-link" href="https://pgportal.gov.in/" target="_blank" rel="noreferrer">pgportal.gov.in</a>.
                  {isUpComplaint ? <> Uttar Pradesh Jansunwai: <a className="jt-link" href="https://jansunwai.up.nic.in/" target="_blank" rel="noreferrer">jansunwai.up.nic.in</a>.</> : null}
                  The government portal decides eligibility, routing and its own registration number.
                </p>

                <div className="border-t border-slate-200 pt-4">
                  <Field label="Government reference / registration number" htmlFor="official-reference">
                    <Input
                      id="official-reference"
                      value={officialReference}
                      onChange={(e) => setOfficialReference(e.target.value)}
                      placeholder="Enter the number after you lodge the complaint"
                      maxLength={100}
                    />
                  </Field>
                  <div className="mt-2">
                    <Button type="button" size="sm" variant="secondary" onClick={saveOfficialReference} loading={officialBusy}>
                      Save government reference
                    </Button>
                  </div>
                  <p className="mt-2 text-xs text-slate-500">
                    JanTrack records the number you enter; it cannot independently confirm the government portal submission.
                  </p>
                </div>

                {(complaint.officialSubmissions || []).length > 0 && (
                  <div className="space-y-2 border-t border-slate-200 pt-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Your government portal records</p>
                    {complaint.officialSubmissions!.map((item) => (
                      <div key={item.id} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-navy-900">{item.portal === 'cpgrams' ? 'CPGRAMS' : 'UP Jansunwai'}</span>
                          <Badge className={item.status === 'submitted' ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : 'bg-amber-50 text-amber-800 ring-amber-200'}>
                            {item.status === 'submitted' ? 'Reference recorded' : 'Portal opened'}
                          </Badge>
                        </div>
                        {item.referenceNumber && <p className="mt-1 font-mono text-xs">Reference: {item.referenceNumber}</p>}
                        <p className="mt-1 text-xs text-slate-500">
                          {item.submittedAt ? `Recorded ${formatDateTime(item.submittedAt)}` : `Started ${formatDateTime(item.startedAt)}`}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Card>
          )}

          <Card>
            <CardHeader title="Location" icon={MapPin} />
            <div className="space-y-3 p-5">
              <p className="text-sm leading-relaxed text-navy-900">
                {[complaint.location?.address, complaint.location?.area, complaint.location?.district, complaint.location?.state, complaint.location?.pincode]
                  .filter(Boolean)
                  .join(', ') || 'Address description not provided.'}
              </p>
              {hasLocation && (
                <>
                  <MapView
                    height="240px"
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
                  <p className="text-xs text-slate-500">Coordinates: {complaint.location.lat.toFixed(5)}, {complaint.location.lng.toFixed(5)}</p>
                </>
              )}
            </div>
          </Card>
        </div>
      </div>

      {/* ---------------- Dialogs ---------------- */}
      <ConfirmDialog
        open={verifyOpen}
        title="Verify this repair?"
        description="You confirm that the repair is done properly. Your verification marks the complaint Citizen Verified. You can vote once on each repair round."
        confirmLabel="Yes, verify the repair"
        loading={voteBusy}
        onCancel={() => setVerifyOpen(false)}
        onConfirm={() => submitVote('verified')}
      >
        <Field label="Comment (optional)" htmlFor="verify-comment">
          <Textarea id="verify-comment" rows={3} placeholder="For example: Checked on site. The road is level now." value={voteComment} onChange={(e) => setVoteComment(e.target.value)} />
        </Field>
      </ConfirmDialog>

      <Modal
        open={partialOpen}
        title="Report a partly fixed repair"
        onClose={() => setPartialOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setPartialOpen(false)} disabled={voteBusy}>
              Cancel
            </Button>
            <Button variant="danger" loading={voteBusy} onClick={() => submitVote('partially_fixed')} disabled={voteComment.trim().length < 3}>
              Submit partial feedback
            </Button>
          </>
        }
      >
        <Alert tone="warning" className="mb-3">
          Partial feedback is recorded and may trigger review or reopening when enough citizens agree.
        </Alert>
        <Field label="What is still wrong?" htmlFor="partial-comment" required>
          <Textarea
            id="partial-comment"
            rows={3}
            placeholder="For example: Half of the pothole was filled, but the rest is still open."
            value={voteComment}
            onChange={(e) => setVoteComment(e.target.value)}
          />
        </Field>
      </Modal>

      <Modal
        open={notFixedOpen}
        title="Report that the repair is not fixed"
        onClose={() => setNotFixedOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setNotFixedOpen(false)} disabled={voteBusy}>
              Cancel
            </Button>
            <Button variant="danger" loading={voteBusy} onClick={() => submitVote('not_fixed')} disabled={voteComment.trim().length < 3}>
              Submit not-fixed feedback
            </Button>
          </>
        }
      >
        <Alert tone="warning" className="mb-3">
          Not-fixed feedback is recorded for administrator review. It does not by itself accuse the department of wrongdoing.
        </Alert>
        <Field label="Why is the repair not acceptable?" htmlFor="notfixed-comment" required>
          <Textarea
            id="notfixed-comment"
            rows={3}
            placeholder="For example: The pothole is still open and the road is dangerous."
            value={voteComment}
            onChange={(e) => setVoteComment(e.target.value)}
          />
        </Field>
      </Modal>

      <Modal
        open={escalateOpen}
        title="Request escalation"
        onClose={() => setEscalateOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEscalateOpen(false)} disabled={escalateBusy}>
              Cancel
            </Button>
            <Button loading={escalateBusy} onClick={submitEscalation}>
              Send escalation request
            </Button>
          </>
        }
      >
        <Field label="Why does this complaint need administrator review?" htmlFor="escalate-reason" required>
          <Textarea
            id="escalate-reason"
            rows={4}
            placeholder="For example: The deadline has passed and no work has started."
            value={escalateReason}
            onChange={(e) => setEscalateReason(e.target.value)}
          />
        </Field>
        <p className="mt-2 text-xs text-slate-500">An administrator will accept or reject the request with a note. You will get a notification.</p>
      </Modal>

      <ConfirmDialog
        open={submitOpen}
        title="Submit this repair for citizen verification?"
        description={'The complaint moves to "Awaiting Citizen Verification". The citizen who filed it is notified and verifies the repair. One verification closes it. Any rejection reopens it. Officers cannot close the complaint themselves.'}
        confirmLabel="Submit for verification"
        loading={submitBusy}
        onCancel={() => setSubmitOpen(false)}
        onConfirm={submitForVerification}
      >
        {(!hasAfterPhoto || !complaint.resolutionNote || complaint.resolutionNote.trim().length < 10) && (
          <Alert tone="warning">
            Evidence is incomplete (missing after photo or a clear resolution note). The closure will be flagged for
            administrator review.
          </Alert>
        )}
      </ConfirmDialog>
    </div>
  );
}

function ClipboardIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect width="8" height="4" x="8" y="2" rx="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <path d="M12 11h4" />
      <path d="M12 16h4" />
      <path d="M8 11h.01" />
      <path d="M8 16h.01" />
    </svg>
  );
}

export { PlayCircle, ImagePlus };
