import { useElapsed } from '@ui/command';
import { StatStrip, type Stat } from '@ui/primitives';

/**
 * The Operations header instrument line + IC pill (tri-view prototype look,
 * Alex 2026-07-02). All values are reused from existing state — no new store.
 * The pill names the incident commander ("IC · BC Reyes"). The elapsed clock lives in this small leaf so its 1 Hz tick
 * re-renders only the meta line, not the whole board (useElapsed's discipline).
 */

export interface OpsMetaLineProps {
  /** Op start (epoch ms) for the elapsed clock — operation.periods[0]?.startedAt. */
  since: number | undefined;
  opNum: number;
  opTotal: number;
  points: number;
  crews: number;
  isDesktop: boolean;
}

/** The stat strip under the op name (craft.md §2 — was a 7-datum mono line, #432):
 *  each figure a quiet dominant numeral with its own caption. The IC label is NOT a
 *  figure — it stays in the header pill. Segments with no data drop out. Renders
 *  through the shared StatStrip primitive (unified with Command 2026-07-08). */
export function OpsMetaLine({ since, opNum, opTotal, points, crews, isDesktop }: OpsMetaLineProps) {
  const elapsed = useElapsed(since);
  const stats: Stat[] = [];
  if (since != null) stats.push({ value: elapsed, label: 'elapsed' });
  if (opTotal > 0) stats.push({ value: opTotal > 1 ? `${opNum}/${opTotal}` : String(opNum), label: 'period' });
  stats.push({ value: String(points), label: points === 1 ? 'point' : 'points' });
  if (isDesktop && crews > 0) stats.push({ value: String(crews), label: crews === 1 ? 'crew' : 'crews' });
  return <StatStrip stats={stats} className="fs-ops-metastrip" />;
}

/** The header chip: the incident commander, tablet and laptop only. The phone shows your
 *  own role in the Layout & Filters sheet instead (#580). Quiet ink on the chrome
 *  surface (#432): a permanent readout never spends the gold budget (craft.md §5). */
export function HeaderPill({ icLabel }: { icLabel: string | null }) {
  if (!icLabel) return null;
  return (
    <span className="fs-ops-pill">
      <span className="fs-ops-pill-dot" aria-hidden="true" />
      <span className="fs-ops-pill-k">IC</span>
      <b className="fs-ops-pill-v">{icLabel}</b>
    </span>
  );
}
