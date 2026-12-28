export type Role = 'citizen' | 'officer' | 'frontline' | 'admin';

export interface DepartmentRef {
  id: string;
  name: string;
  code: string;
}

export interface Address {
  line?: string;
  area?: string;
  localityId?: string;
  district?: string;
  state?: string;
  pincode?: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  phone?: string;
  department?: DepartmentRef | string | null;
  designation?: string;
  address?: Address;
  isActive: boolean;
  isDemo: boolean;
  mustChangePassword?: boolean;
  residenceStatus?: string;
  lastLoginAt?: string | null;
  createdAt?: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string;
  keywords?: string[];
  basePriority?: 'high' | 'medium' | 'low';
  department?: DepartmentRef | { id: string; name: string; code: string; isActive?: boolean };
  slaHours?: Record<string, number>;
  isActive?: boolean;
  complaintCount?: number;
}

export interface Department {
  id: string;
  name: string;
  code: string;
  description?: string;
  slaHours: { high: number; medium: number; low: number };
  isActive?: boolean;
  isDemonstration?: boolean;
  officerCount?: number;
  complaintCount?: number;
}

export interface EvidenceImage {
  id?: string;
  url: string;
  kind: 'before' | 'progress' | 'after';
  storage?: string;
  uploadedAt?: string;
  note?: string;
}

export interface TimelineEvent {
  id: string;
  fromStatus: string | null;
  toStatus: string;
  action: string;
  changedByName: string;
  changedByRole: string;
  note: string;
  createdAt: string;
}

export interface VerificationVote {
  id: string;
  displayName: string;
  decision: 'verified' | 'partially_fixed' | 'not_fixed' | 'rejected';
  comment: string;
  isComplainant: boolean;
  round: number;
  createdAt: string;
}

export interface OfficialPortalSubmission {
  id: string;
  portal: 'cpgrams' | 'jansunwai_up';
  status: 'started' | 'submitted';
  referenceNumber: string;
  startedAt: string;
  submittedAt: string | null;
}

export interface Complaint {
  id: string;
  complaintId: string;
  title: string;
  description: string;
  category: { id: string; name: string; slug?: string } | null;
  department: { id: string; name: string; code: string } | null;
  officer?: { name: string; designation?: string } | null;
  staff?: { id: string; name: string; designation?: string } | null;
  frontlineCompletionNote?: string;
  frontlineCompletionAt?: string | null;
  priority: 'high' | 'medium' | 'low';
  severity: 'minor' | 'moderate' | 'major' | 'critical';
  status: string;
  isDemo: boolean;
  location: {
    lat: number;
    lng: number;
    address: string;
    area: string;
    district: string;
    state: string;
    pincode: string;
  };
  images: EvidenceImage[];
  aiSource: string;
  summary: string;
  resolutionNote: string;
  slaHours: number;
  slaDueAt: string;
  createdAt: string;
  updatedAt: string;
  assignedAt: string | null;
  resolvedAt: string | null;
  verificationSubmittedAt: string | null;
  verifiedAt: string | null;
  reopenedAt: string | null;
  verificationRound: number;
  verifiedCount: number;
  rejectedCount: number;
  reopenCount: number;
  rejectionCount: number;
  verificationRequired: number;
  votes: VerificationVote[];
  timeline: TimelineEvent[];
  officialSubmissions?: OfficialPortalSubmission[];
  // Detail-only fields
  complainant?: { id: string; name: string; email?: string; isDemo: boolean } | null;
  ai?: {
    source: string;
    categoryName: string;
    suggestedDepartment: string;
    suggestedPriority: string;
    severity: string;
    summary: string;
    improvedTitle: string;
    improvedDescription: string;
    confidence: number | null;
    reasoning: string;
    analyzedAt: string | null;
  };
  flags?: Array<{
    id: string;
    round: number;
    reasons: string[];
    score: number;
    riskLevel: string;
    status: string;
    reviewNote: string;
    createdAt: string;
  }>;
  permissions?: {
    isOwner: boolean;
    isAssignedOfficer: boolean;
    sameDepartment: boolean;
    canVerify: boolean;
    hasVerifiedThisRound: boolean;
    canEscalate: boolean;
    canAccept: boolean;
    canStartWork: boolean;
    canAddProgress: boolean;
    canResolve: boolean;
    canSubmitVerification: boolean;
    canResume: boolean;
    canAddEvidence: boolean;
    canAdminEdit: boolean;
    isAssignedStaff?: boolean;
    canFrontlineProgress?: boolean;
    canFrontlineEvidence?: boolean;
    canFrontlineComplete?: boolean;
  };
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  link: string | null;
  complaintId: string | null;
  read: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface AiAnalysis {
  source: 'gemini' | 'fallback';
  categoryId: string | null;
  categoryName: string;
  suggestedDepartment: string;
  suggestedPriority: 'high' | 'medium' | 'low';
  severity: 'minor' | 'moderate' | 'major' | 'critical';
  summary: string;
  improvedTitle: string;
  improvedDescription: string;
  confidence: number;
  reasoning: string;
}

export interface Place {
  lat: number;
  lng: number;
  displayName?: string;
  address: string;
  area: string;
  district: string;
  state: string;
  pincode: string;
  tehsil?: string;
  /** True when the user set this place manually instead of using GPS. */
  manual?: boolean;
}
