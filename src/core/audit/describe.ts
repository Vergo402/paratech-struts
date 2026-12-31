import {
  ADMIN_ROLE_ID,
  DEFAULT_ROLE_ID,
  type DeployedBom,
  type FieldShoreEvent,
  type OrgResourceRef,
  type ShorePoint,
  type ShorePointStatus,
} from '@core/schema';
import { STATUS_LABELS } from '@core/shorepoint';
import { divisionLabel } from '@core/operation';
import { buildDefaultTree } from '@core/org';

// core/audit — pure presentation of the two append-only trails the Audit Log reads
// (#211): the operations EVENT log (Incident view) and the governance AUDIT node
// (Administrative view). No React, no data layer — fed the raw rows, returns display
// rows. Each event/entry carries only `by` (the per-device uid) + `at`; role-at-time
// is NOT persisted on events (event.ts), so attribution is best-effort current
// resolution at the UI, never fabricated here.

// The Fixed Status Rule (A3-15, #585): a status color means that status and nothing else, and
// red means an open hazard. Every other badge is neutral; its word carries the meaning.
export type AuditTone = 'neutral' | 'danger' | 'status';

export interface AuditRow {
  id: string;
  at: number; //      epoch ms
  by: string; //      the acting device uid (compared to the viewer's uid for "You")
  actor?: string; //  best-effort display name: a device's roster label (Incident) or
  //                  the denormalized admin name (Administrative); undefined → degrade
  badge: string; //   short action-type label, e.g. "Status"
  tone: AuditTone;
  status?: ShorePointStatus; // tone 'status' only: the status whose color the badge takes
  text: string; //    the one-line action
  detail?: string; // optional second line, shown when the row is expanded
  noEffect?: boolean; // #499 — the change lost a race and never took effect (text carries "— no effect")
}

// The governance audit entry written by departmentService.appendAudit — a coarse,
// non-Zod shape (rules validate only id/type/at/by; the rest is denormalized detail).
export interface AuditEntry {
  id: string;
  type: string;
  at: number;
  by: string;
  actor?: string; //     the acting admin's display name (denormalized at write)
  targetUid?: string;
  roleId?: string;
  roleName?: string;
  reassigned?: number;
}

// ---- shared label resolution (built from the event list itself) ----------------

export function spLabelFromPoint(sp: ShorePoint): string {
  const grp = sp.groupIndex && sp.groupTotal ? ` (${sp.groupIndex}/${sp.groupTotal})` : '';
  if (sp.seq) return `Shore point ${sp.seq}${grp}`;
  const loc = [sp.building, divisionLabel(sp.division), sp.area].filter(Boolean).join(' ');
  return (sp.label?.trim() || loc || 'a shore point') + grp;
}

function resName(r: OrgResourceRef): string {
  return r.label || r.value;
}

function bomSummary(bom: DeployedBom): string {
  const n = { strut: 0, plate: 0, extension: 0 };
  for (const c of bom) {
    if (c.role === 'strut') n.strut++;
    else if (c.role === 'extension') n.extension++;
    else n.plate++;
  }
  const parts: string[] = [];
  if (n.strut) parts.push(`${n.strut} strut${n.strut === 1 ? '' : 's'}`);
  if (n.plate) parts.push(`${n.plate} plate${n.plate === 1 ? '' : 's'}`);
  if (n.extension) parts.push(`${n.extension} extension${n.extension === 1 ? '' : 's'}`);
  return parts.join(', ');
}

interface Ctx {
  sp: (id: string) => string;
  pos: (id: string) => string;
  haz: (id: string) => string;
  who: (uid: string) => string | undefined;
}

function buildCtx(events: FieldShoreEvent[], opId: string): Ctx {
  const sp = new Map<string, string>();
  const pos = new Map<string, string>();
  const haz = new Map<string, string>();
  const who = new Map<string, string>(); // device uid → its roster label (best-effort actor)
  // Seed the default ICS tree titles (deterministic, no migration) so events that
  // reference a seeded node (never re-added) still resolve to a spelled-out title.
  for (const p of Object.values(buildDefaultTree(opId))) pos.set(p.id, p.title);
  for (const e of events) {
    if (e.type === 'ShorePointAdded') sp.set(e.shorePoint.id, spLabelFromPoint(e.shorePoint));
    else if (e.type === 'PositionAdded') pos.set(e.position.id, e.position.title);
    else if (e.type === 'PositionRenamed') pos.set(e.positionId, e.title);
    else if (e.type === 'HazardLogged') haz.set(e.hazard.id, e.hazard.location);
    // A device that was assigned to a position carries a roster label — the only
    // name an event log holds for `by` (events store no actor name; role-at-time
    // isn't persisted). Last assignment wins.
    else if (e.type === 'ResourceAssigned' && e.resource.ref === 'device') who.set(e.resource.value, e.resource.label);
  }
  return {
    sp: (id) => sp.get(id) ?? 'a shore point',
    pos: (id) => pos.get(id) ?? 'a position',
    haz: (id) => haz.get(id) ?? 'a hazard',
    who: (uid) => who.get(uid),
  };
}

type Described = Pick<AuditRow, 'badge' | 'tone' | 'status' | 'text' | 'detail'>;

// One event → its display row. Exhaustive over the FieldShoreEvent union; the
// `default` is a typed-`never` backstop so a new event type fails the build here.
function describeOne(e: FieldShoreEvent, c: Ctx): Described {
  switch (e.type) {
    case 'OperationCreated':
      return { badge: 'Operation', tone: 'neutral', text: `Operation “${e.name}” started` };
    case 'OperationEdited':
      return { badge: 'Operation', tone: 'neutral', text: 'Operation details updated' };
    case 'OperationEnded':
      return { badge: 'Operation', tone: 'neutral', text: 'Operation ended' };
    case 'OperationReopened':
      return { badge: 'Operation', tone: 'neutral', text: 'Operation re-opened' };
    case 'DivisionAdded':
      return { badge: 'Structure', tone: 'neutral', text: `Division added: ${divisionLabel(String(e.division))}` };
    case 'SawAdded':
      return { badge: 'Cutting', tone: 'neutral', text: `Saw ${e.sawId} added to the Cutting Station` };
    case 'OperationPeriodStarted':
      return {
        badge: 'Op period',
        tone: 'neutral',
        text: `Operational period ${e.periodNumber} started`,
        detail: e.iapRef ? `IAP ${e.iapRef}` : undefined,
      };
    case 'ShorePointAdded':
      return {
        badge: 'Shore point',
        tone: 'neutral',
        text: `${c.sp(e.shorePoint.id)} added`,
        detail: [e.shorePoint.shoreType, [e.shorePoint.building, divisionLabel(e.shorePoint.division), e.shorePoint.area].filter(Boolean).join(' ')].filter(Boolean).join(' · '),
      };
    case 'ShorePointEdited':
      return { badge: 'Shore point', tone: 'neutral', text: `${c.sp(e.spId)} edited`, detail: Object.keys(e.patch).join(', ') || undefined };
    case 'ShorePointDeleted':
      return { badge: 'Shore point', tone: 'neutral', text: `${c.sp(e.spId)} ${e.hard ? 'removed' : 'deleted'}` };
    case 'ShorePointRestored':
      return { badge: 'Shore point', tone: 'neutral', text: `${c.sp(e.spId)} restored` };
    case 'ShorePointStatusChanged':
      return {
        badge: 'Status',
        tone: 'status',
        status: e.to,
        text: `${c.sp(e.spId)} → ${STATUS_LABELS[e.to]}`,
        detail: `from ${STATUS_LABELS[e.from]}`,
      };
    case 'CuttingClaimed':
      return { badge: 'Cutting', tone: 'neutral', text: `Saw ${e.sawId} claimed the cut on ${c.sp(e.spId)}` };
    case 'StrutDeployed':
      return { badge: 'Equipment', tone: 'neutral', text: `Strut deployed to ${c.sp(e.spId)}` };
    case 'StrutReturned':
      return { badge: 'Equipment', tone: 'neutral', text: `Strut returned from ${c.sp(e.spId)}` };
    case 'EquipmentDeployed':
      return { badge: 'Equipment', tone: 'neutral', text: `Equipment deployed to ${c.sp(e.spId)}`, detail: bomSummary(e.deployedBom) || undefined };
    case 'EquipmentReturned':
      return { badge: 'Equipment', tone: 'neutral', text: `Equipment returned from ${c.sp(e.spId)}` };
    case 'EquipmentReclaimed':
      return { badge: 'Equipment', tone: 'neutral', text: `Equipment returned (final) from ${c.sp(e.spId)}` };
    case 'ComponentResourced':
      return { badge: 'Equipment', tone: 'neutral', text: `Re-sourced a component on ${c.sp(e.spId)}`, detail: `now from ${e.source}` };
    case 'PositionAdded':
      return { badge: 'Org', tone: 'neutral', text: `Position added: ${e.position.title}` };
    case 'PositionRemoved':
      return { badge: 'Org', tone: 'neutral', text: `Position removed: ${c.pos(e.positionId)}` };
    case 'PositionRenamed':
      return { badge: 'Org', tone: 'neutral', text: `Position renamed to “${e.title}”` };
    case 'PositionReparented':
      return { badge: 'Org', tone: 'neutral', text: `${c.pos(e.positionId)} moved under ${c.pos(e.newParentId)}` };
    case 'PositionReordered':
      return { badge: 'Org', tone: 'neutral', text: `${c.pos(e.positionId)} reordered` };
    case 'ResourceAssigned':
      return { badge: 'Org', tone: 'neutral', text: `${resName(e.resource)} assigned to ${c.pos(e.positionId)}` };
    case 'ResourceCleared':
      return {
        badge: 'Org',
        tone: 'neutral',
        text: e.resource ? `${resName(e.resource)} cleared from ${c.pos(e.positionId)}` : `Assignments cleared from ${c.pos(e.positionId)}`,
      };
    case 'MyRoleSet':
      return { badge: 'Org', tone: 'neutral', text: e.positionId ? `Set own ICS position: ${c.pos(e.positionId)}` : 'Cleared own ICS position' };
    case 'CommandTransferInitiated':
      return { badge: 'Command', tone: 'neutral', text: `Command transfer initiated → ${resName(e.toResource)}` };
    case 'CommandTransferAccepted':
      return { badge: 'Command', tone: 'neutral', text: 'Command transfer accepted' };
    case 'CommandTransferDeclined':
      return { badge: 'Command', tone: 'neutral', text: 'Command transfer declined' };
    case 'CommandTransferCancelled':
      return { badge: 'Command', tone: 'neutral', text: 'Command transfer cancelled' };
    case 'HazardLogged':
      return {
        badge: 'Hazard',
        tone: 'danger',
        text: `Hazard logged: ${e.hazard.location}`,
        detail: `${e.hazard.type} · ${e.hazard.severity}${e.hazard.notes ? ` · ${e.hazard.notes}` : ''}`,
      };
    case 'HazardMitigated':
      return { badge: 'Hazard', tone: 'neutral', text: `Hazard mitigated: ${c.haz(e.hazardId)}` };
    case 'HazardReopened':
      return { badge: 'Hazard', tone: 'danger', text: `Hazard reopened: ${c.haz(e.hazardId)}` };
    case 'HazardSeverityChanged':
      return { badge: 'Hazard', tone: 'danger', text: `Hazard severity changed to ${e.severity}: ${c.haz(e.hazardId)}` };
    case 'ChecklistItemChecked':
      return { badge: 'Checklist', tone: 'neutral', text: 'Checklist item attested', detail: e.role || undefined };
    case 'ChecklistItemUnchecked':
      return { badge: 'Checklist', tone: 'neutral', text: 'Checklist item un-attested', detail: e.role || undefined };
    case 'BriefingStarted':
      return { badge: 'Checklist', tone: 'neutral', text: 'Briefing started' };
    case 'BriefingEnded':
      return { badge: 'Checklist', tone: 'neutral', text: 'Briefing ended' };
    default: {
      const _exhaustive: never = e;
      void _exhaustive;
      return { badge: 'Event', tone: 'neutral', text: 'Logged event' };
    }
  }
}

/** The Incident view rows for ONE operation's event log, in the given (append) order. */
export function describeEventLog(
  events: FieldShoreEvent[],
  opId: string,
  outcomes?: ReadonlyMap<string, 'applied' | 'no-effect'>,
): AuditRow[] {
  const c = buildCtx(events, opId);
  return events.map((e) => {
    const row: AuditRow = { id: e.id, at: e.at, by: e.by, actor: c.who(e.by), ...describeOne(e, c) };
    // #499 — a change that lost a race stays in the log, qualified: "<action> — no effect".
    // Neutral, because the point never got to that status and the hazard never opened.
    return outcomes?.get(e.id) === 'no-effect'
      ? { ...row, tone: 'neutral', status: undefined, text: `${row.text} — no effect`, noEffect: true }
      : row;
  });
}

// ---- governance (Administrative view) ------------------------------------------

export interface AuditNames {
  /** uid → display name (from the members map); degrades to "a member". */
  member?: (uid: string) => string | undefined;
  /** roleId → name (from the roles map); degrades to the last name in the trail itself. */
  role?: (roleId: string) => string | undefined;
}

const DELETED_ROLE = 'a deleted role';

function describeEntry(e: AuditEntry, roleName: (id: string) => string | undefined, names?: AuditNames): Described {
  const member = (uid?: string) => (uid ? names?.member?.(uid) ?? 'a member' : 'a member');
  const role = (id?: string, name?: string) => name ?? (id ? roleName(id) : undefined) ?? 'a role';
  switch (e.type) {
    case 'roleAssigned':
      return { badge: 'Member', tone: 'neutral', text: `${member(e.targetUid)} assigned role: ${role(e.roleId, e.roleName)}` };
    // #439 — admin-provisioned personnel. No email/password values in entries, uids only.
    case 'memberProvisioned':
      return { badge: 'Member', tone: 'neutral', text: `${member(e.targetUid)} added to the department — account created`, detail: `role: ${role(e.roleId, e.roleName)}` };
    case 'memberProfileEdited':
      return { badge: 'Member', tone: 'neutral', text: `${member(e.targetUid)} — profile updated` };
    case 'memberRankSet':
      return { badge: 'Member', tone: 'neutral', text: `${member(e.targetUid)} — rank set` };
    case 'passwordResetToStarter':
      return { badge: 'Account', tone: 'neutral', text: `${member(e.targetUid)} — password reset to starter` };
    case 'accountEmailChanged':
      return { badge: 'Account', tone: 'neutral', text: `${member(e.targetUid)} — sign-in email changed` };
    case 'memberRevoked':
      return { badge: 'Member', tone: 'neutral', text: `${member(e.targetUid)} — access revoked` };
    case 'memberReactivated':
      return { badge: 'Member', tone: 'neutral', text: `${member(e.targetUid)} — access restored` };
    case 'roleCreated':
      return { badge: 'Role', tone: 'neutral', text: `Role “${role(e.roleId, e.roleName)}” created` };
    case 'roleEdited':
      return { badge: 'Role', tone: 'neutral', text: `Role “${role(e.roleId, e.roleName)}” updated` };
    case 'roleDeleted': {
      const name = e.roleName ?? (e.roleId ? roleName(e.roleId) : undefined);
      return {
        badge: 'Role',
        tone: 'neutral',
        text: `Role ${name && name !== DELETED_ROLE ? `“${name}” ` : ''}deleted${e.reassigned ? ` (${e.reassigned} reassigned to Default)` : ''}`,
      };
    }
    case 'inviteCodeRegenerated':
      return { badge: 'Invite', tone: 'neutral', text: 'Invite code regenerated' };
    case 'inviteCodeRevoked':
      return { badge: 'Invite', tone: 'neutral', text: 'Invite code revoked' };
    default: // a type from a newer build: never show its raw name (#557)
      return { badge: 'Admin', tone: 'neutral', text: 'Admin action recorded' };
  }
}

/** The Administrative view rows for the department's governance audit trail. */
export function describeAuditLog(entries: AuditEntry[], names?: AuditNames): AuditRow[] {
  // A deleted role is gone from the roles map, so its last name comes from the trail (#557).
  const lastName = new Map<string, string>([[ADMIN_ROLE_ID, 'Admin'], [DEFAULT_ROLE_ID, 'Default']]);
  const deleted = new Set<string>();
  for (const e of entries) {
    if (!e.roleId) continue;
    if (e.roleName) lastName.set(e.roleId, e.roleName);
    if (e.type === 'roleDeleted') deleted.add(e.roleId);
  }
  const roleName = (id: string) => names?.role?.(id) ?? lastName.get(id) ?? (deleted.has(id) ? DELETED_ROLE : undefined);
  return entries.map((e) => ({ id: e.id, at: e.at, by: e.by, actor: e.actor, ...describeEntry(e, roleName, names) }));
}
