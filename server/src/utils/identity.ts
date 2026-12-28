import { maskedName } from '../models/User';

export const PUBLIC_ACTOR_LABEL: Record<string, string> = {
  system: 'JanTrack system',
  admin: 'Administrator',
  officer: 'Department officer',
  frontline: 'Frontline staff',
  citizen: 'Citizen',
};

export type ViewerRelation = 'admin' | 'owner' | 'officer' | 'citizen';

/** Describes how the viewer relates to a complaint for identity masking. */
export function viewerRelation(
  viewer: { id: string; role: string },
  complaint: any
): ViewerRelation {
  if (viewer.role === 'admin') return 'admin';
  if (viewer.role === 'officer' || viewer.role === 'frontline') return 'officer';
  const rawCitizen = complaint?.citizen;
  const ownerId =
    typeof rawCitizen === 'string'
      ? rawCitizen
      : rawCitizen && rawCitizen._id
        ? String(rawCitizen._id)
        : '';
  if (viewer.role === 'citizen' && ownerId && ownerId === viewer.id) return 'owner';
  return 'citizen';
}

/**
 * Returns the actor name that a viewer may see in a complaint timeline.
 * - Admin and complaint owner: full stored actor names.
 * - Department officer: full officer/admin names, but citizen actors stay "Citizen".
 * - Any other citizen (for example a same-area neighbour): citizen actors stay
 *   "Citizen" and officer names are masked.
 */
export function actorDisplayName(history: any, relation: ViewerRelation): string {
  const role = history?.changedByRole || 'system';
  const stored = history?.changedByName || '';
  if (relation === 'admin' || relation === 'owner') {
    return stored || PUBLIC_ACTOR_LABEL[role] || 'System';
  }
  if (relation === 'officer') {
    return role === 'citizen' ? 'Citizen' : stored || PUBLIC_ACTOR_LABEL[role] || 'System';
  }
  if (role === 'citizen') return 'Citizen';
  if (role === 'officer') return stored ? maskedName(stored) : PUBLIC_ACTOR_LABEL.officer;
  return PUBLIC_ACTOR_LABEL[role] || 'System';
}

export interface ComplaintActorName {
  name: string;
  role: string;
}

/** Collects actor names that may appear in stored timeline notes. */
export function collectComplaintActors(complaint: any, history?: any[]): ComplaintActorName[] {
  const found = new Map<string, ComplaintActorName>();
  for (const row of history || []) {
    const role = row?.changedByRole;
    const name = row?.changedByName;
    if (name && role && ['citizen', 'officer', 'frontline', 'admin'].includes(role)) {
      found.set(name, { name, role });
    }
  }
  const officer = complaint?.assignedOfficer;
  if (officer && typeof officer === 'object' && officer.name) {
    found.set(officer.name, { name: officer.name, role: 'officer' });
  }
  return Array.from(found.values());
}

/**
 * Removes full personal names from a stored timeline note for viewers who are
 * not allowed to see them. Notes can contain names written by older code or
 * seed data (for example "Assigned to Arjun Mehta for acceptance").
 */
export function sanitizeTimelineNote(
  note: string,
  actors: ComplaintActorName[],
  relation: ViewerRelation | 'public'
): string {
  if (!note) return '';
  if (relation === 'admin' || relation === 'owner') return note;
  let result = note;
  const sorted = [...actors]
    .filter((actor) => actor.name.trim().length >= 2)
    .sort((a, b) => b.name.length - a.name.length);
  for (const actor of sorted) {
    let replacement: string;
    if (relation === 'public') {
      replacement = PUBLIC_ACTOR_LABEL[actor.role] || 'System';
    } else if (relation === 'officer') {
      if (actor.role !== 'citizen') continue;
      replacement = 'Citizen';
    } else if (actor.role === 'citizen') {
      replacement = 'Citizen';
    } else if (actor.role === 'officer') {
      replacement = maskedName(actor.name);
    } else {
      replacement = PUBLIC_ACTOR_LABEL[actor.role] || 'System';
    }
    result = result.split(actor.name).join(replacement);
  }
  return result;
}
