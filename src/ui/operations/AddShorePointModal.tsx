import { useEffect, useMemo, useRef, useState } from 'react';
import type { BuildingSide, Deductions, DeployedComponent, ShorePoint, ShorePointPatch, ShoreTypeId } from '@core/schema';
import type { StrutCombination } from '@core/load';
import { NO_DEDUCTIONS } from '@core/schema';
import { LOAD_MAX_LENGTH, SHORE_TYPES, THREE_POST_WOOD, parseLoad } from '@core/load';
import { newId } from '@core/id';
import { restructureBatch } from './restructure';
import { getGpsFix } from './locationCapture';
import { compareBuildingValues, nextSeqBase, parseDivisionNumber } from '@core/operation';
import { assembleBom, conversionDeductions, effectiveLengthFrom, isUntracked, pendingReasonFor } from '@core/shorepoint';
import { Button, EmptyState, Modal, TextField, measurementText } from '@ui/primitives';
import { commitHaptic } from '@ui/primitives/haptics';
import { BottomSheetPicker, InlineSegmented } from '@ui/picker';
import { MeasurementInput, DeductionPicker, LedgerChevron, LoadCount, groupByLoad, type ShorePointSeed } from '@ui/quickfind';
import {
  useCommit,
  useCommitMany,
  useDeviceUid,
  useInventory,
  useOperation,
  useRecommendations,
  useShorePoints,
  w3wEnabled,
  convertToWords,
} from '@ui/hooks';
import { DivisionPicker } from './DivisionPicker';
import { BuildingPicker } from './BuildingPicker';
import { SidePicker } from './SidePicker';
import { RecommendationCard, comboModel } from './RecommendationCard';
import { SHORE_TYPE_LABELS, NO_MATCH_EMPTY, cardLocation } from './cardParts';

// Options for the shore-type form control, derived from the shared label map (one
// source of truth; #435 dedup) in the canonical SHORE_TYPES catalog order. Full
// names (`Vertical T-Shore`, …) stay in that catalog (core/load/plates.ts).
const SHORE_TYPE_OPTIONS = SHORE_TYPES.map((t) => ({ value: t.id, label: SHORE_TYPE_LABELS[t.id] }));

// v3.9.1 lesson: ONLY 3-Post auto-fills its wood (THREE_POST_WOOD, 6×6 — one shared
// source in core/load/plates.ts, also used by the Add-N-struts one-tap below and by
// the Assign Equipment sheet). T-Shore / Double-T can be built 4×4 or 6×6 by load and
// span — the operator must choose explicitly. Symmetric by design (SME-2, 2026-07-28):
// switching AWAY from 3-Post retracts this auto-fill, but only while BOTH woods still
// read exactly as seeded — anything else is an operator choice and is never clobbered.
// The test is value-equality, not touched-ness: an operator who changes 6×6 → 4×4 →
// 6×6 lands back on the seed and the retraction fires. Accepted — nothing in the form
// records intent, and the retracted state (None/None) is the explicit-choice default
// the v3.9.1 doctrine wants for a T-Shore anyway.

/** Total-cards sanity threshold (shores × struts/shore) — warn, never block (#220 OQ2). */
const QTY_WARN_THRESHOLD = 10;

const shoreTypeLabel = (id: ShoreTypeId) => SHORE_TYPE_OPTIONS.find((o) => o.value === id)!.label;
const strutsPerShoreOf = (id: ShoreTypeId) => SHORE_TYPES.find((t) => t.id === id)!.strutsPerShore;

type Captured = { coords: { lat: number; lng: number }; w3w?: string } | null;

/** Everything the operator can enter: what the form opens with, and what closing it can lose. */
interface FormEntries {
  division: number;
  building: string;
  area: string;
  side: BuildingSide | undefined;
  assignedResource: string;
  shoreType: ShoreTypeId;
  qty: string;
  measurementEighths: number;
  deductions: Deductions;
  estimatedLoad: string;
  label: string;
  captured: Captured;
}

export interface AddShorePointModalProps {
  open: boolean;
  onClose: () => void;
  /** When truthy the modal pre-populates for editing (Pending only, #220 3-R). */
  shorePoint?: ShorePoint | null;
  /** Create mode only — the opening and load carried from Quick Find (#577). */
  seed?: ShorePointSeed;
  /** Create mode only — receives the committed points (board scroll + announce). */
  onAdded?: (added: ShorePoint[]) => void;
  /** One-step deploy outcome: which points deployed vs stayed Pending (out of
   *  stock), so the board can announce "deployed X of N" honestly (audit W1). */
  onDeployed?: (deployed: ShorePoint[], pending: ShorePoint[], model: string) => void;
}

export function AddShorePointModal({ open, onClose, shorePoint, seed, onAdded, onDeployed }: AddShorePointModalProps) {
  const operation = useOperation();
  const shorePoints = useShorePoints();
  const inventory = useInventory();
  const commit = useCommit();
  const commitMany = useCommitMany();
  const getUid = useDeviceUid();
  const editing = !!shorePoint;
  // v3 one-step: Find Available Struts + Deploy live in this form. v4 two-step:
  // describe → Pending → assign from the board (Assign Equipment sheet — which
  // stays available in BOTH modes). Editing never finds/deploys, so the inline
  // section is create-mode only.
  const inlineMode = !!operation?.inlineDeploy && !editing;
  // One-step mode has nothing to deploy when no strut is available on scene (every
  // rig out, or no stock at all). Rather than let it silently fall back to a Pending
  // card (Alex), surface it: a notice + the create button relabeled "Add to Pending".
  const noDeployableStock = inlineMode && !inventory.some((i) => i.type === 'strut' && (i.available ?? 0) > 0);

  const [division, setDivision] = useState(1);
  const [building, setBuilding] = useState('');
  const [area, setArea] = useState('');
  const [side, setSide] = useState<BuildingSide | undefined>(undefined);
  const [assignedResource, setAssignedResource] = useState('');
  const [shoreType, setShoreType] = useState<ShoreTypeId>('t-shore');
  const [qty, setQty] = useState('1');
  const [measurementEighths, setMeasurementEighths] = useState(0);
  const [deductions, setDeductions] = useState<Deductions>(NO_DEDUCTIONS);
  const [estimatedLoad, setEstimatedLoad] = useState('');
  const [label, setLabel] = useState('');
  // #441 — location captured IN this form (the explicit control), written onto the
  // created point(s) at submit. coords land instantly from GPS; w3w fills in once the
  // conversion returns. Seeded from the point being edited; reset for a new point (a
  // GPS fix is per-physical-spot, so it never carries over like division/area).
  const [captured, setCaptured] = useState<Captured>(null);
  const [capturing, setCapturing] = useState(false);

  // Inline find/deploy UI state (create + one-step mode only).
  const [found, setFound] = useState(false);
  const [deploying, setDeploying] = useState(false);
  const [deployError, setDeployError] = useState<string | null>(null);

  // Group membership for the edit path — the physical shore's live legs (Double-T /
  // 3-Post) or just this point. Drives the D2 re-measure confirmation (H3/#417): a
  // sizing edit fans to every leg, so if a leg is already SET we confirm first.
  const editMembers = useMemo(
    () =>
      shorePoint?.groupId
        ? shorePoints.filter((p) => p.groupId === shorePoint.groupId && p.deletedAt == null)
        : shorePoint
          ? [shorePoint]
          : [],
    [shorePoint, shorePoints],
  );
  const setLegCount = editMembers.filter((m) => m.status !== 'pending').length;
  const [remeasureConfirm, setRemeasureConfirm] = useState(false);

  // Location, Assigned and Label fold into one row, so the measurement is on the first
  // phone screen (#577 A1-11).
  const [detailsOpen, setDetailsOpen] = useState(false);
  const resultsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!found) return;
    // The Find button is gone: move the focus and the view to the count.
    resultsRef.current?.focus({ preventScroll: true });
    resultsRef.current?.scrollIntoView?.({ block: 'start' });
  }, [found]);

  // X and Escape ask first when an entry differs from what the form opened with. The
  // values that the form itself carried in are not entries (#577 A1-9).
  const entries: FormEntries = {
    division, building, area, side, assignedResource, shoreType, qty, measurementEighths, deductions, estimatedLoad, label, captured,
  };
  const [openedWith, setOpenedWith] = useState<FormEntries | null>(null);
  const [discardAsk, setDiscardAsk] = useState(false);
  // Text that cannot be read ("6.3") commits 0, so the value alone cannot say "typed".
  const [measured, setMeasured] = useState(false);
  const changed =
    openedWith !== null &&
    ((measured && measurementEighths === 0) ||
      (Object.keys(entries) as (keyof FormEntries)[]).some((k) => JSON.stringify(entries[k]) !== JSON.stringify(openedWith[k])));

  useEffect(() => {
    if (!open) return;
    // Last-used defaults (#220, #248 re-drive): the newest point in the op seeds
    // the LOCATION block — building / division / area / crew — so a new point in
    // the same spot is near-zero effort. Shore type is DELIBERATELY not carried
    // (SIM-IV O-6, Alex 2026-07-02): each shore's type is its own decision, and a
    // silent carry-over made SP2 a 3-Post nobody chose. It resets to T-Shore every
    // open; the operator picks it per point.
    const from = shorePoint ?? shorePoints[shorePoints.length - 1];
    const init: FormEntries = {
      division: parseDivisionNumber(from?.division) ?? 1,
      building: from?.building ?? '',
      area: from?.area ?? '',
      side: from?.side, // side is a location attribute — carries over like division/area
      assignedResource: from?.assignedResource ?? '',
      qty: '1',
      ...(shorePoint
        ? {
            shoreType: shorePoint.shoreType,
            measurementEighths: shorePoint.measurementEighths,
            deductions: shorePoint.deductions,
            estimatedLoad: shorePoint.estimatedLoad != null ? String(shorePoint.estimatedLoad) : '',
            label: shorePoint.label ?? '',
            captured: shorePoint.coords
              ? { coords: shorePoint.coords, ...(shorePoint.w3w ? { w3w: shorePoint.w3w } : {}) }
              : null,
          }
        : {
            shoreType: 't-shore',
            // Quick Find carries the opening and the load only: wood and plates stay unpicked (#577).
            measurementEighths: seed?.measurementEighths ?? 0,
            deductions: NO_DEDUCTIONS,
            estimatedLoad: seed?.estimatedLoad ?? '',
            label: '',
            captured: null, // GPS is per-physical-spot — never carried from the last point
          }),
    };
    setDivision(init.division);
    setBuilding(init.building);
    setArea(init.area);
    setSide(init.side);
    setAssignedResource(init.assignedResource);
    setShoreType(init.shoreType);
    setQty(init.qty);
    setMeasurementEighths(init.measurementEighths);
    setDeductions(init.deductions);
    setEstimatedLoad(init.estimatedLoad);
    setLabel(init.label);
    setCaptured(init.captured);
    setOpenedWith(init);
    setMeasured(false);
    setDiscardAsk(false);
    setDetailsOpen(false);
    setCapturing(false);
    setFound(false);
    setDeploying(false);
    setDeployError(null);
    // Deliberately keyed on open alone — the form must NOT re-seed itself from
    // a mid-edit store update (e.g. a peer event re-rendering the board).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Only X and Escape come through here: a save or a deploy closes the form directly.
  const requestClose = () => (changed && !deploying ? setDiscardAsk(true) : onClose());

  function selectShoreType(next: ShoreTypeId) {
    const prev = shoreType; // the closure value IS the type we're leaving
    setShoreType(next);
    if (next === '3-post') {
      setDeductions((d) => conversionDeductions('3-post', d));
      return;
    }
    // Leaving 3-Post: retract the auto-fill so 6×6 can't ride into a T-Shore /
    // Double-T the operator never picked it for (SME-2, the v3.9.1 explicit-choice
    // doctrine — the invariant has to hold symmetrically, not just on entry). Only
    // when BOTH woods still match the seed exactly; any other pair is a choice the
    // operator made and is never clobbered (see the THREE_POST_WOOD note on why
    // value-equality, not touched-ness). Gated on `prev` so a T-Shore → Double-T
    // switch leaves a deliberate 6×6 alone.
    if (prev === '3-post') {
      setDeductions((d) =>
        d.headerWood === THREE_POST_WOOD.headerWood && d.footerWood === THREE_POST_WOOD.footerWood
          ? { ...d, headerWood: NO_DEDUCTIONS.headerWood, footerWood: NO_DEDUCTIONS.footerWood }
          : d,
      );
    }
  }

  // #441 — the explicit in-form capture. GPS coords land immediately (shown as the
  // coords chip); the what3words conversion follows and upgrades to the words. Any
  // failure (permission denied, no fix, offline, quota) is swallowed — coords stay
  // if we got them, and the words backfill converts after save. Never blocks submit.
  async function handleCaptureLocation() {
    if (capturing) return;
    setCapturing(true);
    try {
      const coords = await getGpsFix();
      setCaptured({ coords });
      if (w3wEnabled() && navigator.onLine) {
        try {
          const w3w = await convertToWords(coords);
          setCaptured({ coords, w3w });
        } catch (err) {
          if (import.meta.env.DEV) console.warn('[AddShorePoint] w3w conversion failed:', err);
        }
      }
    } catch (err) {
      if (import.meta.env.DEV) console.warn('[AddShorePoint] no GPS fix:', err);
    } finally {
      setCapturing(false);
    }
  }

  const qtyNum = qty.trim() === '' ? NaN : Number(qty);
  const qtyValid = Number.isInteger(qtyNum) && qtyNum >= 1;
  // KB-7: qty = number of SHORES; the shore type drives struts per shore
  // (T-Shore 1, Double-T 2, 3-Post 3). Cards created = shores × struts/shore.
  const strutsPerShore = strutsPerShoreOf(shoreType);
  const totalStruts = qtyValid ? qtyNum * strutsPerShore : 0;
  const effective = effectiveLengthFrom(measurementEighths, deductions);

  // "Number of Shore Sets" stamps N INDEPENDENT physical shores — they do NOT share
  // a groupId or move in lock-step (that grouping is per-shore, driven by the shore
  // TYPE: Double-T = 2 struts, 3-Post = 3). The v3 "qty>1 shares a groupId" mental
  // model primes exactly the wrong expectation, so the form says so out loud when
  // qty>1 (SIM-IV O-5, #400). The struts-per-shore ratio note rides alongside it.
  const qtyHelper = (() => {
    if (!qtyValid) return undefined;
    const parts: string[] = [];
    if (qtyNum > 1) parts.push('Each set is its own independent shore point');
    // The KB-7 struts-per-shore ratio, shown only when it's non-trivial (Double-T,
    // 3-Post). For a 1-strut T-Shore "N T-Shore = N struts" is noise.
    if (strutsPerShore > 1)
      parts.push(
        `${qtyNum} ${shoreTypeLabel(shoreType)} = ${totalStruts} struts${
          totalStruts > QTY_WARN_THRESHOLD ? ' — double-check the count' : ''
        }`,
      );
    return parts.length ? parts.join(' · ') : undefined;
  })();

  // Estimated load (lbs) — optional planning input feeding the engine's capacity
  // gating. Blank = 0 (no-load). Must be non-negative and within range.
  const { loadNum, loadProblem } = parseLoad(estimatedLoad);

  const buildingRequired = !!operation?.multiBuilding;
  // Distinct buildings already placed in this op — the BuildingPicker's list. A
  // new name joins it once its first shore point is saved (building is per-point,
  // not operation-level — it rides the same carry-over as division/shore type).
  const buildingsUsed = useMemo(
    () => [...new Set(shorePoints.map((sp) => sp.building).filter((b): b is string => !!b))].sort(compareBuildingValues),
    [shorePoints],
  );

  const disabledReason =
    measurementEighths <= 0
      ? 'Enter the opening measurement'
      : deductions.headerWood === 'none' || deductions.footerWood === 'none'
        ? 'Pick header and footer wood'
        : effective <= 0
          ? 'Deductions consume the whole opening'
          : loadProblem
            ? loadProblem
            : !editing && !qtyValid
              ? 'Number of Shore Sets must be a whole number of 1 or more'
              : buildingRequired && building.trim() === ''
                ? 'Enter the building'
                : null;
  const canSubmit = disabledReason === null;

  // Group picker source: the distinct apparatus already on scene (40-inventory).
  // assignedResource stores the rig NAME (what the card + Command roll-up show).
  const apparatusOptions = useMemo(() => {
    const names = [...new Set(inventory.map((i) => i.apparatus).filter(Boolean))].sort();
    return [{ value: '', label: '— None —' }, ...names.map((n) => ({ value: n, label: n }))];
  }, [inventory]);

  // #409: in-stock plates sort first in the deduction pickers — scoped to the
  // assigned rig when one is set, department-wide otherwise. Only filters when
  // plate stock is tracked at all (an empty inventory keeps the flat catalog).
  const availablePlateIds = useMemo(() => {
    const plates = inventory.filter((i) => i.type === 'plate' && i.plateId);
    if (plates.length === 0) return undefined;
    const scoped = assignedResource ? plates.filter((i) => i.apparatus === assignedResource) : plates;
    return new Set(scoped.filter((i) => i.available > 0).map((i) => i.plateId!));
  }, [inventory, assignedResource]);

  // Draft shore point for the inline recommendation engine — same fields a saved
  // point carries, so findForShorePoint computes identically (no UI-side math).
  const draftSp = useMemo<ShorePoint | null>(() => {
    if (!operation || measurementEighths <= 0) return null;
    return {
      id: 'draft',
      opId: operation.id,
      division: String(division),
      ...(building.trim() ? { building: building.trim() } : {}),
      ...(area.trim() ? { area: area.trim() } : {}),
      shoreType,
      measurementEighths,
      deductions,
      ...(loadNum > 0 ? { estimatedLoad: loadNum } : {}),
      status: 'pending',
    };
  }, [operation, division, building, area, shoreType, measurementEighths, deductions, loadNum]);

  const recommendations = useRecommendations(inlineMode && found ? draftSp : null);
  const noResultsReason =
    inlineMode && found && draftSp && recommendations.length === 0 ? pendingReasonFor(draftSp, inventory) : undefined;

  // The not-yet-saved point's location, formatted by the SAME cardLocation every saved
  // card/row/tile uses (building · division · side · area). `side` is layered on here
  // rather than put on draftSp: it is display-only, so the recommendation input above
  // stays exactly what the engine needs.
  const draftLocation = useMemo(
    () => (draftSp ? cardLocation({ ...draftSp, ...(side ? { side } : {}) }) : undefined),
    [draftSp, side],
  );

  // The struts of ONE physical shore (KB-7: T-Shore=1, Double-T=2, 3-Post=3,
  // sharing a groupId), carrying the given created-order number. Shared by the add
  // flow (one call per shore) and the edit-time type-change rebuild (handleSaveEdit).
  // `type` + `deds` override the form's selections for the Add-N-struts one-tap fix
  // (a 3-Post builds on THREE_POST_WOOD — passed in, because the form's setDeductions
  // has not landed in this closure yet).
  function buildShoreStruts(
    seq: number | undefined,
    type: ShoreTypeId = shoreType,
    deds: Deductions = deductions,
  ): ShorePoint[] {
    const perShore = strutsPerShoreOf(type);
    const groupId = perShore > 1 ? newId() : undefined;
    return Array.from({ length: perShore }, (_, strut) => ({
      id: newId(),
      opId: operation!.id,
      ...(seq != null ? { seq } : {}),
      division: String(division),
      ...(building.trim() ? { building: building.trim() } : {}),
      ...(area.trim() ? { area: area.trim() } : {}),
      ...(side ? { side } : {}),
      shoreType: type,
      ...(groupId ? { groupId, groupIndex: strut + 1, groupTotal: perShore } : {}),
      measurementEighths,
      deductions: deds,
      ...(label.trim() ? { label: label.trim() } : {}),
      ...(assignedResource ? { assignedResource } : {}),
      ...(loadNum > 0 ? { estimatedLoad: loadNum } : {}),
      // #441 — the in-form capture rides onto every point of this add (one square per
      // group/spot). w3w may be absent if the conversion hadn't returned; the board
      // backfill fills it in from the coords.
      ...(captured?.coords ? { coords: captured.coords } : {}),
      ...(captured?.w3w ? { w3w: captured.w3w } : {}),
      status: 'pending',
    }));
  }

  // One add fans out to cards = shores × struts/shore (KB-7); multi-strut shores
  // share one groupId per physical shore. Shared by Save-as-Pending and Deploy.
  // Stable per-op number: max(existing)+1 per PHYSICAL shore (max, not count, so a
  // deleted number is never reused).
  function buildPoints(type: ShoreTypeId = shoreType, deds: Deductions = deductions): ShorePoint[] {
    const baseSeq = nextSeqBase(shorePoints);
    const points: ShorePoint[] = [];
    for (let shore = 0; shore < qtyNum; shore++) {
      points.push(...buildShoreStruts(baseSeq + shore + 1, type, deds));
    }
    return points;
  }

  // Create the Pending card(s) — the two-step "Add Shore Point" and the one-step
  // "Save as Pending" both land here. One atomic batch (#220).
  async function handleCreatePending() {
    if (!canSubmit || !operation) return;
    const uid = await getUid();
    const at = Date.now();
    const points = buildPoints();
    const result = await commitMany(
      points.map((sp) => ({ type: 'ShorePointAdded', id: newId(), opId: operation.id, at, by: uid, shorePoint: sp })),
    );
    if (result.ok) {
      commitHaptic();
      onAdded?.(points);
      onClose();
    }
  }

  // One-step deploy: create the point(s), then put the chosen combo on each.
  // `typeOverride` is the Add-N-struts one-tap fix — build at the shore type the
  // load needs instead of the form's selection (accepted mockup 2026-07-01) — and
  // `deductionsOverride` the wood that type is built on (a 3-Post: THREE_POST_WOOD,
  // which the card re-checked the strut at — accepted mockup 2026-10-20). With an
  // override the form controls follow, so the officer sees what was built — but only
  // once the points exist: a one-tap stopped by a guard below, or a failed create,
  // leaves the officer's own shore type and wood untouched (#536 review L3).
  async function handleDeploy(combo: StrutCombination, typeOverride?: ShoreTypeId, deductionsOverride?: Deductions) {
    // The card buttons carry the form's lock (deployDisabled + reason), but the
    // handler re-checks too: `found` outlives the inputs it was pressed on, so a
    // post-Find edit (wood cleared by a type switch, an over-limit load, a blank
    // count) must never save through a card (2026-10-17 merge review, High).
    if (!operation || deploying || !canSubmit) return;
    const type = typeOverride ?? shoreType;
    const inventoryId = combo.strut.inventoryId;
    const item = inventoryId ? inventory.find((i) => i.id === inventoryId) : undefined;
    if (!inventoryId || !item) {
      setDeployError('That strut is no longer in inventory — re-check stock.');
      return;
    }
    setDeploying(true);
    setDeployError(null);
    const uid = await getUid();
    const at = Date.now();
    const points = buildPoints(type, deductionsOverride ?? deductions);
    if (points.length === 0) {
      setDeploying(false);
      return; // nothing to build (a bad count) — never reach points[0] below
    }
    // Per-strut over-capacity at the BUILT type: deploying short of the struts the
    // load needs. The card gated Deploy behind the team ack, so firing IS the ack.
    const shortDeploy =
      !combo.unrated && combo.capacity > 0 && loadNum > 0 && loadNum / strutsPerShoreOf(type) > combo.capacity;
    const addResult = await commitMany(
      points.map((sp) => ({ type: 'ShorePointAdded', id: newId(), opId: operation.id, at, by: uid, shorePoint: sp })),
    );
    if (!addResult.ok) {
      setDeployError('Could not create the shore point — try again.');
      setDeploying(false);
      return;
    }
    if (typeOverride) {
      setShoreType(typeOverride);
      if (deductionsOverride) setDeductions(deductionsOverride);
    }
    // commitMany can't carry inventory events — deploy each created point with a
    // single commit (its own pre-flight + decrement-abort-on-zero transaction).
    // The chosen combo goes on every point of the add (same opening, same strut).
    // Honor each result: when stock runs out mid-batch the overflow points stay
    // Pending — surface "deployed X of N" instead of a silent success (audit W1).
    const model = comboModel(combo);
    // #452 — every member re-resolves its OWN source row. The old loop pinned the
    // chosen row for the whole set, so member 2 aborted "stock exhausted" while
    // identical struts sat on another rig. `inventory` here is a render snapshot
    // that can't refresh mid-loop, so sourcing draws from a working copy decremented
    // after each successful member — member 2 then finds the next rig's row on its
    // own. Per-rig sourcing (ADR-033) is intact: each member draws a NEW complete
    // source row; one member is never split across rows.
    const working = inventory.map((i) => ({ ...i }));
    const consume = (bom: DeployedComponent[]) => {
      for (const c of bom) {
        if (isUntracked(c)) continue; // off-book — no stock consequence
        const row = working.find((i) => i.id === c.inventoryId);
        if (row) row.available -= 1;
      }
    };
    // How off-book the FIRST member's assembly already is (a plate no rig on scene
    // stocks — the operator picked it in the form and deployed anyway). Anything
    // beyond this count is a piece the working copy just ran out of, and letting
    // that ride would deploy a silently untracked component — exactly what ADR-033
    // forbids. Such a member stays Pending instead, same as before this fix, when
    // the store's decrement transaction was what aborted it. Deductions are uniform
    // across `points` (one form state), so one baseline covers every member.
    // Only PLATES count toward the baseline: a recommended strut and its extensions
    // are on scene by construction (inventory-mode engine), but the 3-Post one-tap can
    // hand over an extension set re-derived at 6×6 that no rig stocks — that member
    // stays Pending rather than deploying an extension nobody was shown as off-book.
    const baselineOffBook = assembleBom(
      combo,
      points[0]!.deductions,
      { apparatus: item.apparatus, inventoryId },
      inventory,
    ).filter((c) => isUntracked(c) && (c.role === 'top-plate' || c.role === 'bottom-plate')).length;

    const deployed: ShorePoint[] = [];
    const pending: ShorePoint[] = [];
    let exhausted = false;
    for (const p of points) {
      if (exhausted) {
        pending.push(p);
        continue;
      }
      // Prefer the row the operator's card pointed at; fall back to any rig still
      // stocking the same strut model.
      const strutRow =
        working.find((i) => i.id === inventoryId && i.available > 0) ??
        working.find((i) => i.type === 'strut' && i.model === combo.strut.model && i.available > 0);
      // Each member sources its own full BOM (ADR-033); the store decrements every
      // tracked component atomically. Honor each result so an exhausted-stock member
      // stays Pending (audit W1) rather than failing the whole group.
      const deployedBom = strutRow
        ? assembleBom(combo, p.deductions, { apparatus: strutRow.apparatus, inventoryId: strutRow.id }, working)
        : undefined;
      if (!deployedBom || deployedBom.filter(isUntracked).length > baselineOffBook) {
        pending.push(p); // no strut left on scene, or a piece just ran out
        continue;
      }
      const result = await commit({
        type: 'EquipmentDeployed',
        id: newId(),
        opId: operation.id,
        at: Date.now(),
        by: uid,
        spId: p.id,
        deployedBom,
        // The card's gates held Deploy until acknowledged — persist the acks so the
        // store's off-UI deploy guard accepts what the operator already recorded.
        ...(combo.unrated ? { unratedAcknowledged: true } : {}),
        ...(shortDeploy ? { overCapacityAcknowledged: true } : {}),
      });
      if (result.ok) {
        deployed.push(p);
        consume(deployedBom);
      } else {
        // The store refused a source this pass judged available — stock moved under
        // us. Stop rather than hammer; every remaining point stays Pending.
        pending.push(p);
        exhausted = true;
      }
    }
    if (deployed.length > 0) commitHaptic(); // no success buzz when nothing deployed
    onDeployed?.(deployed, pending, model); // board owns the lane focus + announce
    onClose();
  }

  // Edit an existing Pending point (#220 3-R). assignedResource is reassignable
  // throughout the op; measurement/shore type lock once past Pending (reducer).
  async function handleSaveEdit(confirmed = false) {
    if (!canSubmit || !operation || !shorePoint) return;
    const uid = await getUid();
    const sp = shorePoint;

    // A shore-type change that changes the STRUT COUNT can't be a simple patch — it
    // restructures the physical shore (T-Shore=1, Double-T=2, 3-Post=3 struts). When
    // the whole physical shore is still Pending, rebuild it: hard-remove the old
    // struts and recreate the group at the new count, KEEPING the shore's number
    // (seq) and applying the edited location/measurement. Grow adds struts; shrink
    // drops the extras (Alex's call). A mate already deployed (mixed-status group)
    // falls through to the plain patch below — never tear down a deployed strut.
    const members = editMembers;
    if (members.every((m) => m.status === 'pending') && strutsPerShore !== members.length) {
      const at = Date.now();
      // #441 — buildShoreStruts already spreads the form's captured location (seeded
      // from this point on open), so the rebuilt legs keep the shore's 3m square.
      const rebuilt = buildShoreStruts(sp.seq);
      const result = await commitMany(restructureBatch(members, rebuilt, operation.id, uid, at));
      if (result.ok) {
        commitHaptic();
        onAdded?.(rebuilt);
        onClose();
      }
      return;
    }

    const patch: ShorePointPatch = {};
    if (String(division) !== sp.division) patch.division = String(division);
    const newBuilding = building.trim() || null;
    if (newBuilding !== (sp.building ?? null)) patch.building = newBuilding;
    const newArea = area.trim() || null;
    if (newArea !== (sp.area ?? null)) patch.area = newArea;
    const newSide = side ?? null;
    if (newSide !== (sp.side ?? null)) patch.side = newSide;
    const newResource = assignedResource || null;
    if (newResource !== (sp.assignedResource ?? null)) patch.assignedResource = newResource;
    if (shoreType !== sp.shoreType) patch.shoreType = shoreType;
    if (measurementEighths !== sp.measurementEighths) patch.measurementEighths = measurementEighths;
    const newLoad = loadNum > 0 ? loadNum : null;
    if (newLoad !== (sp.estimatedLoad ?? null)) patch.estimatedLoad = newLoad;
    if (
      deductions.headerWood !== sp.deductions.headerWood ||
      deductions.footerWood !== sp.deductions.footerWood ||
      deductions.topPlate !== sp.deductions.topPlate ||
      deductions.bottomPlate !== sp.deductions.bottomPlate
    ) {
      patch.deductions = deductions;
    }
    const newLabel = label.trim() || null;
    if (newLabel !== (sp.label ?? null)) patch.label = newLabel;

    // #441 — a recapture in the edit form. Coords + words travel together; new coords
    // with words not-yet-returned clear the stale words (the backfill re-converts). Fans
    // to every group member below (one 3m square per physical shore).
    const newCoords = captured?.coords ?? null;
    const oldCoords = sp.coords ?? null;
    if (newCoords?.lat !== oldCoords?.lat || newCoords?.lng !== oldCoords?.lng) {
      patch.coords = newCoords;
    }
    const newW3w = captured?.w3w ?? null;
    if (newW3w !== (sp.w3w ?? null)) patch.w3w = newW3w;

    if (Object.keys(patch).length === 0) {
      onClose();
      return;
    }

    // A grouped shore is ONE physical shore — its legs must stay identical in every
    // edited field (measurement, deductions, location, load, label, assigned crew),
    // or they diverge into different effective + cut lengths for the same shore
    // (2026-07-02 audit #3: editing one leg's measurement left its mate at the old
    // length — an unbuildable, un-warned shore). Fan the SAME patch to every live
    // group-mate (`members`, computed above); an ungrouped shore is just [sp], so a
    // single-strut edit keeps the existing one-event path. A shore-type change never
    // reaches here (it always changes the strut count → the rebuild branch above).
    // D2 (2026-07-04 audit H3/#417): the fan-out above now reaches DEPLOYED legs too,
    // so one physical shore keeps one length. Don't re-spec a set strut silently — when
    // a fit-affecting field changed and a leg is already set, confirm first (the set
    // strut then flags for re-check via the honest re-verify verdict).
    const sizingChanged =
      patch.measurementEighths !== undefined || patch.deductions !== undefined || patch.shoreType !== undefined;
    if (sizingChanged && setLegCount > 0 && !confirmed) {
      setRemeasureConfirm(true);
      return;
    }

    const at = Date.now();
    const edits = members.map((m) => ({
      type: 'ShorePointEdited' as const,
      id: newId(),
      opId: operation.id,
      at,
      by: uid,
      spId: m.id,
      patch,
    }));
    const result = edits.length > 1 ? await commitMany(edits) : await commit(edits[0]!);
    if (result.ok) {
      commitHaptic();
      onClose();
    }
  }

  const hasResults = inlineMode && !noDeployableStock && found && recommendations.length > 0;
  const seedLoad = seed ? parseLoad(seed.estimatedLoad).loadNum : 0;
  const detailsSummary =
    assignedResource || label.trim() || captured
      ? [
          assignedResource,
          label.trim(),
          captured ? (captured.w3w ? `///${captured.w3w}` : 'location captured') : 'no location',
        ]
          .filter(Boolean)
          .join(' · ')
      : 'None — tap to add';

  // The submit action: edit → Save; one-step create → Save as Pending (Deploy
  // lives on the result cards); two-step create → Add Shore Point. It rides at the
  // BOTTOM OF THE FORM CONTENT (#248 re-drive) — NOT the modal's pinned footer — so
  // a long form reads as scrollable. A pinned bar capped the form and hid the
  // measurement / deductions / load fields below it.
  const submitAction = editing ? (
    <Button
      variant="primary"
      fullWidth
      disabled={!canSubmit}
      disabledReason={disabledReason ?? undefined}
      onPress={() => handleSaveEdit()}
    >
      Save
    </Button>
  ) : inlineMode ? (
    <Button
      // No stock to deploy → this IS the action, so emphasize it (primary) and
      // name it for what it does. Otherwise it's the secondary escape hatch.
      variant={noDeployableStock ? 'primary' : 'secondary'}
      fullWidth
      disabled={!canSubmit}
      disabledReason={disabledReason ?? undefined}
      onPress={handleCreatePending}
    >
      {noDeployableStock ? 'Add to Pending' : 'Save as Pending'}
    </Button>
  ) : (
    <Button
      variant="primary"
      fullWidth
      disabled={!canSubmit}
      disabledReason={disabledReason ?? undefined}
      onPress={handleCreatePending}
    >
      Add Shore Point
    </Button>
  );

  return (
    <>
    <Modal
      open={open}
      onClose={requestClose}
      title={editing ? 'Edit Shore Point' : 'Add Shore Point'}
      variant="form"
    >
      {/* Field order (#248 re-drive 2): Building → Division · Area/Room # → Details
          (Location · Group · Label, folded, #577) → Shore Type → Quantity → Measurement → Deductions → Est. Load →
          (inline) Find. Location first, then identity, then sizing. */}
      <div className="fs-ops-form">
        {buildingRequired && (
          <BuildingPicker value={building} onChange={setBuilding} buildings={buildingsUsed} />
        )}
        {/* Division · Side · Area/Room # share one line (O-9); Group drops below. */}
        <div className="fs-ops-row3">
          <DivisionPicker value={division} onChange={setDivision} />
          <SidePicker value={side} onChange={setSide} />
          <TextField label="Area / Room #" value={area} onChange={setArea} placeholder="Optional" />
        </div>
        <div className="fs-qf-deductions">
          <button
            type="button"
            className="fs-ledger-toggle fs-ledger-toggle--wrap"
            aria-expanded={detailsOpen}
            onClick={() => setDetailsOpen((o) => !o)}
          >
            <span className="fs-ledger-toggle-text">
              <span className="fs-ledger-toggle-label">Details</span>
              <span className="fs-ledger-toggle-state">{detailsSummary}</span>
            </span>
            <LedgerChevron />
          </button>
          {detailsOpen && (
            <>
              {/* #441 — explicit location capture, right with the geographic fields. Coords
                  land instantly; the what3words words confirm before save. Optional + never
                  blocks submit; a point saved without it can be captured from the board. */}
              <div className="fs-asp-loc">
                <span className="fs-field-label">Location</span>
                {captured ? (
                  <>
                    <div className="fs-asp-loc-captured">
                      {captured.w3w ? (
                        <>
                          <span className="fs-spc-w3w-slashes" aria-hidden="true">
                            {'///'}
                          </span>
                          <span className="fs-spc-w3w-words">{captured.w3w}</span>
                        </>
                      ) : (
                        <span className="fs-spc-w3w-words">
                          {captured.coords.lat.toFixed(5)}, {captured.coords.lng.toFixed(5)}
                        </span>
                      )}
                      <button
                        type="button"
                        className="fs-asp-loc-recapture"
                        onClick={handleCaptureLocation}
                        disabled={capturing}
                      >
                        {capturing ? 'Capturing…' : 'Recapture'}
                      </button>
                    </div>
                    <span className="fs-asp-loc-hint">
                      {captured.w3w
                        ? `Saved with this shore point · ${captured.coords.lat.toFixed(5)}, ${captured.coords.lng.toFixed(5)}`
                        : w3wEnabled()
                          ? 'Coordinates saved — the 3 words fill in once online.'
                          : 'Coordinates saved with this shore point.'}
                    </span>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="fs-spc-w3w fs-spc-w3w--capture fs-asp-loc-btn"
                      onClick={handleCaptureLocation}
                      disabled={capturing}
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <circle cx="12" cy="12" r="3.5" />
                        <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
                      </svg>
                      {capturing ? 'Capturing…' : 'Capture location (what3words)'}
                    </button>
                    <span className="fs-asp-loc-hint">
                      Uses this device&rsquo;s GPS. Optional — you can also capture it later from the board.
                    </span>
                  </>
                )}
              </div>
              {(apparatusOptions.length > 1 || assignedResource) && (
                <BottomSheetPicker
                  label="Assigned"
                  options={apparatusOptions}
                  value={assignedResource}
                  onSelect={setAssignedResource}
                />
              )}
              <TextField label="Label" value={label} onChange={setLabel} placeholder="Optional — e.g. West Wall Window" />
            </>
          )}
        </div>
        <InlineSegmented label="Shore type" options={SHORE_TYPE_OPTIONS} value={shoreType} onChange={selectShoreType} />
        {!editing && (
          <TextField
            label="Number of Shore Sets"
            value={qty}
            onChange={setQty}
            inputMode="numeric"
            maxLength={3}
            helper={qtyHelper}
          />
        )}
        {seed && !editing && (
          <p className="fs-asp-seed">
            From Quick Find: {measurementText(seed.measurementEighths)}
            {seedLoad > 0 && `, ${seedLoad.toLocaleString('en-US')} lbs`}.
            {(deductions.headerWood === 'none' || deductions.footerWood === 'none') &&
              ' Header and footer wood are still yours to pick.'}
            {seed.platesPicked &&
              deductions.topPlate === 'none' &&
              deductions.bottomPlate === 'none' &&
              ' Your Quick Find plates did not carry over.'}
          </p>
        )}
        <MeasurementInput
          value={measurementEighths}
          onChange={(next) => {
            setMeasured(true);
            setMeasurementEighths(next);
          }}
        />
        <DeductionPicker
          measurementEighths={measurementEighths}
          value={deductions}
          onChange={setDeductions}
          collapsible
          requireWood
          availablePlateIds={availablePlateIds}
          stockLabel={assignedResource || undefined}
        />
        <TextField
          label="Estimated load (lbs) — optional"
          value={estimatedLoad}
          onChange={setEstimatedLoad}
          inputMode="numeric"
          maxLength={LOAD_MAX_LENGTH}
          placeholder="e.g. 15,000"
          helper="Leave blank if unknown"
        />

        {inlineMode && noDeployableStock && (
          <p className="fs-assign-notice" role="status">
            No stock available to deploy — this will be added to Pending.
          </p>
        )}
        {inlineMode && !noDeployableStock && (
          <>
            {!found && (
              <Button
                variant="primary"
                fullWidth
                disabled={!canSubmit}
                disabledReason={disabledReason ?? undefined}
                onPress={() => setFound(true)}
              >
                Find Available Struts
              </Button>
            )}
            {hasResults && (
              <div className="fs-asp-results" ref={resultsRef} tabIndex={-1}>
                <h3 className="fs-asp-results-title">
                  <LoadCount groups={groupByLoad(recommendations, loadNum, strutsPerShore)} load={loadNum} />
                </h3>
                {/* Reachable without a scroll past every card (#577 A1-11). */}
                {submitAction}
                <div className="fs-assign-list">
                  {recommendations.map((combo) => (
                    <RecommendationCard
                      key={`${combo.strut.inventoryId ?? combo.strut.id}|${combo.extensions.join('+')}`}
                      combo={combo}
                      deductions={deductions}
                      source={
                        combo.strut.inventoryId
                          ? inventory.find((i) => i.id === combo.strut.inventoryId)?.apparatus
                          : undefined
                      }
                      location={draftLocation}
                      onDeploy={handleDeploy}
                      deployDisabled={deploying || !canSubmit}
                      deployDisabledReason={disabledReason ?? undefined}
                      estimatedLoad={loadNum > 0 ? loadNum : undefined}
                      currentStruts={strutsPerShore}
                      inventory={inventory}
                      onAddStruts={(c, targetType) => {
                        if (!canSubmit) return;
                        // One tap: build at the shore type the load needs, on the wood
                        // that type takes (a 3-Post: THREE_POST_WOOD — the card re-checked
                        // `c` there). Both go in explicitly — the form's own state is never
                        // what the points are built from — and handleDeploy moves the form
                        // controls only after its guards pass and the points exist (L3).
                        void handleDeploy(c, targetType, conversionDeductions(targetType, deductions));
                      }}
                    />
                  ))}
                </div>
              </div>
            )}
            {found && recommendations.length === 0 && noResultsReason === 'no-match' && (
              <EmptyState
                variant="filtered"
                headline={NO_MATCH_EMPTY.headline}
                reason={NO_MATCH_EMPTY.reason}
              />
            )}
            {found && recommendations.length === 0 && noResultsReason === 'no-inventory' && (
              <EmptyState
                variant="upstream-blocked"
                headline="No apparatus stock available"
                reason="A strut that fits exists, but none is available on scene"
              />
            )}
            {deployError && (
              <p role="alert" className="fs-assign-error">
                {deployError}
              </p>
            )}
          </>
        )}
        {/* Submit rides at the end of the scrolling form, not a pinned footer (#248);
            with results on screen it sits above the cards instead (#577). */}
        {!hasResults && submitAction}
      </div>
    </Modal>

    <Modal
      open={open && discardAsk}
      onClose={() => setDiscardAsk(false)}
      title={editing ? 'Discard your changes?' : 'Discard this shore point?'}
      variant="destructive"
      footer={
        <>
          <Button variant="secondary" onPress={() => setDiscardAsk(false)}>
            <span data-modal-cancel>Keep editing</span>
          </Button>
          <Button variant="primary" destructive onPress={onClose}>
            Discard
          </Button>
        </>
      }
    >
      <p>
        {editing
          ? 'The changes are not saved. The saved shore point stays as it was.'
          : `${measurementEighths > 0 ? `${measurementText(measurementEighths)} opening, ` : ''}${shoreTypeLabel(shoreType)}, Div ${division}. It is not saved. If you discard it, you must enter it again.`}
      </p>
    </Modal>

    {/* D2 re-measure confirmation (H3/#417): a sizing edit on a group with an already-
        set leg fans to every leg (so one shore keeps one length) — confirm first, since
        the set strut's recorded length changes and it must be physically re-checked. */}
    <Modal
      open={remeasureConfirm}
      onClose={() => setRemeasureConfirm(false)}
      title="Re-measure this shore?"
      variant="destructive"
      footer={
        <>
          <Button variant="secondary" onPress={() => setRemeasureConfirm(false)}>
            <span data-modal-cancel>Cancel</span>
          </Button>
          <Button
            variant="primary"
            destructive
            onPress={() => {
              setRemeasureConfirm(false);
              void handleSaveEdit(true);
            }}
          >
            Update all legs
          </Button>
        </>
      }
    >
      <p>
        This shore has <strong>{setLegCount}</strong> of <strong>{editMembers.length}</strong> struts already set.
        Updating the measurement changes every leg so the shore stays one length — the set strut
        {setLegCount > 1 ? 's' : ''} will be flagged for re-check.
      </p>
    </Modal>
    </>
  );
}
