export const ROLES = ['citizen', 'officer', 'frontline', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export const PRIORITIES = ['high', 'medium', 'low'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const SEVERITIES = ['minor', 'moderate', 'major', 'critical'] as const;
export type Severity = (typeof SEVERITIES)[number];

export const STATUSES = [
  'submitted',
  'under_review',
  'assigned',
  'in_progress',
  'marked_resolved',
  'awaiting_verification',
  'citizen_verified',
  'reopened',
  'escalated',
] as const;
export type ComplaintStatus = (typeof STATUSES)[number];

/** Statuses where the department still has work to do. */
export const OPEN_STATUSES: ComplaintStatus[] = [
  'under_review',
  'assigned',
  'in_progress',
  'marked_resolved',
  'reopened',
  'escalated',
];

/** Statuses that count as overdue when the SLA deadline has passed. */
export const OVERDUE_STATUSES: ComplaintStatus[] = [
  'under_review',
  'assigned',
  'in_progress',
  'marked_resolved',
  'reopened',
  'escalated',
];

export const ACTIVE_STATUSES: ComplaintStatus[] = [
  'submitted',
  'under_review',
  'assigned',
  'in_progress',
  'marked_resolved',
  'awaiting_verification',
  'reopened',
  'escalated',
];

/** Valid status transitions. Enforced on the server for every status change. */
export const TRANSITIONS: Record<ComplaintStatus, ComplaintStatus[]> = {
  submitted: ['under_review', 'assigned', 'escalated'],
  under_review: ['assigned', 'in_progress', 'escalated'],
  assigned: ['in_progress', 'under_review', 'escalated'],
  in_progress: ['marked_resolved', 'escalated'],
  marked_resolved: ['awaiting_verification', 'in_progress', 'reopened', 'escalated'],
  awaiting_verification: ['citizen_verified', 'reopened', 'escalated'],
  reopened: ['in_progress', 'assigned', 'escalated'],
  escalated: ['reopened', 'under_review', 'in_progress', 'assigned', 'marked_resolved', 'awaiting_verification'],
  citizen_verified: [],
};

export const DEFAULT_SLA_HOURS: Record<Priority, number> = {
  high: 24,
  medium: 72,
  low: 168,
};

export const STATUS_LABELS: Record<ComplaintStatus, string> = {
  submitted: 'Submitted',
  under_review: 'Under Review',
  assigned: 'Assigned',
  in_progress: 'In Progress',
  marked_resolved: 'Marked Resolved',
  awaiting_verification: 'Awaiting Citizen Verification',
  citizen_verified: 'Citizen Verified',
  reopened: 'Reopened',
  escalated: 'Escalated',
};

export const EVIDENCE_KINDS = ['before', 'progress', 'after'] as const;
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];

export const SUSPICIOUS_STATUSES = ['pending', 'under_review', 'dismissed', 'confirmed'] as const;
export type SuspiciousStatus = (typeof SUSPICIOUS_STATUSES)[number];
export const RISK_LEVELS = ['low', 'medium', 'high'] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];

export const VERIFICATION_DECISIONS = ['verified', 'partially_fixed', 'not_fixed'] as const;
export type VerificationDecision = (typeof VERIFICATION_DECISIONS)[number];
export const NEGATIVE_DECISIONS: VerificationDecision[] = ['partially_fixed', 'not_fixed'];
export const NEGATIVE_OUTCOME_POLICIES = ['reopen', 'admin_review'] as const;
export type NegativeOutcomePolicy = (typeof NEGATIVE_OUTCOME_POLICIES)[number];
export const VERIFICATION_ELIGIBILITY_LEVELS = ['registered', 'verified'] as const;
export type VerificationEligibilityLevel = (typeof VERIFICATION_ELIGIBILITY_LEVELS)[number];

export const DEFAULT_SETTINGS = {
  verificationQuorum: 1,
  negativeDisputeThreshold: 2,
  negativeOutcomePolicy: 'reopen' as NegativeOutcomePolicy,
  verificationEligibility: 'registered' as VerificationEligibilityLevel,
  maxVerificationCycles: 3,
  verificationWindowHours: 72,
  minVoterAccountAgeHours: 24,
  maxVotesPerDayPerCitizen: 10,
  voteBurstThreshold: 5,
  suspiciousFastResolveHours: 6,
  suspiciousRepeatThreshold: 3,
  suspiciousReopenThreshold: 2,
  publicExplorerEnabled: true,
} as const;

export type PlatformSettings = {
  verificationQuorum: number;
  negativeDisputeThreshold: number;
  negativeOutcomePolicy: NegativeOutcomePolicy;
  verificationEligibility: VerificationEligibilityLevel;
  maxVerificationCycles: number;
  verificationWindowHours: number;
  minVoterAccountAgeHours: number;
  maxVotesPerDayPerCitizen: number;
  voteBurstThreshold: number;
  suspiciousFastResolveHours: number;
  suspiciousRepeatThreshold: number;
  suspiciousReopenThreshold: number;
  publicExplorerEnabled: boolean;
};

export const MAX_COMPLAINT_IMAGES = 4;
export const MAX_EVIDENCE_UPLOAD = 4;
