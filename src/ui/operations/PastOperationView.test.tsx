// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { ArchivedOperationSummary, OperationState } from '@core/operation';
import type { Hazard, Operation, ShorePoint } from '@core/schema';
import { PastOperationView } from './PastOperationView';

const mockArchived = vi.fn<() => { data: OperationState | undefined }>();
const mockCommit = vi.fn().mockResolvedValue({ ok: true });
const mockList = vi.fn<() => { data: ArchivedOperationSummary[] }>(() => ({ data: [] }));
vi.mock('@ui/hooks', () => ({
  useArchivedOperation: () => mockArchived(),
  usePastOperations: () => mockList(),
  useCommit: () => mockCommit,
  useDeviceUid: () => () => Promise.resolve('device-test'),
  useInventory: () => [],
  useShorePointHistory: () => ({ events: [], outcomes: new Map(), deviceUid: 'device-test' }),
}));

const op: Operation = {
  id: 'op1', name: 'Cascade Fire', multiBuilding: false, inlineDeploy: false,
  divisions: [1], saws: ['A'], status: 'ended', createdAt: 1,
  currentPeriod: 1, periods: [{ number: 1, startedAt: 1 }],
};
const sp = (id: string, over: Partial<ShorePoint> = {}): ShorePoint => ({
  id, opId: 'op1', division: '1', shoreType: 't-shore', measurementEighths: 320,
  deductions: { headerWood: 'none', footerWood: 'none', topPlate: 'none', bottomPlate: 'none' },
  status: 'secured', ...over,
});

beforeEach(() => {
  mockCommit.mockClear();
  mockArchived.mockReturnValue({
    data: {
      operation: op,
      positions: {},
      myRoles: {},
      commandTransfer: null,
      hazards: {},
      checklists: {},
      briefings: {},
      shorePoints: [
        sp('a', { label: 'B-2', status: 'secured', deployedBom: [{ role: 'strut', model: 'LS 203', source: 'Rescue 2', inventoryId: 'i1' }] }),
        sp('b', { status: 'returned' }),
      ],
    },
  });
});

describe('PastOperationView (#238)', () => {
  it('renders the incident name, the read-only banner, and frozen cards (no slides)', () => {
    render(<PastOperationView opId="op1" onClose={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'Cascade Fire' })).toBeInTheDocument();
    expect(screen.getByText(/Viewing a closed incident/)).toBeInTheDocument();
    expect(screen.getByText('B-2 · T-Shore')).toBeInTheDocument();
    // Frozen: the secured card's Remove & Return button is gone.
    expect(screen.queryByRole('button', { name: /Remove/ })).toBeNull();
  });

  it('counts read as figures with words, only for statuses that hold points (#578 C-1)', () => {
    render(<PastOperationView opId="op1" onClose={vi.fn()} />);
    const figures = [...document.querySelectorAll('.fs-statfig')].map((f) => [...f.children].map((c) => c.textContent).join(' '));
    expect(figures).toEqual(['1 secured', '1 returned']);
  });

  it('gives the start and end times; a superseded incident never ended, so it gives no end (#578 C-3)', () => {
    const row = { id: 'op1', name: 'Cascade Fire', endedAt: Date.UTC(2026, 5, 17, 18), shorePointCount: 2 };
    mockList.mockReturnValue({ data: [row] });
    const view = render(<PastOperationView opId="op1" onClose={vi.fn()} />);
    const dates = () => document.querySelector('.fs-archive-view-dates')!.textContent;
    expect(dates()).toMatch(/^Started .+ · Ended Jun 17/);
    mockList.mockReturnValue({ data: [{ ...row, superseded: true }] });
    view.rerender(<PastOperationView opId="op1" onClose={vi.fn()} />);
    expect(dates()).toMatch(/^Started /);
    expect(dates()).not.toMatch(/Ended/);
    mockList.mockReturnValue({ data: [] });
  });

  it('re-opens behind a confirm and closes the view (ADR-036)', async () => {
    const onClose = vi.fn();
    render(<PastOperationView opId="op1" onClose={onClose} />);

    await userEvent.click(screen.getByRole('button', { name: 'Re-open this incident' }));
    // Confirm modal appears; commit the re-open.
    await userEvent.click(screen.getByRole('button', { name: 'Re-open' }));

    expect(mockCommit).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'OperationReopened', opId: 'op1', by: 'device-test' }),
    );
    expect(onClose).toHaveBeenCalled();
  });

  it('Quick View: an archived deployed card opens the read-only detail drawer', async () => {
    render(<PastOperationView opId="op1" onClose={vi.fn()} />);
    // Only the deployed card ('a', with a BOM) carries the Quick View head
    // (#432 anatomy v2); the returned card ('b', no BOM) does not — unambiguous.
    await userEvent.click(document.querySelector('.fs-spc-head--detail') as HTMLElement);
    const drawer = screen.getByRole('dialog');
    expect(within(drawer).getByText('Bill of materials')).toBeInTheDocument();
    expect(within(drawer).getAllByText('LS 203').length).toBeGreaterThanOrEqual(1);
  });

  it('Cancel in the confirm does not commit', async () => {
    render(<PastOperationView opId="op1" onClose={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Re-open this incident' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(mockCommit).not.toHaveBeenCalled();
  });

  it('a superseded incident is read-only and named "— superseded", and offers Re-open — the one path to release its stock (#499)', () => {
    const base = mockArchived();
    mockArchived.mockReturnValue({ data: { ...base.data!, operation: { ...op, status: 'active' } } });
    render(<PastOperationView opId="op1" onClose={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'Cascade Fire — superseded' })).toBeInTheDocument();
    expect(screen.getByText(/Viewing a superseded incident — read-only/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Re-open this incident/ })).toBeInTheDocument();
  });

  it('#501: an archived HIGH hazard in Div 1 badges the Div 1 card from the archive\'s own snapshot (not the live register)', () => {
    const hazard: Hazard = {
      id: 'h1', type: 'structural', location: '1', severity: 'high',
      reportedBy: 'dev', reportedAt: 5,
    };
    mockArchived.mockReturnValue({
      data: {
        operation: { ...op, divisions: [1, 2] },
        positions: {}, myRoles: {}, commandTransfer: null,
        hazards: { h1: hazard },
        checklists: {}, briefings: {},
        shorePoints: [sp('d1', { division: '1', status: 'secured' }), sp('d2', { division: '2', status: 'returned' })],
      },
    });
    render(<PastOperationView opId="op1" onClose={vi.fn()} />);
    // Each status lane holds one card — the Div 1 point is Secured, the Div 2 control Returned.
    const div1Card = document.querySelector('.fs-lane.is-secured')!;
    const div2Card = document.querySelector('.fs-lane.is-returned')!;
    const badge = div1Card.querySelector('.fs-spc-hazard');
    expect(badge).not.toBeNull();
    expect(badge!.textContent).toBe('\u26A0 HIGH hazard in area');
    expect(div2Card.querySelector('.fs-spc-hazard')).toBeNull();
  });
});
