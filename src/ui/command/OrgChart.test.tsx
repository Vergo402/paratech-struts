// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OrgPositions, OrgResourceRef } from '@core/schema';
import { buildDefaultTree, defaultPositionId } from '@core/org';
import { OrgChart, OrgWorkspaceActions } from './OrgChart';

// Org chart touch, rigs and My role (#583). jsdom has no matchMedia → the phone branch:
// cards lift on press-and-hold and there is no grip.

const id = (k: Parameters<typeof defaultPositionId>[1]) => defaultPositionId('op1', k);
const rescue2: OrgResourceRef = { ref: 'apparatus', value: 'app-r2', label: 'Rescue 2' };
const person = (label: string): OrgResourceRef => ({ ref: 'individual', value: label, label });

function tree(over: Partial<Record<Parameters<typeof id>[0], OrgResourceRef>> = {}): OrgPositions {
  const t = buildDefaultTree('op1');
  const seats = { ic: person('Capt. Alvarez'), safety: person('FF Lopez'), rescue: rescue2, ...over };
  for (const [k, r] of Object.entries(seats)) {
    const p = id(k as Parameters<typeof id>[0]);
    t[p] = { ...t[p]!, assignedResources: [r] };
  }
  return t;
}

let positions: OrgPositions;
let isIC: boolean;
let myRole: string | null;
const emit = vi.fn();
vi.mock('./useOrgCommit', () => ({ useOrgCommit: () => emit }));
vi.mock('@ui/hooks', () => ({
  useOrg: () => positions,
  useIsIC: () => isIC,
  useMyRole: () => myRole,
  useCommandSelf: () => ({ self: {}, selfKey: 'me' }),
  useApparatus: () => ({ roster: [{ id: 'app-r2', name: 'Rescue 2' }, { id: 'app-l3', name: 'Ladder 3' }] }),
  useOrgShorePointCounts: () => ({ byPosition: {}, cuttingQueue: 0 }),
}));

// jsdom has no PointerEvent, so fireEvent.pointer* would lose clientX and pointerId.
class TestPointerEvent extends MouseEvent {
  pointerId: number;
  pointerType: string;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 0;
    this.pointerType = init.pointerType ?? '';
  }
}
vi.stubGlobal('PointerEvent', TestPointerEvent);

beforeEach(() => {
  positions = tree();
  isIC = true;
  myRole = null;
  emit.mockReset();
});
afterEach(() => vi.useRealTimers());

const card = (title: string) => screen.getByText(title, { selector: '.fs-org-node-title' }).closest('button')!;
const touch = { pointerId: 1, pointerType: 'touch' };

function renderChart(onOpenNode = vi.fn()) {
  const { container } = render(<OrgChart onOpenNode={onOpenNode} openNodeId={null} />);
  const scroll = container.querySelector<HTMLElement>('.fs-org-scroll')!;
  scroll.style.overflowX = 'auto';
  Object.defineProperties(scroll, { scrollWidth: { value: 700 }, clientWidth: { value: 350 } });
  if (vi.isFakeTimers()) act(() => void vi.advanceTimersByTime(50)); // the opening center-on-IC frame
  return { container, scroll, onOpenNode };
}

describe('OrgChart: a swipe scrolls, a hold lifts (A2-11)', () => {
  it('a swipe on a card scrolls the chart and lifts nothing', () => {
    vi.useFakeTimers();
    const { container, scroll, onOpenNode } = renderChart();
    scroll.scrollLeft = 100;
    const c = card('Operations Section Chief');
    fireEvent.pointerDown(c, { ...touch, clientX: 200, clientY: 50 });
    fireEvent.pointerMove(window, { ...touch, clientX: 150, clientY: 50 });
    fireEvent.pointerMove(window, { ...touch, clientX: 120, clientY: 50 });
    expect(scroll.scrollLeft).toBe(180);
    act(() => void vi.advanceTimersByTime(1000)); // the hold must not arm mid-swipe
    expect(container.querySelector('.is-lifted')).toBeNull();
    fireEvent.pointerUp(window, { ...touch, clientX: 120, clientY: 50 });
    fireEvent.click(c); // the trailing click of the swipe
    expect(onOpenNode).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(1000));
    fireEvent.click(c); // the next real tap
    expect(onOpenNode).toHaveBeenCalledWith(id('ops'));
  });

  it('press-and-hold lifts the card, with a small finger drift allowed', () => {
    vi.useFakeTimers();
    const { container, scroll } = renderChart();
    scroll.scrollLeft = 100;
    fireEvent.pointerDown(card('Shoring Group Supervisor'), { ...touch, clientX: 200, clientY: 50 });
    fireEvent.pointerMove(window, { ...touch, clientX: 206, clientY: 54 });
    expect(container.querySelector('.is-lifted')).toBeNull();
    act(() => void vi.advanceTimersByTime(250));
    expect(container.querySelector('.is-lifted')).toHaveTextContent('Shoring Group Supervisor');
    expect(scroll.scrollLeft).toBe(100);
  });

  it('locks touch only on cards that lift: not on the IC, not for a viewer', () => {
    const { container } = renderChart();
    expect(container.querySelectorAll('.is-holdable')).toHaveLength(6);
    expect(card('Incident Commander')).not.toHaveClass('is-holdable');
    isIC = false;
    const viewer = render(<OrgChart onOpenNode={() => {}} openNodeId={null} />);
    expect(viewer.container.querySelectorAll('.is-holdable')).toHaveLength(0);
  });
});

describe('RosterStrip: tap a rig to assign it (A2-10)', () => {
  const pick = (rig: RegExp) => fireEvent.click(screen.getByRole('button', { name: rig }));

  it('moves the rig: assigns it, then clears its old position', async () => {
    renderChart();
    pick(/^Rescue 2/);
    const sheet = within(screen.getByRole('dialog', { name: 'Assign Rescue 2 to…' }));
    expect(sheet.queryByRole('button', { name: /^Incident Commander/ })).toBeNull(); // command moves by Transfer only
    expect(sheet.getByRole('button', { name: /^Rescue Group Supervisor/ })).toHaveTextContent('Rescue 2 is here');
    await act(async () => void fireEvent.click(sheet.getByRole('button', { name: /^Staging Area Manager/ })));
    expect(emit.mock.calls.map(([e]) => [e.type, e.positionId])).toEqual([
      ['ResourceAssigned', id('staging')],
      ['ResourceCleared', id('rescue')],
    ]);
  });

  it('a tap on its current position changes nothing', async () => {
    renderChart();
    pick(/^Rescue 2/);
    const row = within(screen.getByRole('dialog')).getByRole('button', { name: /^Rescue Group Supervisor/ });
    await act(async () => void fireEvent.click(row));
    expect(emit).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a rig that holds command cannot leave it from here', () => {
    positions = tree({ ic: rescue2, rescue: person('Lt. Chen') });
    renderChart();
    pick(/^Rescue 2/);
    const sheet = within(screen.getByRole('dialog'));
    expect(sheet.getByText(/holds command. Use Transfer Command first/)).toBeInTheDocument();
    expect(sheet.queryByRole('button', { name: /Staging/ })).toBeNull();
  });

  it('a rig on its own card shows the position above it', () => {
    positions = tree();
    positions['own'] = { id: 'own', title: 'Ladder 3', kind: 'single-resource', parentId: id('shoring'), builtIn: false, order: 0, assignedResources: [{ ref: 'apparatus', value: 'app-l3', label: 'Ladder 3' }] };
    renderChart();
    expect(screen.getByRole('button', { name: /Ladder 3\s*· Shoring Group Supervisor/ })).toBeInTheDocument();
  });
});

describe('My role chip and list (A2-15)', () => {
  it('shows the current role, and the list names who holds each position', () => {
    myRole = id('safety');
    render(<OrgWorkspaceActions />);
    fireEvent.click(screen.getByRole('button', { name: 'My role Safety Officer' }));
    const sheet = within(screen.getByRole('dialog', { name: 'My role' }));
    expect(sheet.getByRole('button', { name: /^Incident Commander/ })).toHaveTextContent('Capt. Alvarez');
    expect(sheet.getByRole('button', { name: /^Staging Area Manager/ })).toHaveTextContent('Unassigned');
    expect(sheet.getByRole('button', { name: /^Safety Officer/ })).toHaveTextContent('My role');
  });

  it('asks for a role when none is set', () => {
    render(<OrgWorkspaceActions />);
    expect(screen.getByRole('button', { name: 'Set my role' })).toBeInTheDocument();
  });
});
