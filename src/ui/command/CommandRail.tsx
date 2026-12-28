import { useMemo, useRef, useState } from 'react';
import type { ShorePointStatus } from '@core/schema';
import { STATUS_ORDER, STATUS_LABELS } from '@core/shorepoint';
import { currentIC, leaderOf, defaultPositionId, canAccept, isSafetyOfficer, sameResource } from '@core/org';
import { openHazardsBySeverity, severityWord } from '@core/hazard';
import { Badge, Button, Card, Segmented, Sheet, StatStrip, TextField, useIsDesktop } from '@ui/primitives';
import { AlertIcon, ChevronRightIcon, FlagIcon, OrgGlyphIcon, PendingClockIcon } from './icons';
import { HazardChip, useSafetyOfficerLabel } from './IncidentChips';
import {
  useOperation,
  useShorePoints,
  useOrg,
  useReadOrg,
  useHazards,
  useCommandTransfer,
  useDeviceUidValue,
  useCommandSelf,
  useIsIC,
  usePendingResourceCount,
} from '@ui/hooks';
import { useOrgCommit } from './useOrgCommit';
import { useRigsOnScene } from './useRigsOnScene';
import { SitStatRollup } from './SitStatRollup';
import { TransferCommand } from './TransferCommand';
import { ICS201Brief } from './ICS201Brief';
import { OpPeriodIndicator, OpRolloverCard } from './OpPeriod';

// SitStat scope toggle (#353): the whole-incident board (default, unchanged) vs
// the per-Division roll-up table for "which Division is behind" at scale.
type SitStatScope = 'all' | 'division';
const SCOPE_OPTIONS = [
  { value: 'all', label: 'All incident' },
  { value: 'division', label: 'By Division' },
] as const;

/**
 * The Command situation rail — the six canonical datums in the user-mandated order:
 * incident name + OP/period chrome, a stat strip (shore points · apparatus ·
 * individuals · conditional pending-sync), the command-staff card (IC with the one
 * gold accent + Operations Section Chief + Safety Officer as hairline rows), the
 * 7-status board card, the Hazards / Org Chart entry rows, the roster, and End
 * Operation. It IS the phone column verbatim and the desktop Deck's left rail (one
 * component, no second render path). `onOpenHazards` (both surfaces) opens the
 * Hazard Log — the Deck flips the workspace, the phone raises the Sheet;
 * `onOpenOrg` (phone only — the Deck already shows the chart) opens the org Sheet;
 * `onOpenNode` opens one position's panel, straight from its staff row (#582 A2-5).
 */
export function CommandRail({
  onOpenHazards,
  onOpenOrg,
  onOpenNode,
}: { onOpenHazards?: () => void; onOpenOrg?: () => void; onOpenNode?: (positionId: string) => void } = {}) {
  const operation = useOperation();
  const shorePoints = useShorePoints();
  const positions = useOrg();
  const readOrg = useReadOrg();
  const hazards = useHazards();
  const isDesktop = useIsDesktop();
  const pending = useCommandTransfer();
  const uid = useDeviceUidValue();
  const { self } = useCommandSelf();
  // Command edit gate (ADR-024 follow-up) — a hook, so it stays above the early return.
  const isIC = useIsIC();
  const pendingResourceCount = usePendingResourceCount();
  // N6 — the same Safety Officer lookup IncidentChips' SafetyOfficerChip uses, so the
  // staff-card row and the chip agree by construction, not by two hand-copied
  // lookups drifting apart. A hook (calls useOperation/useOrg internally), so it
  // has to sit here with the rest — above the `if (!operation) return null` below.
  const safetyLabel = useSafetyOfficerLabel();
  const emit = useOrgCommit();
  const [scope, setScope] = useState<SitStatScope>('all');
  const [transferOpen, setTransferOpen] = useState(false);
  const [rolloverOpen, setRolloverOpen] = useState(false);
  const [announce, setAnnounce] = useState('');
  // #425 — the coded-pending claim flow on non-initiator devices: the quiet line
  // expands to a 4-digit entry; the right code reveals Accept/Decline. Keyed reset:
  // a new pending (or its clear) discards any half-typed claim.
  const [claimOpen, setClaimOpen] = useState(false);
  const [codeDraft, setCodeDraft] = useState('');
  const pendingKey = pending ? `${pending.at}:${pending.initiatedBy}` : null;
  const lastPendingKey = useRef(pendingKey);
  if (lastPendingKey.current !== pendingKey) {
    lastPendingKey.current = pendingKey;
    if (claimOpen) setClaimOpen(false);
    if (codeDraft) setCodeDraft('');
  }

  const counts = useMemo(() => {
    const m = Object.fromEntries(STATUS_ORDER.map((s) => [s, 0])) as Record<ShorePointStatus, number>;
    let total = 0;
    for (const sp of shorePoints) {
      if (sp.deletedAt != null) continue;
      m[sp.status]++;
      total++;
    }
    return { m, total };
  }, [shorePoints]);

  // Everyone and everything the strip counts is listed: each person on the chart — the IC
  // and signed-in members included — and each rig on scene. Chart order, then the rigs
  // that hold no position (their equipment is in use, or a shore point names them).
  const rigs = useRigsOnScene();
  const resources = useMemo(() => {
    const roster = new Map<string, { key: string; label: string; home: string | null; note?: string | null }>();
    let individualCount = 0;
    for (const p of Object.values(positions)) {
      for (const r of p.assignedResources) {
        const key = `${r.ref}:${r.value}`;
        if (roster.has(key)) continue;
        if (r.ref !== 'apparatus') individualCount++;
        roster.set(key, { key, label: r.label, home: p.title });
      }
    }
    for (const { resource: r, at } of rigs) {
      const key = `${r.ref}:${r.value}`;
      if (!roster.has(key)) roster.set(key, { key, label: r.label, home: null, note: at });
    }
    return { apparatusCount: rigs.length, individualCount, roster: [...roster.values()] };
  }, [positions, rigs]);

  // Org entry-row meta: how many positions exist and how many are staffed.
  const orgMeta = useMemo(() => {
    const all = Object.values(positions);
    return { total: all.length, assigned: all.filter((p) => p.assignedResources.length > 0).length };
  }, [positions]);

  const openHazards = useMemo(() => openHazardsBySeverity(hazards).filter((h) => h.mitigatedAt == null), [hazards]);

  if (!operation) return null;

  const ic = currentIC(positions);
  const opsId = defaultPositionId(operation.id, 'ops');
  const ops = positions[opsId];
  const opsName = (ops && leaderOf(ops)?.label) ?? 'Unassigned';
  // Deliberately the FIRST Safety leader only (leaderOf), same as the chip — a
  // position can carry more than one assigned resource, but the staff row and
  // the chip both show a single name, so they must pick the same one.
  const safetyName = safetyLabel ?? 'Unassigned';
  const ROSTER_PREVIEW = 5;
  const topHazard = openHazards[0];

  // Accept the pending handshake (either end — the incoming device's card or the
  // #401 hand-the-tablet section on the initiator's card). The announcement lives in
  // a persistent live region because the pending card unmounts when the event folds.
  // #544 — announce only if the fold actually moved command (a refused accept, e.g. an
  // account target on a non-matching account, must not claim a transfer).
  const acceptTransfer = async () => {
    if (!pending) return;
    await emit({ type: 'CommandTransferAccepted', transferId: pending.transferId });
    const moved = currentIC(readOrg());
    if (moved && sameResource(moved, pending.toResource)) setAnnounce(`Command transferred to ${pending.toResource.label}.`);
  };

  return (
    <>
      <div className="fs-sr-only" role="status" aria-live="polite">
        {announce}
      </div>
      {/* Incident name up top + OP/elapsed (Safety Officer lives in the pair row below) */}
      <div className="fs-cmd-top">
        <div className="fs-cmd-incident">
          <h1 className="fs-cmd-title">{operation.name}</h1>
          {operation.location && <p className="fs-cmd-loc">{operation.location}</p>}
        </div>
        <OpPeriodIndicator operation={operation} onOpen={() => setRolloverOpen(true)} />
      </div>

      {/* Stat strip (craft.md §2) — the rail's top-level numbers in one quiet line.
          Replaces the Apparatus / Individuals metric cards whose display-2 zeros
          competed with the incident name. The pending-sync figure (#352) keeps its
          gold — Alex's explicit call (2026-07-02, reaffirmed 2026-07-06): the strip's
          one accent figure, hidden entirely at 0 (calm chrome). */}
      <StatStrip
        stats={[
          { value: counts.total, label: counts.total === 1 ? 'shore point' : 'shore points', zero: counts.total === 0 },
          { value: resources.apparatusCount, label: 'apparatus', zero: resources.apparatusCount === 0 },
          {
            value: resources.individualCount,
            label: resources.individualCount === 1 ? 'individual' : 'individuals',
            zero: resources.individualCount === 0,
          },
          ...(pendingResourceCount > 0
            ? [{ value: pendingResourceCount, label: 'pending sync', accent: true as const }]
            : []),
        ]}
      />

      {/* Hazard chip (#490) — quiet danger-tinted summary ABOVE the command-staff
          card, so "is anything hazardous open" reads before who's assigned. Hidden
          entirely at zero open hazards (component-internal). Command carries the
          top hazard's location too — the entry row below already repeats it, but a
          glance at the top of the rail shouldn't require scrolling to it. */}
      <HazardChip onPress={onOpenHazards} showLocation />

      {/* Command staff — one card, three hairline rows (was three separate cards of
          identical weight). The IC row keeps the gold underline — the single Command IC gold
          mark (Alex 2026-07-08, after previewing the full page; the org-chart IC node is a
          neutral root) — plus the command-transfer handshake trigger (#393, ADR-021). currentIC
          drives the row automatically; while a transfer is Pending command has NOT moved
          (outgoing stays IC of record). */}
      <Card className="fs-cmd-staff">
        <div className="fs-cmd-staff-row fs-cmd-staff-row--ic">
          <div className="fs-cmd-ic-main">
            <span className="fs-cmd-eyebrow">Incident Commander</span>
            <span className="fs-cmd-ic-name">{ic?.label ?? 'Unassigned'}</span>
            {/* No takeover by design (ADR-021, Alex 2026-12-27) — so say who can move command.
                Account ICs only: a device ref is not tied to a sign-in. */}
            {!pending && uid && !isIC && ic?.ref === 'account' && (
              <p className="fs-cmd-ic-note">Only this person can transfer command, on a device signed in as them.</p>
            )}
          </div>
          {!pending && isIC && (
            <Button variant="tertiary" size="standard" onPress={() => setTransferOpen(true)}>
              Transfer
            </Button>
          )}
        </div>
        {/* Each row opens its position — the panel reads for everyone, the IC assigns there. */}
        <button type="button" className="fs-cmd-staff-row fs-cmd-staff-row--press" onClick={() => onOpenNode?.(opsId)}>
          <span className="fs-cmd-staff-main">
            <span className="fs-cmd-eyebrow">Operations Section Chief</span>
            <span className={`fs-cmd-staff-name${ops && leaderOf(ops) ? '' : ' is-unassigned'}`}>{opsName}</span>
          </span>
          <ChevronRightIcon />
        </button>
        <button
          type="button"
          className="fs-cmd-staff-row fs-cmd-staff-row--press"
          onClick={() => onOpenNode?.(defaultPositionId(operation.id, 'safety'))}
        >
          <span className="fs-cmd-staff-main">
            <span className="fs-cmd-eyebrow">Safety Officer</span>
            <span className={`fs-cmd-staff-name${safetyLabel ? '' : ' is-unassigned'}`}>{safetyName}</span>
            {ic && isSafetyOfficer(positions, operation.id, ic) && (
              <span className="fs-cmd-staff-flag">
                <AlertIcon /> Also the IC. Assign a new Safety Officer.
              </span>
            )}
          </span>
          <ChevronRightIcon />
        </button>
      </Card>

      {/* Pending handshake states (mutually exclusive). The INITIATOR always sees the
          pending/cancel view — it takes precedence over canAccept, which is true for
          any device when the recipient is an individual (soft claim, transfer.ts).
          #425: coded pendings (individual/apparatus targets) show every OTHER device
          only the quiet line; tapping it asks for the 4-digit accept code before
          Accept/Decline appears. Device targets (uid-verified) and pre-#425 legacy
          pendings (no claimCode) keep the loud banner. */}
      {pending && pending.initiatedBy === uid ? (
        <Card className="fs-cmd-xfer fs-cmd-xfer--pending">
          <span className="fs-cmd-xfer-pending-text">
            <PendingClockIcon /> Transfer pending → {pending.toResource.label}
          </span>
          {pending.claimCode && (
            <div className="fs-cmd-xfer-code">
              <span className="fs-cmd-xfer-code-label">
                Accept code — give to {pending.toResource.label} with the briefing:
              </span>
              <span className="fs-cmd-xfer-code-digits">{pending.claimCode}</span>
            </div>
          )}
          {/* Hand-the-tablet accept (#401) — the single-device completion of ADR-021.
              Rendered only when canAccept says this device could actually accept:
              named individual/apparatus targets (any uid), never a device ref (strict
              named-device Accept) or an account ref for a different signed-in account
              (#544 — the button would announce a transfer that no-ops).
              No code needed here — the initiator's device already shows it. */}
          {canAccept(pending, uid ?? '', self.accountId) && (
            <div className="fs-cmd-xfer-handover">
              <span className="fs-cmd-xfer-handover-head">Accepting on this device?</span>
              <span className="fs-cmd-xfer-sub">
                Give the briefing, then hand this device to {pending.toResource.label}.
              </span>
              <Button variant="primary" size="standard" fullWidth onPress={() => void acceptTransfer()}>
                {pending.toResource.label}: Accept command
              </Button>
              <span className="fs-cmd-xfer-footnote">Records the transfer — time, from, and to.</span>
            </div>
          )}
          {/* Last, so Accept above it clears the phone's tab bar (#582 A2-23). */}
          <Button variant="tertiary" size="standard" onPress={() => void emit({ type: 'CommandTransferCancelled', transferId: pending.transferId })}>
            Cancel transfer
          </Button>
        </Card>
      ) : pending && !pending.claimCode && canAccept(pending, uid ?? '', self.accountId) ? (
        <Card className="fs-cmd-xfer fs-cmd-xfer--incoming">
          <span className="fs-cmd-xfer-head">
            <FlagIcon /> You are being given command
          </span>
          <span className="fs-cmd-xfer-sub">
            from {ic?.label ?? 'the current IC'}
            {operation.name ? ` · ${operation.name}` : ''}
          </span>
          <div className="fs-cmd-xfer-actions">
            <Button variant="primary" size="standard" onPress={() => void acceptTransfer()}>
              Accept command
            </Button>
            <Button variant="tertiary" size="standard" onPress={() => void emit({ type: 'CommandTransferDeclined', transferId: pending.transferId })}>
              Decline
            </Button>
          </div>
          {/* The incoming commander reads the brief here, below Accept so the action stays
              on the first screen (#582 A2-14). */}
          <ICS201Brief />
        </Card>
      ) : pending && pending.claimCode ? (
        !claimOpen ? (
          <button type="button" className="fs-cmd-xfer-quiet fs-cmd-xfer-quiet--claim" onClick={() => setClaimOpen(true)}>
            <PendingClockIcon /> Transfer pending → {pending.toResource.label}
            <span className="fs-cmd-xfer-claimhint">Tap if this is you</span>
          </button>
        ) : (
          <Card className="fs-cmd-xfer fs-cmd-xfer--incoming">
            <span className="fs-cmd-xfer-head">
              <FlagIcon /> Enter the accept code
            </span>
            <span className="fs-cmd-xfer-sub">
              {pending.toResource.label} — the 4-digit code that came with the command briefing from{' '}
              {ic?.label ?? 'the current IC'}.
            </span>
            <TextField
              label="Accept code"
              value={codeDraft}
              onChange={(v) => setCodeDraft(v.replace(/\D/g, '').slice(0, 4))}
              inputMode="numeric"
              maxLength={4}
              error={
                codeDraft.length === 4 && codeDraft !== pending.claimCode
                  ? 'That code doesn’t match — check it with the outgoing commander.'
                  : undefined
              }
            />
            {codeDraft === pending.claimCode ? (
              <>
                <div className="fs-cmd-xfer-actions">
                  <Button variant="primary" size="standard" onPress={() => void acceptTransfer()}>
                    Accept command
                  </Button>
                  <Button variant="tertiary" size="standard" onPress={() => void emit({ type: 'CommandTransferDeclined', transferId: pending.transferId })}>
                    Decline
                  </Button>
                </div>
                <ICS201Brief />
              </>
            ) : (
              <Button variant="tertiary" size="standard" onPress={() => { setClaimOpen(false); setCodeDraft(''); }}>
                Not me — close
              </Button>
            )}
          </Card>
        )
      ) : pending ? (
        <div className="fs-cmd-xfer-quiet">
          <PendingClockIcon /> Transfer pending → {pending.toResource.label}
        </div>
      ) : null}

      <TransferCommand open={transferOpen} onClose={() => setTransferOpen(false)} />

      {/* OP rollover (#395) — surfaces at the boundary OR when opened from the header,
          non-blocking. Sequenced after command transfer: hidden while a handoff is
          pending so the two never stack. */}
      {!pending && (
        <OpRolloverCard operation={operation} open={rolloverOpen} onClose={() => setRolloverOpen(false)} />
      )}

      {/* Shore-point status board — the group label and the scope toggle (#353)
          share one quiet header row (the head + toggle + board previously spent
          three chrome rows before any data). */}
      <div className="fs-cmd-board-head">
        <span className="fs-cmd-eyebrow">Shore points</span>
        <Segmented
          size="standard"
          aria-label="Shore-point tally scope"
          options={SCOPE_OPTIONS}
          value={scope}
          onChange={(v) => setScope(v)}
        />
      </div>
      {/* The whole-incident 7-status board stays the default and the desktop-inline
          fallback; the By-Division roll-up replaces it inline on desktop and rises
          as a Sheet on phone (the phone floor). One card, seven hairline rows: a 3px
          color key + label + tabular count. Zeros read as tertiary INK, not an
          opacity fade over contrast-audited tokens. */}
      {scope === 'division' && isDesktop ? (
        <SitStatRollup />
      ) : (
        <div className="fs-cmd-board" role="list" aria-label="Shore points by status">
          {STATUS_ORDER.map((status) => (
            <div
              key={status}
              className={`fs-cmd-stat is-${status}`}
              role="listitem"
              data-zero={counts.m[status] === 0 || undefined}
            >
              <span className="fs-cmd-stat-key" aria-hidden="true" />
              <span className="fs-cmd-stat-label">{STATUS_LABELS[status]}</span>
              <span className="fs-cmd-stat-count">{counts.m[status]}</span>
            </div>
          ))}
        </div>
      )}
      {/* Phone: By Division is an interrupt sheet over the board. */}
      {!isDesktop && (
        <Sheet
          open={scope === 'division'}
          onClose={() => setScope('all')}
          title="Shore points by Division"
        >
          <SitStatRollup />
        </Sheet>
      )}

      {/* Entry rows — Hazards (both surfaces: Deck flips the workspace, phone raises
          the Sheet) and Org Chart (phone only; the Deck already shows the chart).
          Real tap targets with live counts and a chevron — the phone previously
          offered two bare buttons plus an inert hazard line styled like this
          pressable one. Severity reads in its own warning tones, never gold. */}
      {(onOpenHazards || onOpenOrg) && (
      <Card className="fs-cmd-entrycard">
        {onOpenHazards && (
          <button type="button" className="fs-cmd-entry" onClick={onOpenHazards}>
            <span className={`fs-cmd-entry-icon${topHazard ? ` is-${topHazard.severity}` : ''}`}>
              <AlertIcon />
            </span>
            <span className="fs-cmd-entry-label">Hazards</span>
            {openHazards.length > 0 && topHazard ? (
              <>
                <span className={`fs-cmd-entry-chip is-${topHazard.severity}`}>
                  {openHazards.length} open · {severityWord(topHazard.severity)}
                </span>
                <span className="fs-cmd-entry-meta">{topHazard.location}</span>
              </>
            ) : (
              <span className="fs-cmd-entry-meta">No open hazards</span>
            )}
            <span className="fs-cmd-entry-go">
              <ChevronRightIcon />
            </span>
          </button>
        )}
        {onOpenOrg && (
          <button type="button" className="fs-cmd-entry" onClick={onOpenOrg}>
            <span className="fs-cmd-entry-icon">
              <OrgGlyphIcon />
            </span>
            <span className="fs-cmd-entry-label">Org Chart</span>
            <span className="fs-cmd-entry-meta">
              {orgMeta.total} {orgMeta.total === 1 ? 'position' : 'positions'} · {orgMeta.assigned} assigned
            </span>
            <span className="fs-cmd-entry-go">
              <ChevronRightIcon />
            </span>
          </button>
        )}
      </Card>
      )}

      {/* Resource roster */}
      <Card className="fs-cmd-roster">
        <div className="fs-cmd-roster-head">
          <span className="fs-cmd-eyebrow">Resource roster</span>
        </div>
        {resources.roster.length === 0 ? (
          <p className="fs-cmd-roster-empty">No resources assigned yet.</p>
        ) : (
          <>
            {resources.roster.slice(0, ROSTER_PREVIEW).map((r) => (
              <div key={r.key} className="fs-cmd-roster-row">
                <span>{r.label}</span>
                {r.home ? <Badge variant="label">{r.home}</Badge> : <span className="fs-cmd-roster-note">{r.note}</span>}
              </div>
            ))}
            {resources.roster.length > ROSTER_PREVIEW && (
              <p className="fs-cmd-roster-more">+ {resources.roster.length - ROSTER_PREVIEW} more</p>
            )}
          </>
        )}
      </Card>
    </>
  );
}
