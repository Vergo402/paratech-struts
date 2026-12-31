import { useRef, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { ChecklistTab, EmptyState, Sheet, SideDrawer, useMediaQuery } from '@ui/primitives';
import { OrgGlyphIcon } from './icons';
import { useOperation, useIsIC } from '@ui/hooks';
import { CommandRail } from './CommandRail';
import { CommandWorkspace, type WorkspaceView } from './CommandWorkspace';
import { EndOperationButton } from './EndOperationButton';
import { OrgChart, OrgWorkspaceActions } from './OrgChart';
import { NodeSheet, NODE_DOCK_QUERY } from './NodeSheet';
import { HazardLog } from './HazardLog';
import { ICCommandChecklist } from './ICCommandChecklist';
import './command.css';

/**
 * Command tab home (#201) — the Command Deck. Desktop (≥1024px) is one page: a
 * pinned situation rail (the six datums) beside a swappable workspace (Org Chart /
 * Hazard Log), so structure stays in view while the IC works (ADR: one-page Command
 * Deck, Alex 2026-06-20). Below 1024px it collapses to the rail as a stacked column
 * with the org chart / hazard log reached as a Sheet (the spec's phone-floor "opens
 * one tap from SitStat"). Phone stays the floor; the Deck is progressive enhancement.
 *
 * The IC Command Checklist (#203) rides a side-drawer (ADR-019) summoned by the edge
 * tab — phone = modal over a scrim, tablet/desktop = a docked companion BESIDE the
 * board (the .fs-cmd-shell flex row hosts the dock column). IC-gated like the org
 * chart restructure (pre-auth, ADR-021); real auth verifies later.
 */
export function SitStat() {
  const operation = useOperation();
  // Command edit gate (ADR-024 follow-up) — IC by account (any device), own device, or a
  // legacy device-ref resolved to me. A hook, so it stays above the no-op early return.
  const isIC = useIsIC();
  const navigate = useNavigate();
  const isDeck = useMediaQuery('(min-width: 1024px)');
  const nodeDocks = useMediaQuery(NODE_DOCK_QUERY);
  const [view, setView] = useState<WorkspaceView>('org');
  const [sheet, setSheet] = useState<WorkspaceView | null>(null);
  const [checklistOpen, setChecklistOpen] = useState(false);
  const tabRef = useRef<HTMLButtonElement>(null);
  const [openNodeId, setOpenNodeId] = useState<string | null>(null);

  if (!operation) {
    return (
      <div className="fs-cmd">
        <EmptyState
          variant="first-run"
          icon={<OrgGlyphIcon />}
          headline="No active operation"
          reason="Start an operation from the Operations tab to see the command picture."
          action={{ label: 'Go to Operations', onPress: () => void navigate({ to: '/operations' }) }}
        />
      </div>
    );
  }


  // A docked node panel sits beside the board, under the tab — so the tab yields.
  const tabHidden = checklistOpen || (nodeDocks && openNodeId != null);

  // The edge tab + drawer, hosted in the flex shell so the desktop dock sits beside.
  // The tab hides, never unmounts: the drawer returns focus to it on close (#549).
  const checklist = isIC && (
    <>
      <ChecklistTab buttonRef={tabRef} onOpen={() => setChecklistOpen(true)} label="IC Command Checklist" hidden={tabHidden} />
      <SideDrawer
        open={checklistOpen}
        onClose={() => setChecklistOpen(false)}
        title="IC Command Checklist"
        returnFocusTo={tabRef}
      >
        <ICCommandChecklist instanceId={operation.id} />
      </SideDrawer>
    </>
  );

  // The node panel is hosted at the shell level (NOT inside the chart) so its desktop
  // posture — the SideDrawer's docked companion column — sits BESIDE the board (the
  // .fs-cmd-shell flex row hosts the dock), exactly like the checklist. Below the dock
  // breakpoint (NODE_DOCK_QUERY) it is a bottom Sheet (NodeSheet picks the surface). #374.
  const nodePanel = openNodeId != null && (
    // key by id → a fresh instance per node so its mode / rename / assign draft never
    // leaks when the IC taps a different position without closing the panel first.
    <NodeSheet key={openNodeId} positionId={openNodeId} isIC={isIC} onClose={() => setOpenNodeId(null)} />
  );

  if (isDeck) {
    return (
      <div className={`fs-cmd-shell${isIC && !tabHidden ? ' fs-cmd-shell--tab' : ''}`}>
        <div className="fs-cmd-deck">
          <div className="fs-cmd-deck-rail">
            <CommandRail onOpenHazards={() => setView('hazard')} onOpenNode={setOpenNodeId} />
            <EndOperationButton />
          </div>
          <div className="fs-cmd-deck-ws">
            <CommandWorkspace view={view} onView={setView} onOpenNode={setOpenNodeId} openNodeId={openNodeId} />
          </div>
        </div>
        {checklist}
        {nodePanel}
      </div>
    );
  }

  // Phone / small tablet (<1024px): the rail as a stacked column; Org Chart /
  // Hazard Log open as a Sheet (the phone-floor contract) via the rail's entry rows.
  return (
    <div className={`fs-cmd-shell${isIC ? ' fs-cmd-shell--tab' : ''}`}>
      <div className="fs-cmd">
        <CommandRail onOpenHazards={() => setSheet('hazard')} onOpenOrg={() => setSheet('org')} onOpenNode={setOpenNodeId} />
        <EndOperationButton />

        <Sheet open={sheet !== null} onClose={() => setSheet(null)} title={sheet === 'hazard' ? 'Hazard Log' : 'Org Chart'}>
          {sheet === 'hazard' ? (
            <HazardLog />
          ) : (
            <>
              <div className="fs-org-sheethead">
                <OrgWorkspaceActions />
              </div>
              <OrgChart onOpenNode={setOpenNodeId} openNodeId={openNodeId} />
            </>
          )}
        </Sheet>
      </div>
      {checklist}
      {nodePanel}
    </div>
  );
}
