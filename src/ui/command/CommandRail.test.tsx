// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { seedOrgState } from '@core/org';
import type { PendingTransfer } from '@core/org';
import type { ShorePoint } from '@core/schema';

// jsdom has no matchMedia → useIsDesktop() = false → the phone rail, deterministic
// (same documented degrade as PickerSurface.test.tsx).

const mockEmit = vi.fn();
let pending: PendingTransfer | null = null;
let pendingResourceCount = 0;
let isIC = true;
let shorePoints: ShorePoint[] = [];
const RIGS = [{ id: 'app-r2', name: 'Rescue 2' }, { id: 'app-l3', name: 'Ladder 3' }, { id: 'app-e1', name: 'Engine 1' }];
// N6 — mutable (not a fresh seedOrgState() per call) so a test can assign a
// Safety Officer and have BOTH CommandRail and IncidentChips' SafetyOfficerChip
// (rendered against the same mocked @ui/hooks) read that same position.
let orgPositions = seedOrgState('op1', 'dev-1').positions;

// #544 — acceptTransfer reads the committed org after the emit; tests drive what it sees.
let storePositions = seedOrgState('op1', 'dev-1').positions;
// (#544) post-commit org read goes through useReadOrg below
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => vi.fn() }));
vi.mock('./useOrgCommit', () => ({ useOrgCommit: () => mockEmit }));
// Null out children that drag in their own hook graphs — not under test here.
vi.mock('./SitStatRollup', () => ({ SitStatRollup: () => null }));
vi.mock('./TransferCommand', () => ({ TransferCommand: () => null }));
vi.mock('./OpPeriod', () => ({ OpPeriodIndicator: () => null, OpRolloverCard: () => null }));
vi.mock('@ui/hooks', () => ({
  useOperation: () => ({ id: 'op1', name: 'Test Op', location: '' }),
  useShorePoints: () => shorePoints,
  useApparatus: () => ({ roster: RIGS }),
  useOrg: () => orgPositions,
  useReadOrg: () => () => storePositions,
  useHazards: () => [],
  useCommandTransfer: () => pending,
  useDeviceUidValue: () => 'dev-1',
  useCommandSelf: () => ({ self: { accountId: null, deviceUid: 'dev-1' }, selfKey: 'dev-1' }),
  useIsIC: () => isIC,
  usePendingResourceCount: () => pendingResourceCount,
}));

import { CommandRail } from './CommandRail';
import { SafetyOfficerChip } from './IncidentChips';
import { defaultPositionId } from '@core/org';

const PERSON = { ref: 'individual', value: 'BC Smith', label: 'BC Smith' } as const;
const DEVICE = { ref: 'device', value: 'dev-2', label: 'Tablet 2' } as const;
const RIG = { ref: 'apparatus', value: 'app-b1', label: 'Battalion 1' } as const;

beforeEach(() => {
  mockEmit.mockReset().mockResolvedValue(undefined);
  pending = null;
  pendingResourceCount = 0;
  isIC = true;
  shorePoints = [];
  orgPositions = seedOrgState('op1', 'dev-1').positions;
  storePositions = orgPositions;
});

describe('CommandRail — hand-the-tablet accept (#401)', () => {
  it('an individual-ref pending on the INITIATING device renders Cancel AND the hand-over accept', () => {
    pending = { transferId: 't1', initiatedBy: 'dev-1', toResource: PERSON, at: 1 };
    render(<CommandRail />);
    expect(screen.getByRole('button', { name: 'Cancel transfer' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'BC Smith: Accept command' })).toBeInTheDocument();
    expect(screen.getByText('Accepting on this device?')).toBeInTheDocument();
    expect(screen.getByText(/hand this device to BC Smith/)).toBeInTheDocument();
  });

  it('pressing the hand-over accept emits CommandTransferAccepted', async () => {
    pending = { transferId: 't1', initiatedBy: 'dev-1', toResource: PERSON, at: 1 };
    const user = userEvent.setup();
    render(<CommandRail />);
    await user.click(screen.getByRole('button', { name: 'BC Smith: Accept command' }));
    expect(mockEmit).toHaveBeenCalledWith({ type: 'CommandTransferAccepted', transferId: 't1' });
  });

  it('an ACCOUNT-ref target shows the initiator no Accept (#544 — canAccept refuses it)', () => {
    pending = { transferId: 't1', initiatedBy: 'dev-1', toResource: { ref: 'account', value: 'acc-b', label: 'Dana' }, at: 1 };
    render(<CommandRail />);
    expect(screen.getByRole('button', { name: 'Cancel transfer' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Accept command/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Accepting on this device?')).not.toBeInTheDocument();
  });

  it('announces the transfer only when the fold actually moved command (#544)', async () => {
    pending = { transferId: 't1', initiatedBy: 'dev-1', toResource: PERSON, at: 1 };
    const user = userEvent.setup();
    render(<CommandRail />);
    // The fold no-oped: IC of record is still the founder → no false claim.
    await user.click(screen.getByRole('button', { name: 'BC Smith: Accept command' }));
    expect(screen.queryByText('Command transferred to BC Smith.')).not.toBeInTheDocument();
    // The fold moved command: the IC is now the target → announce.
    const icId = defaultPositionId('op1', 'ic');
    storePositions = { ...orgPositions, [icId]: { ...orgPositions[icId]!, assignedResources: [PERSON] } };
    await user.click(screen.getByRole('button', { name: 'BC Smith: Accept command' }));
    expect(screen.getByText('Command transferred to BC Smith.')).toBeInTheDocument();
  });

  it('a device-ref target stays strict: no accept on the initiating device', () => {
    pending = { transferId: 't1', initiatedBy: 'dev-1', toResource: DEVICE, at: 1 };
    render(<CommandRail />);
    expect(screen.getByRole('button', { name: 'Cancel transfer' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Accept command/ })).not.toBeInTheDocument();
  });

  it('the incoming-device card still accepts (regression on the shared handler)', async () => {
    pending = { transferId: 't1', initiatedBy: 'someone-else', toResource: { ...DEVICE, value: 'dev-1' }, at: 1 };
    const user = userEvent.setup();
    render(<CommandRail />);
    await user.click(screen.getByRole('button', { name: 'Accept command' }));
    expect(mockEmit).toHaveBeenCalledWith({ type: 'CommandTransferAccepted', transferId: 't1' });
  });
});

describe('CommandRail — transferId on resolvers (#499)', () => {
  it('Cancel transfer emits CommandTransferCancelled naming the pending transferId', async () => {
    pending = { transferId: 't9', initiatedBy: 'dev-1', toResource: DEVICE, at: 1 };
    const user = userEvent.setup();
    render(<CommandRail />);
    await user.click(screen.getByRole('button', { name: 'Cancel transfer' }));
    expect(mockEmit).toHaveBeenCalledWith({ type: 'CommandTransferCancelled', transferId: 't9' });
  });

  it('Decline emits CommandTransferDeclined naming the pending transferId', async () => {
    pending = { transferId: 't9', initiatedBy: 'someone-else', toResource: { ...DEVICE, value: 'dev-1' }, at: 1 };
    const user = userEvent.setup();
    render(<CommandRail />);
    await user.click(screen.getByRole('button', { name: 'Decline' }));
    expect(mockEmit).toHaveBeenCalledWith({ type: 'CommandTransferDeclined', transferId: 't9' });
  });
});

describe('CommandRail — 4-digit accept code (#425)', () => {
  const coded = (): PendingTransfer => ({ transferId: 't1', initiatedBy: 'someone-else', toResource: PERSON, at: 1, claimCode: '4729' });

  it('a coded pending shows every other device only the quiet tappable line — no loud banner', () => {
    pending = coded();
    render(<CommandRail />);
    expect(screen.queryByText('You are being given command')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Accept command' })).not.toBeInTheDocument();
    const line = screen.getByRole('button', { name: /Transfer pending → BC Smith/ });
    expect(line).toHaveTextContent('Tap if this is you');
  });

  it('tapping the line asks for the code; the RIGHT code reveals Accept/Decline', async () => {
    pending = coded();
    const user = userEvent.setup();
    render(<CommandRail />);
    await user.click(screen.getByRole('button', { name: /Transfer pending → BC Smith/ }));
    expect(screen.getByText('Enter the accept code')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Accept code'), '4729');
    await user.click(screen.getByRole('button', { name: 'Accept command' }));
    expect(mockEmit).toHaveBeenCalledWith({ type: 'CommandTransferAccepted', transferId: 't1' });
  });

  it('a WRONG code shows the mismatch error and never reveals Accept', async () => {
    pending = coded();
    const user = userEvent.setup();
    render(<CommandRail />);
    await user.click(screen.getByRole('button', { name: /Transfer pending → BC Smith/ }));
    await user.type(screen.getByLabelText('Accept code'), '1111');
    expect(screen.getByText(/doesn’t match/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Accept command' })).not.toBeInTheDocument();
  });

  it('the INITIATOR device shows the code to hand off with the briefing', () => {
    pending = { ...coded(), initiatedBy: 'dev-1' };
    render(<CommandRail />);
    expect(screen.getByText('4729')).toBeInTheDocument();
    expect(screen.getByText(/give to BC Smith/i)).toBeInTheDocument();
  });

  it('a LEGACY codeless individual pending keeps the loud banner (back-compat)', () => {
    pending = { transferId: 't1', initiatedBy: 'someone-else', toResource: PERSON, at: 1 };
    render(<CommandRail />);
    expect(screen.getByText('You are being given command')).toBeInTheDocument();
  });

  it('a device-targeted pending stays loud on the named device only, codeless', () => {
    pending = { transferId: 't1', initiatedBy: 'someone-else', toResource: { ...DEVICE, value: 'dev-1' }, at: 1 };
    render(<CommandRail />);
    expect(screen.getByText('You are being given command')).toBeInTheDocument();
    expect(screen.queryByLabelText('Accept code')).not.toBeInTheDocument();
  });

  // #489 — an APPARATUS target is coded exactly like a named individual (neither
  // carries a uid), so BOTH sides of the handshake must work for a rig: the outgoing
  // device has to display the code (else it can never be spoken and the transfer is
  // dead) and keep the #401 hand-the-tablet accept.
  it('an apparatus-targeted pending shows the code AND the hand-over accept on the initiating device', async () => {
    pending = { transferId: 't1', initiatedBy: 'dev-1', toResource: RIG, at: 1, claimCode: '3810' };
    const user = userEvent.setup();
    render(<CommandRail />);
    expect(screen.getByText('3810')).toBeInTheDocument();
    expect(screen.getByText(/give to Battalion 1/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Battalion 1: Accept command' }));
    expect(mockEmit).toHaveBeenCalledWith({ type: 'CommandTransferAccepted', transferId: 't1' });
  });

  it('an apparatus-targeted pending is coded, and the right code accepts', async () => {
    pending = { transferId: 't1', initiatedBy: 'someone-else', toResource: RIG, at: 1, claimCode: '3810' };
    const user = userEvent.setup();
    render(<CommandRail />);
    expect(screen.queryByText('You are being given command')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Transfer pending → Battalion 1/ }));
    await user.type(screen.getByLabelText('Accept code'), '3810');
    await user.click(screen.getByRole('button', { name: 'Accept command' }));
    expect(mockEmit).toHaveBeenCalledWith({ type: 'CommandTransferAccepted', transferId: 't1' });
  });

  it('"Not me — close" collapses the entry back to the quiet line', async () => {
    pending = coded();
    const user = userEvent.setup();
    render(<CommandRail />);
    await user.click(screen.getByRole('button', { name: /Transfer pending → BC Smith/ }));
    await user.click(screen.getByRole('button', { name: 'Not me — close' }));
    expect(screen.getByRole('button', { name: /Transfer pending → BC Smith/ })).toBeInTheDocument();
  });
});

describe('CommandRail — PAR/pending-sync indicator (#352)', () => {
  it('shows no pending-sync figure when nothing is pending sync', () => {
    pendingResourceCount = 0;
    render(<CommandRail />);
    expect(screen.queryByText('pending sync')).not.toBeInTheDocument();
  });

  it('shows the gold-accented count as a stat-strip figure when resources are pending sync', () => {
    pendingResourceCount = 2;
    render(<CommandRail />);
    expect(screen.getByText('pending sync')).toBeInTheDocument();
    const num = screen.getByText('2');
    expect(num.className).toContain('fs-statfig-v--accent'); // shared StatStrip primitive
  });
});

// Rank 4, Alex 2026-12-27: ADR-021 stands, no takeover. The rail says who can move command.
describe('CommandRail — who can transfer command', () => {
  const NOTE = /Only this person can transfer command/;
  const icIs = (ref: 'account' | 'device') => {
    const icId = defaultPositionId('op1', 'ic');
    orgPositions = { ...orgPositions, [icId]: { ...orgPositions[icId]!, assignedResources: [{ ref, value: 'x-1', label: 'Capt. Alvarez' }] } };
  };

  it('tells another member, and gives them no transfer control', () => {
    isIC = false;
    icIs('account');
    render(<CommandRail />);
    expect(screen.getByText(NOTE)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Transfer' })).not.toBeInTheDocument();
  });

  it('is absent for the IC, who has Transfer', () => {
    icIs('account');
    render(<CommandRail />);
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Transfer' })).toBeInTheDocument();
  });

  it('is absent while a transfer is pending, and for an IC held by a device', () => {
    isIC = false;
    icIs('account');
    pending = { transferId: 't1', initiatedBy: 'someone-else', toResource: PERSON, at: 1, claimCode: '4729' };
    const { unmount } = render(<CommandRail />);
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
    unmount();
    pending = null;
    icIs('device');
    render(<CommandRail />);
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
  });
});

describe('CommandRail — stat strip + status board (#434 Stage 2c)', () => {
  it('renders the three strip figures with plural labels', () => {
    render(<CommandRail />);
    expect(screen.getByText('shore points')).toBeInTheDocument();
    expect(screen.getByText('apparatus')).toBeInTheDocument();
    expect(screen.getByText('individual')).toBeInTheDocument(); // the IC counts (#582 A2-6)
  });

  it('renders the 7-status board as full-width rows with zero counts in quiet ink (data-zero)', () => {
    render(<CommandRail />);
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(7);
    for (const row of rows) {
      expect(row).toHaveAttribute('data-zero');
      expect(row.querySelector('.fs-cmd-stat-key')).not.toBeNull();
    }
    expect(screen.getByText('Cutting Station')).toBeInTheDocument();
  });

  it('renders the command staff as one card with IC, Ops Chief, and Safety rows', () => {
    const { container } = render(<CommandRail />);
    expect(container.querySelector('.fs-cmd-staff-row--ic')).toHaveTextContent('Incident Commander');
    expect(screen.getByText('Operations Section Chief')).toBeInTheDocument();
    expect(screen.getByText('Safety Officer')).toBeInTheDocument();
  });
});

describe('CommandRail — entry rows (#434 Stage 2c)', () => {
  it('renders the Hazards row when onOpenHazards is given and fires it on press', async () => {
    const onOpenHazards = vi.fn();
    const user = userEvent.setup();
    render(<CommandRail onOpenHazards={onOpenHazards} />);
    expect(screen.getByText('No open hazards')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Hazards/ }));
    expect(onOpenHazards).toHaveBeenCalled();
  });

  it('renders the Org Chart row with position counts and fires onOpenOrg on press', async () => {
    const onOpenOrg = vi.fn();
    const user = userEvent.setup();
    render(<CommandRail onOpenOrg={onOpenOrg} />);
    const row = screen.getByRole('button', { name: /Org Chart/ });
    expect(row.textContent).toMatch(/positions · \d+ assigned/);
    await user.click(row);
    expect(onOpenOrg).toHaveBeenCalled();
  });

  it('renders no entry rows when neither callback is given (desktop rail default)', () => {
    render(<CommandRail />);
    expect(screen.queryByRole('button', { name: /Org Chart/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Hazards/ })).not.toBeInTheDocument();
  });
});

// Scoped lookups — once a Safety resource is assigned, "Safety Officer" ALSO
// shows up as the resource-roster row's home badge, and the assigned name shows
// up in that roster row too. Filter down to the staff card specifically.
const safetyRowName = () => {
  const eyebrow = screen.getAllByText('Safety Officer').find((el) => el.closest('.fs-cmd-staff-row'));
  return eyebrow!.closest('.fs-cmd-staff-row')!.querySelector('.fs-cmd-staff-name')!;
};
const chipValue = () => screen.getByRole('button', { name: /^Safety Officer:/ }).querySelector('.fs-ichip-v')!;

// N6 — the staff-card Safety Officer row (CommandRail) and the SafetyOfficerChip
// (IncidentChips) both derive from useSafetyOfficerLabel now, instead of two
// hand-copied `defaultPositionId` + `leaderOf` lookups that could silently drift
// apart. Both are rendered here against the SAME mocked @ui/hooks state so a
// regression that reintroduces a second, diverging lookup would show up as these
// two surfaces disagreeing.
describe('CommandRail + SafetyOfficerChip — same label by construction (#490 N6)', () => {
  it('agree when unassigned', () => {
    render(
      <>
        <CommandRail />
        <SafetyOfficerChip />
      </>,
    );
    expect(safetyRowName()).toHaveTextContent('Unassigned');
    expect(chipValue()).toHaveTextContent('Unassigned');
  });

  it('agree on the assigned name', () => {
    const safetyId = defaultPositionId('op1', 'safety');
    orgPositions = {
      ...orgPositions,
      [safetyId]: {
        ...orgPositions[safetyId]!,
        assignedResources: [{ ref: 'individual', value: 'FF Alvarez', label: 'FF Alvarez' }],
      },
    };
    render(
      <>
        <CommandRail />
        <SafetyOfficerChip />
      </>,
    );
    expect(safetyRowName()).toHaveTextContent('FF Alvarez');
    expect(chipValue()).toHaveTextContent('FF Alvarez');
  });

  it('agree on the assigned-but-empty-label edge — both render an empty name, not a fallback', () => {
    const safetyId = defaultPositionId('op1', 'safety');
    orgPositions = {
      ...orgPositions,
      [safetyId]: {
        ...orgPositions[safetyId]!,
        assignedResources: [{ ref: 'individual', value: 'ff-unnamed', label: '' }],
      },
    };
    render(
      <>
        <CommandRail />
        <SafetyOfficerChip />
      </>,
    );
    // Neither surface falls back to "Unassigned" text for an assigned-but-empty
    // label (nullish coalescing only, not a truthiness check) — both render an
    // empty name, with the is-unassigned visual treatment either way.
    expect(safetyRowName()).toHaveTextContent('');
    expect(safetyRowName()).toHaveClass('is-unassigned');
    expect(chipValue()).toHaveTextContent('');
    expect(chipValue()).toHaveClass('is-unassigned');
  });
});

describe('CommandRail — one person as IC and Safety Officer', () => {
  const hold = (key: 'ic' | 'safety', r: { ref: 'individual' | 'account'; value: string; label: string }) => {
    const id = defaultPositionId('op1', key);
    orgPositions = { ...orgPositions, [id]: { ...orgPositions[id]!, assignedResources: [r] } };
  };

  it('flags the Safety row, also when command follows an account and Safety is a typed name', () => {
    hold('safety', { ref: 'individual', value: 'Lt. Okafor', label: 'Lt. Okafor' });
    hold('ic', { ref: 'account', value: 'acct-9', label: 'Lt. Okafor' });
    render(<CommandRail />);
    expect(screen.getByText('Also the IC. Assign a new Safety Officer.')).toBeInTheDocument();
  });

  it('stays quiet for two people, and when Safety is unassigned', () => {
    hold('ic', { ref: 'individual', value: 'Lt. Okafor', label: 'Lt. Okafor' });
    const { unmount } = render(<CommandRail />);
    expect(screen.queryByText(/Also the IC/)).toBeNull();
    unmount();
    hold('safety', { ref: 'individual', value: 'FF Alvarez', label: 'FF Alvarez' });
    render(<CommandRail />);
    expect(screen.queryByText(/Also the IC/)).toBeNull();
  });
});

// #582 — who and what the rail counts, the staff rows, and the brief on the accept card.
describe('CommandRail — people and rigs on scene (#582 A2-6)', () => {
  const sp = (over: Partial<ShorePoint>) => ({ id: 'sp1', status: 'strutset', ...over }) as ShorePoint;
  const strutFrom = (source: string, inventoryId?: string) => [{ role: 'strut', source, inventoryId }] as ShorePoint['deployedBom'];
  const put = (key: 'ic' | 'rescue' | 'shoring', r: { ref: 'account' | 'apparatus'; value: string; label: string }) => {
    const id = defaultPositionId('op1', key);
    orgPositions = { ...orgPositions, [id]: { ...orgPositions[id]!, assignedResources: [r] } };
  };
  const figures = () => [...document.querySelectorAll('.fs-statfig')].map((e) => e.textContent);
  const rows = () => [...document.querySelectorAll('.fs-cmd-roster-row')].map((e) => [...e.children].map((c) => c.textContent).join(' | '));

  it('counts and lists the IC, signed-in members, and a rig with only its struts in use', () => {
    put('ic', { ref: 'account', value: 'acc-a', label: 'Capt. Alvarez' });
    put('rescue', { ref: 'apparatus', value: 'app-r2', label: 'Rescue 2' });
    put('shoring', { ref: 'account', value: 'acc-c', label: 'Lt. Chen' });
    shorePoints = [sp({ deployedBom: strutFrom('Ladder 3', 'inv-1') }), sp({ id: 'sp2', deployedBom: strutFrom('Rescue 2', 'inv-2') })];
    render(<CommandRail />);
    expect(figures().slice(1)).toEqual(['2apparatus', '2individuals']);
    expect(rows()).toEqual([
      'Capt. Alvarez | Incident Commander',
      'Rescue 2 | Rescue Group Supervisor',
      'Lt. Chen | Shoring Group Supervisor',
      'Ladder 3 | Equipment in use',
    ]);
  });

  it('does not count a rig whose point is returned or deleted, or an off-book strut', () => {
    shorePoints = [
      sp({ status: 'returned', deployedBom: strutFrom('Ladder 3', 'inv-1') }),
      sp({ id: 'sp2', deletedAt: 5, assignedResource: 'Rescue 2', deployedBom: strutFrom('Rescue 2', 'inv-2') }),
      sp({ id: 'sp3', deployedBom: strutFrom('untracked') }),
    ];
    render(<CommandRail />);
    expect(figures()[1]).toBe('0apparatus');
    // Control: the same rig counts the moment its point is live.
    shorePoints = [sp({ deployedBom: strutFrom('Ladder 3', 'inv-1') })];
    render(<CommandRail />);
    expect(screen.getByText('Ladder 3')).toBeInTheDocument();
  });

  it('a rig named on a shore point counts, with no claim beside it', () => {
    shorePoints = [sp({ assignedResource: 'Engine 1' })];
    render(<CommandRail />);
    expect(figures()[1]).toBe('1apparatus');
    expect(rows()).toContain('Engine 1 | ');
  });
});

describe('CommandRail — staff rows open their position (#582 A2-5)', () => {
  it('Operations Section Chief and Safety Officer are buttons that open their node', async () => {
    const onOpenNode = vi.fn();
    const user = userEvent.setup();
    render(<CommandRail onOpenNode={onOpenNode} />);
    await user.click(screen.getByRole('button', { name: /Operations Section Chief/ }));
    await user.click(screen.getByRole('button', { name: /Safety Officer/ }));
    expect(onOpenNode.mock.calls).toEqual([[defaultPositionId('op1', 'ops')], [defaultPositionId('op1', 'safety')]]);
  });
});

describe('CommandRail — the transfer cards (#582 A2-14, A2-23)', () => {
  const brief = () => screen.queryByRole('region', { name: /Command brief/ });
  const before = (a: HTMLElement, b: HTMLElement) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  it('the incoming commander gets the brief, below Accept', () => {
    pending = { transferId: 't1', initiatedBy: 'someone-else', toResource: { ...DEVICE, value: 'dev-1' }, at: 1 };
    render(<CommandRail />);
    expect(before(screen.getByRole('button', { name: 'Accept command' }), brief()!)).toBe(true);
  });

  it('a coded card shows the brief only after the right code', async () => {
    pending = { transferId: 't1', initiatedBy: 'someone-else', toResource: PERSON, at: 1, claimCode: '4729' };
    const user = userEvent.setup();
    render(<CommandRail />);
    await user.click(screen.getByRole('button', { name: /Transfer pending/ }));
    expect(brief()).toBeNull();
    await user.type(screen.getByLabelText('Accept code'), '4729');
    expect(brief()).toBeInTheDocument();
  });

  it('on the one-device handoff, Accept comes before Cancel transfer and there is no brief', () => {
    pending = { transferId: 't1', initiatedBy: 'dev-1', toResource: PERSON, at: 1 };
    render(<CommandRail />);
    expect(before(screen.getByRole('button', { name: /Accept command/ }), screen.getByRole('button', { name: 'Cancel transfer' }))).toBe(true);
    expect(brief()).toBeNull();
  });
});
