// @vitest-environment jsdom
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { Hazards } from '@core/hazard';
import type { Operation } from '@core/schema';
import { HazardLog } from './HazardLog';
import { download } from '@ui/util/download';

const mockHazards = vi.fn((): Hazards => ({}));
const mockOperation = vi.fn((): Operation | null => null);
const mockCommit = vi.fn().mockResolvedValue({ ok: true });
const mockMembers = vi.fn((): Record<string, { displayName: string }> | null => null);
const mockManageUsers = vi.fn(() => false);

vi.mock('@ui/hooks', () => ({
  useHazards: () => mockHazards(),
  useOperation: () => mockOperation(),
  useCommit: () => mockCommit,
  useDeviceUid: () => () => Promise.resolve('device-test'),
  useDeviceUidValue: () => 'device-test',
  usePermissions: () => ({ manageUsers: mockManageUsers() }),
  useUserManager: () => ({ members: mockMembers() }),
}));
vi.mock('@ui/util/download', () => ({ download: vi.fn() }));

const OP: Operation = {
  id: 'op-1',
  name: 'Surfside',
  multiBuilding: false,
  inlineDeploy: false,
  divisions: [1],
  saws: ['A'],
  status: 'active',
  createdAt: 1000,
  currentPeriod: 1,
  periods: [{ number: 1, startedAt: 1000 }],
};

const SEEDED: Hazards = {
  h1: { id: 'h1', type: 'structural', location: 'Div 2', severity: 'high', reportedBy: 'u2', reportedAt: 2000 },
  h2: { id: 'h2', type: 'utility', location: 'Basement panel', severity: 'medium', reportedBy: 'u2', reportedAt: 1500 },
  h3: { id: 'h3', type: 'fall', location: 'Roof', severity: 'low', reportedBy: 'u2', reportedAt: 1000, mitigatedBy: 'u3', mitigatedAt: 3000 },
};

beforeEach(() => {
  mockHazards.mockReturnValue({});
  mockOperation.mockReturnValue(OP);
  mockCommit.mockClear();
  mockMembers.mockReturnValue(null);
  mockManageUsers.mockReturnValue(false);
  vi.mocked(download).mockClear();
});

describe('HazardLog', () => {
  it('empty: shows the all-clear state and disables export, Add stays available', () => {
    render(<HazardLog />);
    expect(screen.getByText('No hazards logged')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Export ICS-208' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Add Hazard' })).toBeEnabled();
  });

  it('register: open hazards (severity-sorted) over mitigated, with severity words', () => {
    mockHazards.mockReturnValue(SEEDED);
    render(<HazardLog />);
    expect(screen.getByText('Open (2)')).toBeInTheDocument();
    expect(screen.getByText('Mitigated (1)')).toBeInTheDocument();
    expect(screen.getByText('HIGH')).toBeInTheDocument();
    expect(screen.getByText('MED')).toBeInTheDocument();
    expect(screen.getByText('MITIGATED')).toBeInTheDocument(); // one word for one state, not a severity badge

    // High sorts above Medium in the open section.
    const heads = screen.getAllByText(/^(HIGH|MED|LOW|MITIGATED)$/).map((n) => n.textContent);
    expect(heads.indexOf('HIGH')).toBeLessThan(heads.indexOf('MED'));
  });

  it('attribution: shows the reporter name when members resolve (admin viewer)', () => {
    mockHazards.mockReturnValue({ h1: SEEDED.h1! }); // reportedBy 'u2'
    mockManageUsers.mockReturnValue(true);
    mockMembers.mockReturnValue({ u2: { displayName: 'Rescue 2' } });
    render(<HazardLog />);
    expect(screen.getByText(/Reported .* · Rescue 2/)).toBeInTheDocument();
  });

  it('attribution: falls back to a teammate when the name is unknown', () => {
    mockHazards.mockReturnValue({ h1: SEEDED.h1! }); // reportedBy 'u2', not me, no members
    render(<HazardLog />);
    expect(screen.getByText(/Reported .* · A teammate/)).toBeInTheDocument();
  });

  it('add: commits a well-formed HazardLogged event', async () => {
    const user = userEvent.setup();
    render(<HazardLog />);
    await user.click(screen.getByRole('button', { name: 'Add Hazard' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Location'), 'NE corner, Div 2');
    await user.click(within(dialog).getByRole('button', { name: 'Add Hazard' }));

    await waitFor(() => expect(mockCommit).toHaveBeenCalledTimes(1));
    expect(mockCommit).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'HazardLogged',
        opId: 'op-1',
        by: 'device-test',
        hazard: expect.objectContaining({
          type: 'structural', // default
          location: 'NE corner, Div 2',
          severity: 'medium', // default
          reportedBy: 'device-test',
        }),
      }),
    );
  });

  it('mitigate: opening an open hazard and confirming commits HazardMitigated', async () => {
    const user = userEvent.setup();
    mockHazards.mockReturnValue({ h1: SEEDED.h1! });
    render(<HazardLog />);
    await user.click(screen.getByText('Structural instability')); // the row opens detail
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Mitigate hazard' }));

    await waitFor(() => expect(mockCommit).toHaveBeenCalledTimes(1));
    expect(mockCommit).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'HazardMitigated', opId: 'op-1', hazardId: 'h1', by: 'device-test' }),
    );
  });

  it('reopen: a mitigated hazard offers Reopen and commits HazardReopened', async () => {
    const user = userEvent.setup();
    mockHazards.mockReturnValue({ h3: SEEDED.h3! });
    render(<HazardLog />);
    await user.click(screen.getByText('Fall'));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Reopen hazard' }));

    await waitFor(() => expect(mockCommit).toHaveBeenCalledTimes(1));
    expect(mockCommit).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'HazardReopened', opId: 'op-1', hazardId: 'h3', by: 'device-test' }),
    );
  });

  it('location hint: says what the typed text will flag (#579 A2-9)', async () => {
    const user = userEvent.setup();
    render(<HazardLog />);
    await user.click(screen.getByRole('button', { name: 'Add Hazard' }));
    const loc = within(await screen.findByRole('dialog')).getByLabelText('Location');
    const ask = 'Name one Division (for example, NE corner, Div 2) to flag its shore-point cards.';
    for (const [text, hint] of [
      ['', ask],
      ['north stairs', ask],
      ['NE corner, Div 2', 'Flags Div 2 shore-point cards.'],
      ['2', 'Flags Div 2 shore-point cards.'],
      ['B1 pump room', 'Flags Sub Div 1 shore-point cards.'],
      ['Stairs, Div 1 to Div 2', 'Names more than one Division. No cards are flagged.'],
    ] as const) {
      await user.clear(loc);
      if (text) await user.type(loc, text);
      expect(loc).toHaveAccessibleDescription(hint);
    }
  });

  const openDetail = async (h: Hazards[string]) => {
    const user = userEvent.setup();
    mockHazards.mockReturnValue({ [h.id]: h });
    render(<HazardLog />);
    await user.click(screen.getByText(h.location));
    return { user, dialog: within(await screen.findByRole('dialog')) };
  };

  it('change severity: needs a different pick, then commits HazardSeverityChanged once', async () => {
    const { user, dialog } = await openDetail(SEEDED.h1!); // high
    await user.click(dialog.getByRole('button', { name: 'Change severity' }));
    expect(dialog.queryByRole('button', { name: 'Mitigate hazard' })).toBeNull();
    expect(dialog.getByRole('button', { name: 'Save severity' })).toBeDisabled();
    await user.click(dialog.getByRole('radio', { name: 'Low' }));
    expect(mockCommit).not.toHaveBeenCalled(); // the pick alone changes nothing
    await user.click(dialog.getByRole('button', { name: 'Save severity' }));
    expect(mockCommit).toHaveBeenCalledTimes(1);
    expect(mockCommit).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'HazardSeverityChanged', opId: 'op-1', hazardId: 'h1', severity: 'low', by: 'device-test' }),
    );
    expect(await dialog.findByRole('button', { name: 'Mitigate hazard' })).toBeEnabled(); // back to the actions
  });

  it('change severity: Cancel commits nothing; a mitigated hazard does not offer it', async () => {
    const { user, dialog } = await openDetail(SEEDED.h1!);
    await user.click(dialog.getByRole('button', { name: 'Change severity' }));
    await user.click(dialog.getByRole('radio', { name: 'Low' }));
    await user.click(dialog.getByRole('button', { name: 'Cancel' }));
    expect(dialog.getByRole('button', { name: 'Mitigate hazard' })).toBeInTheDocument();
    expect(mockCommit).not.toHaveBeenCalled();
  });

  it('a mitigated hazard reads MITIGATED and offers only Reopen', async () => {
    const { dialog } = await openDetail(SEEDED.h3!);
    expect(dialog.getByText('MITIGATED · LOW')).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: 'Reopen hazard' })).toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: 'Change severity' })).toBeNull();
  });

  it('shows who changed the severity, and from what', async () => {
    const { dialog } = await openDetail({ ...SEEDED.h1!, severityChange: { from: 'medium', by: 'device-test', at: 5000 } });
    expect(dialog.getByText(/^Severity changed from MED .* · You$/)).toBeInTheDocument();
  });

  it.each([
    ['Mitigate hazard', SEEDED.h1!],
    ['Reopen hazard', SEEDED.h3!],
  ])('%s: a failed save says so, and the next try clears it (#579 A2-17)', async (name, h) => {
    const { user, dialog } = await openDetail(h);
    mockCommit.mockResolvedValueOnce({ ok: false, reason: 'disk' });
    await user.click(dialog.getByRole('button', { name }));
    expect(await dialog.findByRole('alert')).toHaveTextContent('Could not save. Try again.');
    await user.click(dialog.getByRole('button', { name }));
    await waitFor(() => expect(dialog.queryByRole('alert')).toBeNull());
  });

  it('change severity: a failed save keeps the pick on screen', async () => {
    const { user, dialog } = await openDetail(SEEDED.h1!);
    await user.click(dialog.getByRole('button', { name: 'Change severity' }));
    await user.click(dialog.getByRole('radio', { name: 'Low' }));
    mockCommit.mockResolvedValueOnce({ ok: false, reason: 'disk' });
    await user.click(dialog.getByRole('button', { name: 'Save severity' }));
    expect(await dialog.findByRole('alert')).toHaveTextContent('Could not save. Try again.');
    expect(dialog.getByRole('radio', { name: 'Low' })).toBeChecked();
  });

  it('export: formula-guards a peer-controlled location before it reaches the CSV (#257 J257-S2)', async () => {
    const user = userEvent.setup();
    mockHazards.mockReturnValue({
      h1: { id: 'h1', type: 'structural', location: '=HYPERLINK("http://evil","x")', severity: 'high', reportedBy: 'u2', reportedAt: 2000 },
    });
    render(<HazardLog />);
    await user.click(screen.getByRole('button', { name: 'Export ICS-208' }));

    expect(download).toHaveBeenCalledTimes(1);
    const csv = vi.mocked(download).mock.calls[0]![1];
    expect(csv).toContain(`'=HYPERLINK`); // apostrophe-prefixed → inert text
    expect(csv).not.toMatch(/(^|,)"?=HYPERLINK/m); // never a bare leading =
  });

  // reportedBy / mitigatedBy look like device uids but are not: `by` is not bound to auth.uid
  // (ADR-042), so any active member can write them as arbitrary strings.
  it.each(['=', '+', '-', '@'])(
    'export: formula-guards reportedBy / mitigatedBy that start with %s',
    async (trigger) => {
      const user = userEvent.setup();
      mockHazards.mockReturnValue({
        h1: {
          id: 'h1', type: 'structural', location: 'Div 2', severity: 'high',
          reportedBy: `${trigger}rep`, reportedAt: 2000,
          mitigatedBy: `${trigger}mit`, mitigatedAt: 3000,
        },
      });
      render(<HazardLog />);
      await user.click(screen.getByRole('button', { name: 'Export ICS-208' }));

      const csv = vi.mocked(download).mock.calls[0]![1];
      expect(csv).toContain(`,'${trigger}rep,`); // Reported by cell: apostrophe-prefixed
      expect(csv.endsWith(`,'${trigger}mit`)).toBe(true); // Mitigated by cell (last column)
      expect(csv).not.toMatch(/(^|,)[=+\-@]/m); // no cell anywhere starts with a trigger
    },
  );

  it('export: leaves an ordinary reportedBy / mitigatedBy uid untouched', async () => {
    const user = userEvent.setup();
    mockHazards.mockReturnValue({
      h1: {
        id: 'h1', type: 'fall', location: 'Roof', severity: 'low',
        reportedBy: 'u2', reportedAt: 1000, mitigatedBy: 'u3', mitigatedAt: 3000,
      },
    });
    render(<HazardLog />);
    await user.click(screen.getByRole('button', { name: 'Export ICS-208' }));

    const csv = vi.mocked(download).mock.calls[0]![1];
    expect(csv).toContain(',u2,');
    expect(csv.endsWith(',u3')).toBe(true);
    expect(csv).not.toContain("'u2");
    expect(csv).not.toContain("'u3");
  });
});
