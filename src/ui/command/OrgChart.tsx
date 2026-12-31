import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { OrgPositions } from '@core/schema';
import { rootPosition } from '@core/org';
import { Button, Modal } from '@ui/primitives';
import { useCommandSelf, useIsIC, useMyRole, useOrg, useOrgShorePointCounts } from '@ui/hooks';
import { MyRoleSheet } from './MyRoleSheet';
import { RosterStrip } from './RosterStrip';
import { OrgDragLayer } from './OrgDragLayer';
import { OrgConnectors } from './OrgConnectors';
import { orgFocusX } from './orgFocus';
import { useOrgDragDrop } from './useOrgDragDrop';
import { OrgFullScreen } from './OrgFullScreen';
import { SubTree } from './OrgTree';

/**
 * The org workspace's action cluster — the My-role chip + the full-screen button,
 * hosting their surfaces (MyRoleSheet, the pinch-zoom OrgFullScreen). Lives in the
 * WORKSPACE header row on the Deck (one header row, #434 — OrgChart's own head row
 * with its ghost left span is gone) and above the chart inside the phone org Sheet.
 * Desktop gains full-screen with this move (the accepted mockup's call).
 */
export function OrgWorkspaceActions() {
  const positions = useOrg();
  const { selfKey } = useCommandSelf();
  const myRoleId = useMyRole(selfKey ?? undefined);
  const myRole = myRoleId ? positions[myRoleId] : undefined;
  const [myRoleOpen, setMyRoleOpen] = useState(false);
  const [fullOpen, setFullOpen] = useState(false);
  return (
    <div className="fs-org-head-actions">
      <button type="button" className="fs-org-myrole" onClick={() => setMyRoleOpen(true)}>
        {myRole ? (
          <>
            <span className="fs-org-myrole-k">My role</span> <span className="fs-org-myrole-v">{myRole.title}</span>
          </>
        ) : (
          <span className="fs-org-myrole-v">Set my role</span>
        )}
      </button>
      <button type="button" className="fs-org-fullscreen" aria-label="Full screen" onClick={() => setFullOpen(true)}>
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path d="M4 8V4H8M16 8V4H12M4 12V16H8M16 12V16H12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <OrgFullScreen positions={positions} open={fullOpen} onClose={() => setFullOpen(false)} />
      <MyRoleSheet open={myRoleOpen} onClose={() => setMyRoleOpen(false)} />
    </div>
  );
}

/**
 * Org chart (#295/#323) — the Command Deck workspace. Renders the WHOLE structure at
 * once (pan/scroll if wide); the IC reads the entire command picture without
 * descending levels. For the IC it is fully interactive: drag a card to re-assign who
 * it reports to (re-parent / reorder), drag a roster rig onto a card to assign it.
 * Drag is an additive enhancement — the node sheet's Move… buttons stay the keyboard /
 * screen-reader path. Tap any node → the node sheet. The My-role / full-screen
 * actions live in OrgWorkspaceActions (the workspace header row / the phone Sheet).
 */
export function OrgChart({
  onOpenNode,
  openNodeId,
}: {
  /** Tap a node → the node panel (owned by SitStat so the desktop dock sits beside the board). */
  onOpenNode: (id: string) => void;
  /** The position whose panel is open, from the chart or from the rail. */
  openNodeId: string | null;
}) {
  const positions: OrgPositions = useOrg();
  const root = rootPosition(positions);
  // Live assignment numerals (#434) — per-position shore-point tallies + the queue.
  const spCounts = useOrgShorePointCounts();
  // Command edit gate (ADR-024 follow-up): the IC by ACCOUNT (any device they sign into),
  // by their own device, or a legacy device-ref the binding resolves to them.
  const isIC = useIsIC();

  const containerRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const dnd = useOrgDragDrop({ positions, isIC, containerRef, onOpenNode });

  const rootId = root?.id;
  // Centering: the chart opens on the IC (#373), and moves to a position when its panel
  // opens, so a docked panel never pushes that card out of view (#583). It runs again only
  // when the pane WIDTH changes (dock, rotation), never on a structural edit. The last
  // target is kept, so closing the panel does not jump the chart back to the IC.
  const focusId = useRef<string | null>(null);
  useLayoutEffect(() => {
    const scroll = scrollRef.current;
    const canvas = canvasRef.current;
    if (!scroll || !canvas || !rootId) return;
    if (openNodeId) focusId.current = openNodeId;
    let width = -1;
    const center = () => {
      if (scroll.clientWidth === width) return;
      width = scroll.clientWidth;
      scroll.scrollLeft = orgFocusX(canvas, focusId.current, width) - width / 2;
    };
    const raf = requestAnimationFrame(center);
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(center);
    ro?.observe(scroll);
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
    };
  }, [rootId, openNodeId]);

  // Scroll cue (#583): fade the side where more chart waits. Set on the element, so a
  // scroll does not re-render the tree.
  useEffect(() => {
    const scroll = scrollRef.current;
    const canvas = canvasRef.current;
    if (!scroll || !canvas) return;
    const mark = () => {
      scroll.toggleAttribute('data-more-left', scroll.scrollLeft > 2);
      scroll.toggleAttribute('data-more-right', scroll.scrollLeft + scroll.clientWidth < scroll.scrollWidth - 2);
    };
    mark();
    scroll.addEventListener('scroll', mark, { passive: true });
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(mark);
    ro?.observe(scroll);
    ro?.observe(canvas);
    return () => {
      scroll.removeEventListener('scroll', mark);
      ro?.disconnect();
    };
  }, [rootId]);

  if (!root) return null;

  return (
    <div className="fs-org" ref={containerRef}>
      {isIC && <RosterStrip dnd={dnd} />}

      <div className={`fs-org-scroll${dnd.drag ? ' is-dragging' : ''}`} ref={scrollRef}>
        <div className="fs-org-canvas" ref={canvasRef}>
          <OrgConnectors canvasRef={canvasRef} deps={positions} />
          <div className="fs-org-tree">
            <ul>
              <SubTree
                positions={positions}
                id={root.id}
                rootId={root.id}
                depth={0}
                onOpen={onOpenNode}
                dnd={dnd}
                editable={isIC}
                counts={spCounts.byPosition}
                cuttingQueue={spCounts.cuttingQueue}
              />
            </ul>
          </div>
        </div>
      </div>

      <OrgDragLayer drag={dnd.drag} gapHot={dnd.gapHot} />

      {/* #427 — the drag-merge confirm. A lead-drop of a position card removes the
          source position (and its whole subtree); pre-#427 the drag path committed
          that cascade silently while the NodeSheet's Remove kept its Modal (ADR-016).
          Same doctrine here: destructive → confirm. */}
      <Modal
        open={dnd.confirm !== null}
        onClose={() => dnd.resolveConfirm(false)}
        title={`Remove ${dnd.confirm?.sourceTitle ?? ''}?`}
        variant="destructive"
        footer={
          <>
            <Button variant="secondary" onPress={() => dnd.resolveConfirm(false)}>
              <span data-modal-cancel>Cancel</span>
            </Button>
            <Button variant="primary" destructive onPress={() => dnd.resolveConfirm(true)}>
              Move and remove
            </Button>
          </>
        }
      >
        <p>
          Moving <strong>{dnd.confirm?.resourceLabel}</strong> to <strong>{dnd.confirm?.targetTitle}</strong>{' '}
          removes this position{dnd.confirm?.hasSubtree ? ' and everything under it' : ''}. Assignments here
          are cleared.
        </p>
      </Modal>
    </div>
  );
}
