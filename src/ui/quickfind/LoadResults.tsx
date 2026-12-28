import { useState } from 'react';
import type { StrutCombination } from '@core/load';
import { SHORE_TYPE_FOR_STRUTS, strutsNeededFor } from '@core/shorepoint';
import { WarningGate } from '@ui/primitives';
// Deep imports, not the @ui/operations barrel (import cycle, see QuickFind.tsx).
import { comboModel } from '@ui/operations/RecommendationCard';
import { SHORE_TYPE_LABELS } from '@ui/operations/cardParts';

export const comboKey = (c: StrutCombination) => `${c.strut.inventoryId ?? c.strut.id}|${c.extensions.join('+')}`;
const lbs = (n: number) => n.toLocaleString('en-US');

export interface LoadGroups {
  carry: StrutCombination[];
  needMore: StrutCombination[];
  unrated: StrutCombination[];
}

/** Split results by the SAME test that the result card uses for its ×N tell, so a count
 *  can never disagree with the cards under it. `struts` = what the shore already has. */
export function groupByLoad(combos: StrutCombination[], load: number, struts = 1): LoadGroups {
  const groups: LoadGroups = { carry: [], needMore: [], unrated: [] };
  for (const c of combos) {
    if (c.unrated) groups.unrated.push(c);
    else if (strutsNeededFor(load, c.capacity) > struts) groups.needMore.push(c);
    else groups.carry.push(c);
  }
  return groups;
}

/** "3 carry this load" + "12 need more struts for this load" (#577 A1-7). */
export function LoadCount({ groups, load }: { groups: LoadGroups; load: number }) {
  const [carry, more, unrated] = [groups.carry.length, groups.needMore.length, groups.unrated.length];
  const lines: [number, string][] = [];
  if (carry)
    lines.push([carry, load > 0 ? (carry === 1 ? 'carries this load' : 'carry this load') : carry === 1 ? 'strut fits' : 'struts fit']);
  if (more) lines.push([more, `${more === 1 ? 'needs' : 'need'} more struts for this load`]);
  if (unrated) lines.push([unrated, carry || more ? 'unrated' : unrated === 1 ? 'reaches, unrated' : 'reach, all unrated']);
  const [first, ...rest] = lines;
  if (!first) return null;
  return (
    <span className="fs-qf-counts">
      <span className="fs-qf-count">
        <span className="fs-qf-count-num">{first[0]}</span> <span className="fs-qf-count-word">{first[1]}</span>
      </span>
      {rest.map(([n, words]) => (
        <span key={words} className="fs-qf-count-more">
          {' '}
          <b>{n}</b> {words}
        </span>
      ))}
    </span>
  );
}

function CompactRow({ combo, load }: { combo: StrutCombination; load: number }) {
  const needed = strutsNeededFor(load, combo.capacity);
  const type = SHORE_TYPE_FOR_STRUTS[needed];
  return (
    <li className="fs-qf-row">
      <span className={`fs-qf-row-tile${combo.unrated ? ' fs-qf-row-tile--word' : ''}`}>
        {combo.unrated ? 'Unrated' : `×${needed}`}
      </span>
      <div className="fs-qf-row-body">
        <p className="fs-qf-row-model">
          {comboModel(combo)}
          {combo.extensions.length > 0 && ` extension${combo.extensions.length > 1 ? 's' : ''}`}
        </p>
        {!combo.unrated && (
          <p>
            Rated {lbs(Math.floor(combo.capacity))} lb.{' '}
            {type
              ? `${SHORE_TYPE_LABELS[type]}: ${lbs(Math.ceil(load / needed))} lbs each`
              : `${needed} struts: plan more shore sets`}
          </p>
        )}
        {combo.boundaryWarning === 'fully-extended' && (
          <p>
            <b>Fully extended, zero margin</b>
          </p>
        )}
        <WarningGate use="disclaimer" />
      </div>
    </li>
  );
}

/** One explanation, then a short row per strut. Every row keeps its own count and rating. */
export function NeedMoreGroup({ combos, load }: { combos: StrutCombination[]; load: number }) {
  if (combos.length === 0) return null;
  const beyondShoreTypes = combos.some((c) => !SHORE_TYPE_FOR_STRUTS[strutsNeededFor(load, c.capacity)]);
  return (
    <div className="fs-qf-group">
      <div className="fs-qf-why">
        <p className="fs-qf-why-title">A single strut is not enough</p>
        <p>
          For {lbs(load)} lbs, use the number of struts in the red box. The shore type is on each row.
          {beyondShoreTypes && ' For 4 struts or more, plan more shore sets or consult rescue engineering.'}
        </p>
      </div>
      <ul className="fs-qf-rows">
        {combos.map((c) => (
          <CompactRow key={comboKey(c)} combo={c} load={load} />
        ))}
      </ul>
    </div>
  );
}

function UnratedRows({ combos, load }: { combos: StrutCombination[]; load: number }) {
  const [acknowledged, setAcknowledged] = useState(false);
  return (
    <div className="fs-qf-group">
      <WarningGate use="unrated" acknowledged={acknowledged} onAcknowledge={() => setAcknowledged((a) => !a)} />
      <p className="fs-qf-group-note">These can reach the opening, but the working load is not verified.</p>
      <ul className="fs-qf-rows">
        {combos.map((c) => (
          <CompactRow key={comboKey(c)} combo={c} load={load} />
        ))}
      </ul>
    </div>
  );
}

export function UnratedGroup({ combos, load }: { combos: StrutCombination[]; load: number }) {
  if (combos.length === 0) return null;
  // The key is the risk that was acknowledged: other struts, length or load ask again (#456).
  return (
    <UnratedRows
      key={[combos[0]!.openingLength, combos[0]!.effectiveLength, load, ...combos.map(comboKey)].join('|')}
      combos={combos}
      load={load}
    />
  );
}
