export const STATUS_LABELS: Record<string, string> = {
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

export const STATUS_STYLES: Record<string, string> = {
  submitted: 'bg-slate-100 text-slate-700 ring-slate-200',
  under_review: 'bg-amber-50 text-amber-800 ring-amber-200',
  assigned: 'bg-sky-50 text-sky-800 ring-sky-200',
  in_progress: 'bg-indigo-50 text-indigo-800 ring-indigo-200',
  marked_resolved: 'bg-teal-50 text-teal-800 ring-teal-200',
  awaiting_verification: 'bg-violet-50 text-violet-800 ring-violet-200',
  citizen_verified: 'bg-brand-50 text-brand-800 ring-brand-200',
  reopened: 'bg-orange-50 text-orange-800 ring-orange-200',
  escalated: 'bg-rose-50 text-rose-800 ring-rose-200',
};

export const PRIORITY_LABELS: Record<string, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

export const PRIORITY_STYLES: Record<string, string> = {
  high: 'bg-rose-50 text-rose-700 ring-rose-200',
  medium: 'bg-amber-50 text-amber-800 ring-amber-200',
  low: 'bg-slate-100 text-slate-700 ring-slate-200',
};

export const SEVERITY_LABELS: Record<string, string> = {
  minor: 'Minor',
  moderate: 'Moderate',
  major: 'Major',
  critical: 'Critical',
};

export function statusLabel(status: string): string {
  return STATUS_LABELS[status] || status;
}

export function formatDateTime(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDate(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
}

export function timeAgo(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value).getTime();
  if (Number.isNaN(d)) return '—';
  const diff = Date.now() - d;
  const future = diff < 0;
  const abs = Math.abs(diff);
  const mins = Math.round(abs / 60000);
  const hours = Math.round(abs / 3600000);
  const days = Math.round(abs / 86400000);
  let text: string;
  if (mins < 1) return 'just now';
  if (mins < 60) text = `${mins} min`;
  else if (hours < 24) text = `${hours} hr`;
  else if (days < 30) text = `${days} day${days === 1 ? '' : 's'}`;
  else {
    const months = Math.round(days / 30);
    text = `${months} month${months === 1 ? '' : 's'}`;
  }
  return future ? `in ${text}` : `${text} ago`;
}

export interface DeadlineInfo {
  overdue: boolean;
  text: string;
  tone: 'ok' | 'soon' | 'overdue' | 'done';
}

const DONE_STATUSES = ['citizen_verified'];
const NOT_OVERDUE = ['awaiting_verification', 'citizen_verified'];

export function deadlineInfo(slaDueAt: string, status: string): DeadlineInfo {
  if (DONE_STATUSES.includes(status)) return { overdue: false, text: 'Closed', tone: 'done' };
  if (NOT_OVERDUE.includes(status)) return { overdue: false, text: 'With citizens', tone: 'ok' };
  const due = new Date(slaDueAt).getTime();
  const diff = due - Date.now();
  if (diff < 0) {
    const days = Math.floor(-diff / 86400000);
    const hours = Math.floor((-diff % 86400000) / 3600000);
    return { overdue: true, text: days >= 1 ? `Overdue by ${days}d ${hours}h` : `Overdue by ${Math.max(1, hours)}h`, tone: 'overdue' };
  }
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  if (diff <= 86400000) return { overdue: false, text: `Due in ${hours}h`, tone: 'soon' };
  return { overdue: false, text: `Due in ${days}d`, tone: 'ok' };
}

export function isOverdue(slaDueAt: string, status: string): boolean {
  return deadlineInfo(slaDueAt, status).overdue;
}

export function formatMonth(key: string): string {
  const [y, m] = key.split('-').map(Number);
  if (!y || !m) return key;
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(undefined, { month: 'short', year: '2-digit', timeZone: 'UTC' });
}

export function formatHours(hours?: number | null): string {
  if (hours === null || hours === undefined || Number.isNaN(hours)) return '—';
  if (hours < 24) return `${hours.toFixed(1)} h`;
  const days = hours / 24;
  return `${days.toFixed(1)} days`;
}

export function initials(name?: string): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function assetUrl(url: string): string {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) return url;
  return url;
}

export function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}
