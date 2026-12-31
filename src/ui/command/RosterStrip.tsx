import { useState } from 'react';
import type { OrgPosition, OrgPositions, OrgResourceRef } from '@core/schema';
import { positionForResource, positionsForResource } from '@core/org';
import { Sheet } from '@ui/primitives';
import { useApparatus, useOrg } from '@ui/hooks';
import { PositionList } from './MyRoleSheet';
import { planDrop } from './planDrop';
import { useOrgCommit } from './useOrgCommit';
import type { OrgDragApi } from './useOrgDragDrop';

/**
 * The roster strip (#323) — apparatus chips. Tap one to pick its position from a list
 * (#583), or drag it straight onto a position card (drop on the top half = supervisor,
 * bottom half = add a subordinate). Same source as the assign sheet
 * (`useApparatus().roster`); apparatus only (named individuals stay free-text in the
 * assign sheet). A chip shows its current command home so the IC sees where a rig
 * already sits before moving it.
 */
export function RosterStrip({ dnd }: { dnd: OrgDragApi }) {
  const { roster } = useApparatus();
  const positions = useOrg();
  const [picked, setPicked] = useState<OrgResourceRef | null>(null);
  if (roster.length === 0) return null;
  return (
    <div className="fs-org-roster">
      <span className="fs-org-roster-label">Rigs</span>
      {roster.map((app) => {
        const resource: OrgResourceRef = { ref: 'apparatus', value: app.id, label: app.name };
        const home = homeTitle(positions, positionForResource(positions, resource), app.name);
        return (
          <button
            key={app.id}
            type="button"
            className="fs-org-roster-chip"
            onPointerDown={(e) => dnd.startChip(e, resource)}
            onClick={() => {
              if (!dnd.consumeClick()) setPicked(resource);
            }}
          >
            {app.name}
            {home && <span className="fs-org-roster-at">· {home}</span>}
          </button>
        );
      })}
      {picked && <AssignRigSheet rig={picked} positions={positions} onClose={() => setPicked(null)} />}
    </div>
  );
}

// A rig on its own card ("Engine 1") reads by the position above it, not by its own name.
function homeTitle(positions: OrgPositions, home: OrgPosition | null, rigName: string): string | undefined {
  if (home?.title === rigName && home.parentId != null) return positions[home.parentId]?.title;
  return home?.title;
}

function AssignRigSheet({ rig, positions, onClose }: { rig: OrgResourceRef; positions: OrgPositions; onClose: () => void }) {
  const emit = useOrgCommit();
  const homes = positionsForResource(positions, rig);
  // Command moves only through Transfer Command, which leaves a record (#401): never
  // offer the IC position, and never move a rig that holds it.
  const holdsCommand = homes.some((h) => h.parentId === null);
  const assign = async (id: string) => {
    onClose();
    if (homes.some((h) => h.id === id)) return;
    const plan = planDrop({ type: 'lead', id }, { kind: 'chip', resource: rig }, positions);
    for (const ev of plan?.events ?? []) await emit(ev);
  };
  return (
    <Sheet open onClose={onClose} title={`Assign ${rig.label} to…`}>
      {holdsCommand ? (
        <p className="fs-myrole-note">{rig.label} holds command. Use Transfer Command first.</p>
      ) : (
        <>
          {homes.length > 0 && (
            <p className="fs-myrole-note">{rig.label} leaves its current position when you pick a new one.</p>
          )}
          <PositionList
            positions={positions}
            selectedId={homes[0]?.id}
            selectedHolder={`${rig.label} is here`}
            include={(p) => p.parentId !== null && p.kind !== 'single-resource'}
            onPick={(id) => void assign(id)}
          />
        </>
      )}
    </Sheet>
  );
}
