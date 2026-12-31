import type { ShorePoint } from '@core/schema';
import type { HazardSeverity } from '@core/hazard';
import { bomModelLabel } from '@core/shorepoint';
import { MeasurementValue } from '@ui/primitives';
import { cardLocation, cardLabelType, cardValueEighths, cardValueLabel, groupDisplayStatus } from './cardParts';
import { CapacityFlag, type CapacityFlagValue } from './CapacityFlag';
import { CutTooSmallFlag } from './CutTooSmallFlag';
import { HazardBadge, HazardMark } from './HazardBadge';

/**
 * ShorePointListRow — the List-view row, at the unified card anatomy (Alex
 * 2026-07-03, `unified_card_anatomy_three_views`): a top row of SP-# (left) and
 * the assigned-apparatus pill (right), the LOCATION bold as the focus,
 * `label · type` secondary, then a quiet mono `model · length` line, and — when the
 * deployed shore is beyond rating — the same over-capacity/unrated flag the Board
 * card carries (audit H2/#416). Medium density — read-only, tap opens the detail
 * drawer; actions live there (and the Board). Status color rides the `.is-<status>`
 * left edge (primitives.css), never raw hex. All three views show the same value
 * (cardValueEighths, audit #416 D3 / #485): the raw opening until the group reaches
 * cutting, then the cut length — labelled "opening"/"cut".
 */
export function ShorePointListRow({
  sp,
  count,
  members,
  flag,
  hazard,
  hazardQuiet = false,
  onOpen,
}: {
  sp: ShorePoint;
  /** >1 when this row stands for a grouped shore (rolodex of N legs). */
  count: number;
  /** Every leg this row stands for. A grouped row reads its STATUS EDGE from the
   *  least-advanced live leg (#454) and its too-small warning from ANY live leg
   *  (#483) — neither is answerable from the front leg alone. Omitted → the row
   *  stands for `sp` only (a single, or an un-wired caller: harmless, identical to
   *  the pre-#454 behavior). */
  members?: readonly ShorePoint[];
  /** Over-capacity / unrated flag, computed by the board (H1/#415); null = clean. */
  flag: CapacityFlagValue;
  /** Highest open-hazard severity in the point's Division (#501) — the board's ONE hazardFor selector. */
  hazard: HazardSeverity | undefined;
  /** The board's banner states this hazard already: show the quiet mark, not the badge (#581). */
  hazardQuiet?: boolean;
  onOpen: (sp: ShorePoint) => void;
}) {
  const model = bomModelLabel(sp);
  const legs = members && members.length > 0 ? members : [sp];
  // Conservative status (Alex's ruling 2026-07-28): a split group's edge color never
  // reads further along than its slowest leg. Identity below still comes from the
  // front leg, which carries the group's location/added identity.
  const status = groupDisplayStatus(legs);
  return (
    <button
      type="button"
      role="listitem"
      data-sp-id={sp.id}
      className={`fs-splist-row is-${status}`}
      onClick={() => onOpen(sp)}
    >
      <span className="fs-splist-top">
        <span className="fs-splist-seq">{sp.seq != null ? `#${sp.seq}` : ''}</span>
        {hazardQuiet && <HazardMark severity={hazard} />}
        {sp.assignedResource ? <span className="fs-splist-appar">{sp.assignedResource}</span> : null}
      </span>
      <span className="fs-splist-loc">
        {cardLocation(sp) || '—'}
        {count > 1 ? <span className="fs-splist-grp"> ×{count}</span> : null}
      </span>
      <span className="fs-splist-sub">{cardLabelType(sp)}</span>
      <span className="fs-splist-val">
        {model ? <span className="fs-splist-model">{model} · </span> : null}
        <MeasurementValue eighths={cardValueEighths(sp, status)} className="fs-splist-num" />
        {' '}
        <span className="fs-splist-sfx">{cardValueLabel(status)}</span>
      </span>
      {!hazardQuiet && <HazardBadge severity={hazard} compact />}
      <CapacityFlag flag={flag} />
      <CutTooSmallFlag members={legs} />
    </button>
  );
}
