import type { ReactNode } from 'react';
import type { OrgPosition, OrgPositions } from '@core/schema';
import { leaderOf, rootPosition, pathToRoot } from '@core/org';
import { Sheet, Button } from '@ui/primitives';
import { useOrg, useMyRole, useCommandSelf } from '@ui/hooks';
import { useOrgCommit } from './useOrgCommit';

/** Positions in tree order (root first), each with its parent and who holds it. Shared by
 *  My role and the rig assign sheet (#583). */
export function PositionList({
  positions,
  selectedId,
  selectedNote,
  selectedHolder,
  include = () => true,
  onPick,
}: {
  positions: OrgPositions;
  selectedId: string | null | undefined;
  /** A line under the selected title. */
  selectedNote?: ReactNode;
  /** Replaces the holder name on the selected row. */
  selectedHolder?: string;
  include?: (p: OrgPosition) => boolean;
  onPick: (id: string) => void;
}) {
  const ordered = Object.values(positions)
    .filter(include)
    .sort((a, b) => pathToRoot(positions, a.id).length - pathToRoot(positions, b.id).length);
  return (
    <ul className="fs-assign-list">
      {ordered.map((p) => {
        const on = p.id === selectedId;
        const holder = (on && selectedHolder) || leaderOf(p)?.label;
        const parent = p.parentId != null ? positions[p.parentId] : undefined;
        return (
          <li key={p.id}>
            <button type="button" className={`fs-assign-row${on ? ' is-on' : ''}`} onClick={() => onPick(p.id)}>
              <span className="fs-assign-name">
                {p.title}
                {parent && <span className="fs-assign-sub">under {parent.title}</span>}
                {on && selectedNote && <span className="fs-assign-sub fs-assign-sub--on">{selectedNote}</span>}
              </span>
              {/* A rig's own card has the rig's name as its title: do not say it twice. */}
              {holder !== p.title && (
                <span className={`fs-assign-holder${holder ? '' : ' is-unassigned'}`}>{holder ?? 'Unassigned'}</span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** My Role — self-declare the ICS position you're filling (separate from the IC's
 *  authoritative assignment; the two may diverge by design). A member's role follows
 *  their account across devices; a guest's is per-device. Anyone may set it. */
export function MyRoleSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const positions = useOrg();
  const emit = useOrgCommit();
  const { selfKey } = useCommandSelf();
  const myRoleId = useMyRole(selfKey ?? undefined);

  const set = (positionId: string | null) => {
    emit({ type: 'MyRoleSet', positionId });
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title="My role">
      <p className="fs-myrole-note">Declare the ICS position you are filling.</p>
      {rootPosition(positions) && (
        <PositionList positions={positions} selectedId={myRoleId} selectedNote="My role" onPick={set} />
      )}
      {myRoleId && (
        <Button variant="tertiary" size="standard" onPress={() => set(null)}>
          Clear my role
        </Button>
      )}
    </Sheet>
  );
}
