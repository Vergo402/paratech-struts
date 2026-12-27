import { useEffect, useMemo, useRef, useState } from 'react';
import type { Deductions, DeployedComponent, ShorePoint, ShoreTypeId, StockRow } from '@core/schema';
import { UNTRACKED_SOURCE } from '@core/schema';
import type { StrutCombination } from '@core/load';
import { newId } from '@core/id';
import { restructureBatch } from './restructure';
import {
  bomSourceStatus,
  conversionDeductions,
  findForShorePoint,
  pendingReasonFor,
  strutLoadShare,
  type BomSourceStatus,
} from '@core/shorepoint';
import { Button, EmptyState, Modal } from '@ui/primitives';
import { commitHaptic } from '@ui/primitives/haptics';
import { useCommit, useCommitMany, useDeviceUid, useInventory, useRecommendations, useShorePoints } from '@ui/hooks';
import { RecommendationCard, comboModel } from './RecommendationCard';
import { DeployResolution } from './DeployResolution';
import { DialogPoint } from './DialogPoint';
import { plateName } from './pieceIdentity';
import { NO_MATCH_EMPTY, cardLocation } from './cardParts';
import { sameValue } from './sameValue';

/**
 * Assign Equipment — the Pending card's primary action (#221 step 2). A
 * center-anchored MODAL popup (Alex's call — the bottom sheet read poorly on
 * the wider command-post surface). `variant="form"` pins the header, scrolls
 * the body, and won't discard the in-progress Review-sources state on a stray
 * outside tap (X / Esc are the way out). Deploy commits
 * EquipmentDeployed — the full bill of materials (ADR-033) — through the store's
 * inventory transaction (pre-flight + per-component decrement-abort-on-zero, S2);
 * on success the sheet dismisses and the board announces the Equipment Assigned move.
 * Dismissing without deploying changes nothing. Warning-gated cards never dismiss
 * the sheet (#247 state 5).
 */
export interface AssignEquipmentSheetProps {
  /** The Pending point to equip; null renders closed. The board derives this LIVE by id. */
  shorePoint: ShorePoint | null;
  onClose: () => void;
  /** Fires after a successful deploy — the board closes the sheet, expands Equipment Assigned, announces. */
  onDeployed: (sp: ShorePoint, model: string) => void;
  /**
   * Fires after the Add-N-struts rebuild, whose per-member deploys can run out of
   * stock partway (or entirely). REQUIRED, not optional — an unwired optional prop
   * would silently restore the "announced as a full success" bug (#451). The board
   * routes it to the same partial-honesty handler the inline Add Shore Point deploy
   * uses (audit W1): deployed-vs-pending counts, and an assertive out-of-stock
   * announcement when nothing deployed at all.
   */
  onPartialDeployed: (deployed: ShorePoint[], pending: ShorePoint[], model: string) => void;
}

/**
 * Source `combo` for each point in turn, against ONE working copy of stock, so point 2
 * never counts a piece that point 1 took. null = no strut left, or its rig cannot supply
 * the full assembly.
 *
 * #452 — every point re-resolves its OWN source row: the row the operator's card pointed
 * at while it has stock, else any rig with the same model. Per-rig sourcing (ADR-033) is
 * intact: one point is never split across rigs.
 */
function planMembers(
  combo: StrutCombination,
  points: ShorePoint[],
  inventoryId: string,
  inventory: StockRow[],
): (BomSourceStatus | null)[] {
  const working = inventory.map((i) => ({ ...i }));
  return points.map((p) => {
    const strutRow =
      working.find((i) => i.id === inventoryId && i.available > 0) ??
      working.find((i) => i.type === 'strut' && i.model === combo.strut.model && i.available > 0);
    if (!strutRow) return null;
    const status = bomSourceStatus(combo, p.deductions, { apparatus: strutRow.apparatus, inventoryId: strutRow.id }, working);
    if (status.status !== 'complete') return null;
    for (const c of status.bom) {
      const row = working.find((i) => i.id === c.inventoryId);
      if (row) row.available -= 1;
    }
    return status;
  });
}

/** The other posts of this physical shore that are the SAME job: still Pending, same
 *  opening, wood, plates and load. */
function matchingPosts(first: ShorePoint, shorePoints: ShorePoint[]): ShorePoint[] {
  return shorePoints
    .filter(
      (p) =>
        first.groupId != null &&
        p.groupId === first.groupId &&
        p.id !== first.id &&
        p.status === 'pending' &&
        p.deletedAt == null &&
        p.measurementEighths === first.measurementEighths &&
        p.estimatedLoad === first.estimatedLoad &&
        sameValue(p.deductions, first.deductions),
    )
    .sort((a, b) => (a.groupIndex ?? 0) - (b.groupIndex ?? 0));
}

type PostPlan = { point: ShorePoint; source: BomSourceStatus }[];

/** "Post 2" / "Posts 2 and 3" / "Posts 2, 3 and 4". */
function postNames(posts: ShorePoint[]): string {
  const list = posts.map((p) => p.groupIndex).join(', ').replace(/, (\d+)$/, ' and $1');
  return `Post${posts.length > 1 ? 's' : ''} ${list}`;
}

/** "LS 406 · 2 × 6\" Rigid Base" — one post's full assembly on one line. */
function kitLabel(combo: StrutCombination, bom: DeployedComponent[]): string {
  const plates = bom.filter((c) => c.role === 'top-plate' || c.role === 'bottom-plate').map((c) => plateName(c.plateId));
  const plateText = plates.length === 2 && plates[0] === plates[1] ? [`2 × ${plates[0]}`] : plates;
  return [comboModel(combo), ...plateText].join(' · ');
}

/** A second tap of a double tap on Deploy lands where the offer's button appears. */
const OFFER_ARM_MS = 600;

/** After one post of a 3-Post or Double-T deploys, the offer to put the same strut on
 *  the posts that remain (#578 A1-12, Alex 2026-12-27: only when stock covers all of them). */
interface PostOffer {
  first: ShorePoint;
  combo: StrutCombination;
  inventoryId: string;
  /** When the first deploy landed. 0 = still in flight. */
  readyAt: number;
  /** The plan the operator accepted, held still while its deploys run. */
  accepted?: PostPlan;
}

export function AssignEquipmentSheet({ shorePoint: sp, onClose, onDeployed, onPartialDeployed }: AssignEquipmentSheetProps) {
  const recommendations = useRecommendations(sp);
  const inventory = useInventory();
  const commit = useCommit();
  const commitMany = useCommitMany();
  const getUid = useDeviceUid();
  const shorePoints = useShorePoints();

  // The physical shore's live members (the point itself when ungrouped). The
  // Add-N-struts fix rebuilds the WHOLE shore, so it's offered only while every
  // member is still Pending — never tear down a deployed mate (the edit-path rule).
  const members = useMemo(
    () => (sp ? (sp.groupId ? shorePoints.filter((p) => p.groupId === sp.groupId && p.deletedAt == null) : [sp]) : []),
    [sp, shorePoints],
  );
  const allPending = members.length > 0 && members.every((m) => m.status === 'pending');

  // Single-flight lock — two in-flight deploys for the same SP would BOTH pass
  // the store pre-flight and both decrement stock. The ref is the guard; the
  // state disables every card's Deploy for the visible half of the same rule.
  const inFlight = useRef(false);
  const [deploying, setDeploying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The combo being resolved in the swaps-in-place "Review sources" step (#330
  // Phase 3b) — null = showing the recommendation list. Set when a deploy isn't a
  // clean one-rig assembly (cross-truck or a piece not on scene).
  const [resolving, setResolving] = useState<StrutCombination | null>(null);
  // Outlives `sp`: the board drops its target when the first post leaves Pending.
  const [offer, setOffer] = useState<PostOffer | null>(null);

  // Stale-state reset when the sheet retargets/reopens.
  useEffect(() => {
    setError(null);
    setDeploying(false);
    setResolving(null);
    inFlight.current = false;
  }, [sp?.id]);

  // The atomic deploy — single-flight, EquipmentDeployed, report back. Shared by
  // the one-tap complete path and the resolution panel's Confirm. When the operator
  // dropped a plate in the panel, `deductions` differs from the point's and is
  // persisted FIRST (while still Pending), so the deployed point never records a
  // plate it didn't use — AND so the store's own deployVerdict judges the assembly
  // against the amended geometry rather than the more forgiving pre-drop one.
  //
  // #450 — the amended deductions must not survive a deploy that never landed.
  // The patch can't ride WITH the deploy (the store refuses to batch
  // inventory-consequential events) and can't follow it (that would leave the
  // store's guard judging stale geometry), so a failed deploy is compensated: a
  // second ShorePointEdited restores the original deductions. Append-only history
  // keeps both events; the projection ends where it started, so "Back" and a failed
  // Confirm both leave the record untouched.
  // Returns the store result so the panel shows failures inline.
  async function commitBom(
    deployedBom: DeployedComponent[],
    model: string,
    // True when the chosen combo is in the LongShore unrated zone — by the time
    // Deploy fires, RecommendationCard's gate has the operator's acknowledgment
    // (the button is disabled until then), so reaching here IS the ack. Persisted
    // on the event so the store's deploy guard can re-verify it off-UI (#76).
    unratedAck: boolean,
    // True when this deploy leaves the shore short of the struts its load needs
    // (per-strut over-capacity) — the card's short-deploy gate held Deploy until
    // the team acknowledged, so reaching here IS that ack too.
    overCapacityAck: boolean,
    deductions?: Deductions,
    onLanded: () => void = () => sp && onDeployed(sp, model),
  ): Promise<{ ok: boolean; reason?: string }> {
    if (!sp || inFlight.current) return { ok: false, reason: 'A deploy is already in flight.' };
    inFlight.current = true;
    setDeploying(true);
    setError(null);
    const uid = await getUid();
    // Structural, not identity: a re-projection re-creates every object, so an identical
    // re-measure must not append a spurious ShorePointEdited (#499).
    const amended = !!deductions && !sameValue(deductions, sp.deductions);
    const priorDeductions = sp.deductions;
    if (amended) {
      const edit = await commit({
        type: 'ShorePointEdited',
        id: newId(),
        opId: sp.opId,
        at: Date.now(),
        by: uid,
        spId: sp.id,
        patch: { deductions: deductions! },
      });
      if (!edit.ok) {
        setError(edit.reason);
        inFlight.current = false;
        setDeploying(false);
        return edit;
      }
    }
    const result = await commit({
      type: 'EquipmentDeployed',
      id: newId(),
      opId: sp.opId,
      at: Date.now(),
      by: uid,
      spId: sp.id,
      deployedBom,
      ...(unratedAck ? { unratedAcknowledged: true } : {}),
      ...(overCapacityAck ? { overCapacityAcknowledged: true } : {}),
    });
    if (result.ok) {
      commitHaptic();
      onLanded();
      return { ok: true };
    }
    // Nothing deployed — roll the amended deductions back off the live record.
    let reason = result.reason;
    if (amended) {
      const undo = await commit({
        type: 'ShorePointEdited',
        id: newId(),
        opId: sp.opId,
        at: Date.now(),
        by: uid,
        spId: sp.id,
        patch: { deductions: priorDeductions },
      });
      // A failed rollback is the same bug wearing a hat — say so plainly rather
      // than leaving an amended record behind a generic deploy error.
      if (!undo.ok) {
        reason = `${result.reason} — and the amended deductions could not be rolled back. Re-check the base plates on this shore point.`;
      }
    }
    setError(reason);
    inFlight.current = false;
    setDeploying(false);
    return { ok: false, reason };
  }

  // This deploy leaves the shore short of the struts its load needs (per-strut
  // over-capacity). The card gated Deploy behind the team acknowledgment, so a
  // deploy that fires with this true carries the recorded ack on its event.
  function isShortDeploy(combo: StrutCombination): boolean {
    return !!sp && !combo.unrated && combo.capacity > 0 && strutLoadShare(sp) > combo.capacity;
  }

  function handleDeploy(combo: StrutCombination) {
    if (!sp || inFlight.current) return;
    const inventoryId = combo.strut.inventoryId;
    // A not-in-stock (catalog) strut has no inventoryId — route straight to Review
    // sources, where the strut resolves like a missing plate: add it to a truck, or
    // deploy it off-book. Never the "no longer in inventory" error (it never was).
    if (!inventoryId) {
      setError(null);
      setResolving(combo);
      return;
    }
    const item = inventory.find((i) => i.id === inventoryId);
    if (!item) {
      setError('That strut is no longer in inventory — pull down to re-check stock.');
      return;
    }
    // ADR-033 — a deployed shore is a sourced bill of materials. A clean assembly
    // (strut + every piece on its own rig) deploys in one tap; anything else opens
    // the Review sources step so the operator confirms each source / resolves a
    // missing piece before commit.
    const status = bomSourceStatus(combo, sp.deductions, { apparatus: item.apparatus, inventoryId }, inventory);
    if (status.status === 'complete') {
      const short = isShortDeploy(combo);
      const posts = matchingPosts(sp, shorePoints);
      // Never after an acknowledged warning: that acknowledgment was for one post.
      const canOffer =
        !combo.unrated &&
        !short &&
        posts.length > 0 &&
        planMembers(combo, [sp, ...posts], inventoryId, inventory).every((s) => s !== null);
      if (!canOffer) {
        void commitBom(status.bom, comboModel(combo), !!combo.unrated, short);
        return;
      }
      // Set BEFORE the commit: the board closes the sheet the moment this post leaves
      // Pending, and the offer is what holds the dialog open through that.
      setOffer({ first: sp, combo, inventoryId, readyAt: 0 });
      void commitBom(status.bom, comboModel(combo), false, false, undefined, () => {
        inFlight.current = false;
        setDeploying(false);
        setOffer((o) => o && { ...o, readyAt: Date.now() });
      }).then((result) => {
        if (!result.ok) setOffer(null);
      });
    } else {
      setError(null);
      setResolving(combo);
    }
  }

  // Judged against LIVE stock and posts, so a peer's deploy withdraws the offer.
  const plan = useMemo<PostPlan | null>(() => {
    if (!offer) return null;
    if (offer.accepted) return offer.accepted;
    const posts = matchingPosts(offer.first, shorePoints);
    const sources = planMembers(offer.combo, posts, offer.inventoryId, inventory);
    const covered = posts.flatMap((point, i) => (sources[i] ? [{ point, source: sources[i] }] : []));
    return covered.length > 0 && covered.length === posts.length ? covered : null;
  }, [offer, shorePoints, inventory]);

  function declineOffer() {
    if (!offer) return;
    setOffer(null);
    if (offer.readyAt) onDeployed(offer.first, comboModel(offer.combo));
    else onClose();
  }

  async function handleDeployRest() {
    if (!offer?.readyAt || !plan || inFlight.current || Date.now() - offer.readyAt < OFFER_ARM_MS) return;
    inFlight.current = true;
    setDeploying(true);
    setOffer({ ...offer, accepted: plan });
    const uid = await getUid();
    const deployed: ShorePoint[] = [offer.first];
    const pending: ShorePoint[] = [];
    for (const { point, source } of plan) {
      if (pending.length > 0) {
        pending.push(point); // stock moved under us — stop, and report it honestly
        continue;
      }
      const result = await commit({
        type: 'EquipmentDeployed',
        id: newId(),
        opId: point.opId,
        at: Date.now(),
        by: uid,
        spId: point.id,
        deployedBom: source.bom,
      });
      (result.ok ? deployed : pending).push(point);
    }
    const model = comboModel(offer.combo);
    if (deployed.length > 1) commitHaptic();
    inFlight.current = false;
    setDeploying(false);
    setOffer(null);
    onPartialDeployed(deployed, pending, deployed.length > 1 ? `${deployed.length}× ${model}` : model);
    onClose();
  }

  // The Add-N-struts one-tap fix (accepted mockup 2026-07-01): rebuild the physical
  // shore at the strut count its load needs (the edit path's hard-remove + re-add
  // pattern, KEEPING the shore's number), then deploy the chosen combo to every
  // member. An exhausted-stock / unclean-source member stays Pending — honest
  // partial, never a silent success (the modal batch's W1 rule). A 3-Post is rebuilt
  // on THREE_POST_WOOD (conversionDeductions) — the wood RecommendationCard re-checked
  // `combo` at (accepted mockup 2026-10-20); every member's BOM sources against it.
  async function handleAddStruts(combo: StrutCombination, targetType: ShoreTypeId, targetTotal: number) {
    if (!sp || inFlight.current) return;
    const inventoryId = combo.strut.inventoryId;
    const item = inventoryId ? inventory.find((i) => i.id === inventoryId) : undefined;
    if (!inventoryId || !item) {
      setError('That strut is no longer in inventory — pull down to re-check stock.');
      return;
    }
    inFlight.current = true;
    setDeploying(true);
    setError(null);
    const uid = await getUid();
    const at = Date.now();
    const gid = newId();
    const deductions = conversionDeductions(targetType, sp.deductions);
    // #540 — pre-flight the first member BEFORE the restructure hard-deletes the shore:
    // if this strut's own rig can't source the whole assembly, nothing would deploy.
    const preflight = bomSourceStatus(combo, deductions, { apparatus: item.apparatus, inventoryId }, inventory);
    if (preflight.status !== 'complete') {
      setError(`Nothing would deploy from ${item.apparatus} (${preflight.detail}) — the shore was left as is.`);
      inFlight.current = false;
      setDeploying(false);
      return;
    }
    const rebuilt: ShorePoint[] = Array.from({ length: targetTotal }, (_, i) => ({
      id: newId(),
      opId: sp.opId,
      ...(sp.seq != null ? { seq: sp.seq } : {}),
      division: sp.division,
      ...(sp.building ? { building: sp.building } : {}),
      ...(sp.area ? { area: sp.area } : {}),
      ...(sp.side ? { side: sp.side } : {}),
      shoreType: targetType,
      groupId: gid,
      groupIndex: i + 1,
      groupTotal: targetTotal,
      measurementEighths: sp.measurementEighths,
      deductions,
      ...(sp.label ? { label: sp.label } : {}),
      ...(sp.assignedResource ? { assignedResource: sp.assignedResource } : {}),
      ...(sp.estimatedLoad != null ? { estimatedLoad: sp.estimatedLoad } : {}),
      // The rebuild hard-deletes the originals, so the captured location (#441) must ride
      // onto every new member or the GPS fix + what3words callout are lost for good (the
      // board can't backfill w3w without coords). Same shape the edit path's
      // buildShoreStruts writes; conditional spreads — RTDB rejects `undefined`.
      ...(sp.coords ? { coords: sp.coords } : {}),
      ...(sp.w3w ? { w3w: sp.w3w } : {}),
      status: 'pending',
    }));
    const restructure = await commitMany(restructureBatch(members, rebuilt, sp.opId, uid, at));
    if (!restructure.ok) {
      setError(restructure.reason);
      inFlight.current = false;
      setDeploying(false);
      return;
    }
    // This closure's `inventory` is a snapshot that can't refresh mid-loop, so every
    // member is sourced up front, each from what the ones before it left. Post-conversion
    // every member's load share is within rating, so no acknowledgment rides these.
    const sources = planMembers(combo, rebuilt, inventoryId, inventory);
    const deployed: ShorePoint[] = [];
    const pending: ShorePoint[] = [];
    let exhausted = false;
    for (const [i, p] of rebuilt.entries()) {
      const source = sources[i];
      if (exhausted || !source) {
        pending.push(p); // no stock, or an unclean source → stays Pending for the per-point flow
        continue;
      }
      const result = await commit({
        type: 'EquipmentDeployed',
        id: newId(),
        opId: sp.opId,
        at: Date.now(),
        by: uid,
        spId: p.id,
        deployedBom: source.bom,
      });
      if (result.ok) {
        deployed.push(p);
      } else {
        // The store refused a source this pass judged complete — stock moved under
        // us. Stop rather than hammer; every remaining member stays Pending and the
        // announcement reports the shortfall honestly.
        pending.push(p);
        exhausted = true;
      }
    }
    const model = comboModel(combo);
    if (deployed.length > 0) commitHaptic();
    // #451 — always the honest report: deployed-vs-pending counts on a partial, and
    // an assertive out-of-stock announcement when nothing deployed (the members sit
    // in Pending; the sheet closes so the board shows them, not a stale target).
    onPartialDeployed(deployed, pending, deployed.length > 1 ? `${deployed.length}× ${model}` : model);
    onClose();
  }

  const reason = sp && recommendations.length === 0 ? pendingReasonFor(sp, inventory) : undefined;

  // No stock fits, but the catalog does: offer the fitting struts to deploy NOT from
  // stock (decision: only when no in-stock option). Each routes to Review sources to
  // resolve the strut (add to a truck ∥ off-book).
  const offBookCombos = useMemo(
    () => (sp && reason === 'no-inventory' ? findForShorePoint(sp, null) : []),
    [sp, reason],
  );

  // The shore point's identity line — the canonical cardLocation (building · division ·
  // side · area), the same string every card, row and tile shows. Passed to each
  // RecommendationCard's `location` (S12 §3.1); DialogPoint prints it in the header.
  const spLocation = sp ? cardLocation(sp) : undefined;

  // `!sp` covers the frame between the board's close and the commit's return.
  if (offer && (offer.readyAt > 0 || !sp)) {
    const posts = plan?.map((p) => p.point) ?? [];
    return (
      <Modal
        open
        onClose={declineOffer}
        title={plan ? `Deploy the same to ${postNames(posts)}?` : 'Assign Equipment'}
        variant="form"
      >
        <DialogPoint sp={offer.first} opening />
        <div className="fs-resolve">
          <p className="fs-assign-done" role="status">
            <span className="fs-rec-stock fs-rec-stock--complete">Post {offer.first.groupIndex} deployed</span>
          </p>
          {plan ? (
            <>
              <p className="fs-assign-note">Same opening, same wood, same plates. Checked against stock now.</p>
              <ul className="fs-resolve-list">
                {plan.map(({ point, source }) => (
                  <li key={point.id} className="fs-resolve-piece">
                    <div className="fs-resolve-piece-head">
                      <span className="fs-resolve-piece-kind">Post {point.groupIndex}</span>
                      <span className="fs-resolve-piece-id">{kitLabel(offer.combo, source.bom)}</span>
                    </div>
                    <p className="fs-resolve-piece-src">{source.detail}</p>
                  </li>
                ))}
              </ul>
              <Button variant="primary" fullWidth disabled={deploying || !offer.readyAt} onPress={handleDeployRest}>
                Deploy {postNames(posts)}
              </Button>
              <Button variant="secondary" fullWidth disabled={deploying} onPress={declineOffer}>
                Not now, leave {posts.length > 1 ? 'them' : 'it'} Pending
              </Button>
            </>
          ) : (
            <>
              <p className="fs-assign-note">
                The stock or the other posts changed. Assign the other posts from the board.
              </p>
              <Button variant="secondary" fullWidth onPress={declineOffer}>
                Close
              </Button>
            </>
          )}
        </div>
      </Modal>
    );
  }

  return (
    <Modal open={!!sp} onClose={onClose} title={resolving ? 'Review sources' : 'Assign Equipment'} variant="form">
      {sp && <DialogPoint sp={sp} post opening />}
      {error && (
        <p role="alert" className="fs-assign-error">
          {error}
        </p>
      )}
      {sp && resolving && (
        <DeployResolution
          sp={sp}
          combo={resolving}
          submitting={deploying}
          onBack={() => setResolving(null)}
          // The panel's verdicts are computed against the AMENDED deductions, so its
          // unrated flag — not the pre-drop combo's — is what rides the event (#448).
          onConfirm={(bom, deductions, overCapacityAck, unratedAck) =>
            commitBom(bom, comboModel(resolving), unratedAck || !!resolving.unrated, overCapacityAck, deductions)
          }
        />
      )}
      {sp && !resolving && recommendations.length > 0 && (
        <div className="fs-assign-list">
          {recommendations.map((combo) => {
            const strutItem = combo.strut.inventoryId
              ? inventory.find((i) => i.id === combo.strut.inventoryId)
              : undefined;
            const stock =
              strutItem && combo.strut.inventoryId
                ? bomSourceStatus(
                    combo,
                    sp.deductions,
                    { apparatus: strutItem.apparatus, inventoryId: combo.strut.inventoryId },
                    inventory,
                  )
                : undefined;
            return (
              <RecommendationCard
                key={`${combo.strut.inventoryId ?? combo.strut.id}|${combo.extensions.join('+')}`}
                combo={combo}
                deductions={sp.deductions}
                source={strutItem?.apparatus}
                location={spLocation}
                stock={stock}
                onDeploy={handleDeploy}
                deployDisabled={deploying}
                estimatedLoad={sp.estimatedLoad}
                currentStruts={sp.groupTotal ?? 1}
                onAddStruts={allPending ? handleAddStruts : undefined}
                // handleAddStruts deploys a member only when every piece is on the
                // strut's own rig (bomSourceStatus 'complete'), so the 6×6 re-check
                // judges that rig alone — a refit piece on another rig locks the tap
                // instead of restructuring the shore into Pending legs. (The Add Shore
                // Point modal passes the whole scene: it deploys cross-truck, tracked.)
                inventory={strutItem ? inventory.filter((i) => i.apparatus === strutItem.apparatus) : inventory}
                inventoryRig={strutItem?.apparatus}
              />
            );
          })}
        </div>
      )}
      {sp && recommendations.length === 0 && reason === 'no-match' && (
        <EmptyState
          variant="filtered"
          headline={NO_MATCH_EMPTY.headline}
          reason={NO_MATCH_EMPTY.reason}
        />
      )}
      {sp && !resolving && recommendations.length === 0 && reason === 'no-inventory' && (
        <>
          <p className="fs-assign-notice" role="status">
            No fitting strut is on scene. Deploy one off-book, or add it to a truck.
          </p>
          <div className="fs-assign-list">
            {offBookCombos.map((combo) => (
              <RecommendationCard
                key={`${combo.strut.id}|${combo.extensions.join('+')}`}
                combo={combo}
                deductions={sp.deductions}
                location={spLocation}
                stock={bomSourceStatus(combo, sp.deductions, { apparatus: UNTRACKED_SOURCE }, inventory)}
                onDeploy={handleDeploy}
                deployDisabled={deploying}
                estimatedLoad={sp.estimatedLoad}
                currentStruts={sp.groupTotal ?? 1}
              />
            ))}
          </div>
        </>
      )}
    </Modal>
  );
}
