import type { ShorePoint } from '@core/schema';
import { strutSysKey } from '@core/load';
import { deployedStrutOf } from '@core/shorepoint';

/** The shore point's created-order number — a ghost outline while no strut is
 *  assigned, then FILLED with the deployed strut's SYSTEM color (gold / grey /
 *  lockstroke), so a Grey-system point stays distinct from a pending one. The number
 *  is text, so identity is never color-only (Principle 9). Stable across deletion and
 *  shared within a group (schema seq). One tag for the board card and the Cutting
 *  Station, so a cut carries the same "#6" its card does. No seq → nothing. */
export function PointNumberTag({ sp }: { sp: ShorePoint }) {
  if (sp.seq == null) return null;
  const model = deployedStrutOf(sp)?.model;
  const sys = model ? strutSysKey(model) : null;
  return (
    <span className={`fs-spc-tab${sys ? ` is-${sys}` : ' is-empty'}`} aria-label={`Shore point number ${sp.seq}`}>
      #{sp.seq}
    </span>
  );
}
