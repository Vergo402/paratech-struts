import type { ShorePoint, ShorePointStatus } from '@core/schema';
import type { HazardSeverity } from '@core/hazard';
import { bomModelLabel } from '@core/shorepoint';
import { MeasurementValue } from '@ui/primitives';
import { cardLocation, cardLabelType, cardValueEighths, cardValueLabel, groupDisplayStatus, STATUS_SHORT_LABEL } from './cardParts';
import { CapacityFlag, type CapacityFlagValue } from './CapacityFlag';
import { CutTooSmallFlag } from './CutTooSmallFlag';
import { HazardBadge, HazardMark } from './HazardBadge';

/**
 * DivisionView (tri-view) — the incident read by BUILDING LEVEL: floors stacked
 * top → ground → basement, each shore point sitting on the floor it's actually
 * on, with a dashed Grade · Ground line between the ground floor (Div 1) and the
 * first sub-grade level (Sub 1). Sub-grade bands carry a striped background.
 * The novel spatial paradigm from the "3 Views × 2 Devices" prototype — a
 * situational overview. Each point is a tile carrying the SAME card anatomy as
 * the Board card and List row (Alex 2026-07-03 unified anatomy), at the TIGHTEST
 * density: SP-# + apparatus pill on top, the LOCATION as the focus, `label · type`
 * secondary, a quiet `model · length` line. Tap opens the detail drawer. Color
 * comes from the .is-<status> tokens (primitives.css), never raw hex.
 */

/** A representative point for a tile — a single, or a group's front leg + count. */
interface BandTile {
  sp: ShorePoint;
  /** >1 when this tile stands for a grouped shore (rolodex of N legs). */
  count: number;
  /** Every live leg this tile stands for (just `sp` for a single) — the tile reads its
   *  status and its too-small warning from the SET, not from the front leg alone. */
  members: ShorePoint[];
  /** The status the tile DISPLAYS: for a group, its least-advanced live leg (#454). */
  status: ShorePointStatus;
}

export type LaneItem =
  | { kind: 'single'; sp: ShorePoint }
  | { kind: 'group'; groupId: string; members: ShorePoint[] };

export interface DivisionBand {
  division: string;
  /** Signed floor number (Div 1 = ground, −1 = basement), or null for legacy text. */
  n: number | null;
  items: LaneItem[];
}

export interface DivisionViewProps {
  bands: DivisionBand[];
  onOpenDetail: (sp: ShorePoint) => void;
  /** The over-capacity/unrated flag for a point, computed by the board against the
   *  struts actually standing (H1/#415) so the tile flags like the Board card (H2/#416). */
  flagOf: (sp: ShorePoint) => CapacityFlagValue;
  /** Highest open-hazard severity in the point's Division (#501) — the board's ONE selector. */
  hazardFor: (sp: ShorePoint) => HazardSeverity | undefined;
  /** The board's banner states this hazard already: show the quiet mark, not the badge (#581). */
  hazardQuiet?: boolean;
}


function tilesOf(items: LaneItem[]): BandTile[] {
  return items.map((it) =>
    it.kind === 'group'
      ? {
          sp: it.members[0]!,
          count: it.members.length,
          members: it.members,
          status: groupDisplayStatus(it.members),
        }
      : { sp: it.sp, count: 1, members: [it.sp], status: it.sp.status },
  );
}

function DivisionTile({
  sp,
  count,
  members,
  status,
  flag,
  hazard,
  hazardQuiet,
  onOpen,
}: BandTile & { flag: CapacityFlagValue; hazard: HazardSeverity | undefined; hazardQuiet: boolean; onOpen: (sp: ShorePoint) => void }) {
  const model = bomModelLabel(sp);
  return (
    <button
      type="button"
      className={`fs-divtile is-${status}`}
      data-sp-id={sp.id}
      onClick={() => onOpen(sp)}
    >
      <span className="fs-divtile-top">
        <span className="fs-divtile-seq">{sp.seq != null ? `#${sp.seq}` : ''}</span>
        {hazardQuiet && <HazardMark severity={hazard} />}
        {sp.assignedResource ? <span className="fs-divtile-appar">{sp.assignedResource}</span> : null}
      </span>
      <span className="fs-divtile-loc">
        {cardLocation(sp) || '—'}
        {count > 1 ? <span className="fs-divtile-grp"> ×{count}</span> : null}
      </span>
      <span className="fs-divtile-sub">{cardLabelType(sp)}</span>
      <span className="fs-divtile-val">
        <span className="fs-divtile-ml">
          {model ? <span className="fs-divtile-model">{model} · </span> : null}
          <MeasurementValue eighths={cardValueEighths(sp, status)} className="fs-divtile-num" />
          {' '}
          <span className="fs-divtile-sfx">{cardValueLabel(status)}</span>
        </span>
        {/* Status stays a TEXT abbrev here (not color-only): tiles group by floor,
            so the left-edge hue is the only other status cue (Principle 9). */}
        <span className="fs-divtile-st">{STATUS_SHORT_LABEL[status]}</span>
      </span>
      {!hazardQuiet && <HazardBadge severity={hazard} compact />}
      <CapacityFlag flag={flag} />
      <CutTooSmallFlag members={members} />
    </button>
  );
}

/** The gutter label for a band: floor number + short descriptor. */
function bandGutter(band: DivisionBand): { big: string; small: string } {
  if (band.n === null) return { big: '—', small: band.division || 'Unplaced' };
  if (band.n > 0) return { big: String(band.n), small: band.n === 1 ? 'GROUND' : `DIV ${band.n}` };
  return { big: `S${-band.n}`, small: `SUB ${-band.n}` };
}

export function DivisionView({ bands, onOpenDetail, flagOf, hazardFor, hazardQuiet = false }: DivisionViewProps) {
  return (
    <div className="fs-div" role="list" aria-label="Shore points by division">
      {bands.map((band, i) => {
        const gutter = bandGutter(band);
        const isSub = band.n !== null && band.n <= -1;
        // Grade · Ground line: between the ground floor (last n ≥ 1) and the first
        // sub-grade band (first n ≤ −1). Drawn just BEFORE this band when it's the
        // first sub-grade one and a prior band was above grade.
        const prev = bands[i - 1];
        const grade = isSub && prev != null && prev.n !== null && prev.n >= 1;
        return (
          <div key={band.division || `unplaced-${i}`}>
            {grade && (
              <div className="fs-div-grade" aria-hidden="true">
                <span>Grade · Ground</span>
                <span className="fs-div-grade-ln" />
              </div>
            )}
            <div className={`fs-div-lvl${isSub ? ' is-sub' : ''}${band.n === null ? ' is-unplaced' : ''}`} role="listitem">
              <div className="fs-div-gutter">
                <b>{gutter.big}</b>
                <span>{gutter.small}</span>
              </div>
              <div className="fs-div-bay">
                {tilesOf(band.items).map((t) => (
                  <DivisionTile key={t.sp.id} {...t} flag={flagOf(t.sp)} hazard={hazardFor(t.sp)} hazardQuiet={hazardQuiet} onOpen={onOpenDetail} />
                ))}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
