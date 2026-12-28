import type { ReactNode } from 'react';
import { currentIC } from '@core/org';
import { severityWord } from '@core/hazard';
import { STATUS_ORDER } from '@core/shorepoint';
import { useOperation, useShorePoints, useOrg } from '@ui/hooks';
import { Badge } from '@ui/primitives';
import { STATUS_SHORT_LABEL } from '@ui/operations/cardParts';
import { useOpenHazards, useSafetyOfficerLabel } from './IncidentChips';
import { TYPE_LABEL } from './hazardLabels';
import { formatSpan, useElapsed } from './useElapsed';

// Worst-first hazards shown in full; the rest collapse to a count so the brief stays
// on one screen above "Hand over command".
const HAZARDS_SHOWN = 3;

// The ICS-201 briefing card (#203, the v4.0 IC Command Checklist deliverable). Six
// live SitStat datums assembled at render time from role history + the operation —
// no manual entry, never stored on an event (the command-transfer brief is derived
// the same way). Read-only; it rides the checklist drawer, Transfer Command and the
// incoming commander's accept card.
// Shore points read as one count PER STATUS (workflow 22 step 3) — a single "N set"
// counted only Secured, so a board with struts standing briefed as "0 set". Hazards
// name severity, type and place, not only how many (Alex 2026-12-26).
export function ICS201Brief() {
  const operation = useOperation();
  const shorePoints = useShorePoints();
  const positions = useOrg();
  const openHazards = useOpenHazards();
  const safetyName = useSafetyOfficerLabel() ?? 'Unassigned';
  const elapsed = useElapsed(operation?.createdAt, formatSpan);

  if (!operation) return null;

  const live = shorePoints.filter((sp) => sp.deletedAt == null);
  const more = openHazards.length - HAZARDS_SHOWN;

  const datum = (label: string, value: ReactNode, wide = false) => (
    <div className={`fs-201-datum${wide ? ' fs-201-datum--wide' : ''}`}>
      <span className="fs-201-label">{label}</span>
      <div className="fs-201-value">{value}</div>
    </div>
  );

  return (
    <section className="fs-201" aria-label="Command brief (ICS-201 condensed)">
      <div className="fs-201-head">
        <span className="fs-201-eyebrow">Command brief (ICS-201 condensed) · live</span>
      </div>
      <div className="fs-201-grid">
        {datum('Incident', operation.name)}
        {datum('Operation time', elapsed)}
        {datum('Incident Commander', currentIC(positions)?.label ?? 'Unassigned')}
        {datum('Safety Officer', safetyName)}
        {datum(
          `Open hazards · ${openHazards.length}`,
          openHazards.length === 0 ? (
            'None'
          ) : (
            <ul className="fs-201-hazards">
              {openHazards.slice(0, HAZARDS_SHOWN).map((h) => (
                <li key={h.id}>
                  <Badge variant="severity">{severityWord(h.severity)}</Badge>
                  <span>
                    {TYPE_LABEL[h.type]} · {h.location}
                  </span>
                </li>
              ))}
              {more > 0 && <li className="fs-201-more">+{more} more in the Hazard Log</li>}
            </ul>
          ),
          true,
        )}
        {datum(
          `Shore points · ${live.length}`,
          <ul className="fs-201-counts">
            {STATUS_ORDER.map((status) => {
              const count = live.filter((sp) => sp.status === status).length;
              return (
                <li key={status} className={`is-${status}`} data-zero={count === 0 || undefined}>
                  <span>{STATUS_SHORT_LABEL[status]}</span>
                  <span className="fs-201-count">{count}</span>
                </li>
              );
            })}
          </ul>,
          true,
        )}
      </div>
    </section>
  );
}
