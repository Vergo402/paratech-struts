// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockJoinByCode = vi.fn();
const mockNavigate = vi.fn();
const mockIdentity = vi.fn();
const mockRouter = {
  history: {
    canGoBack: vi.fn(),
    back: vi.fn(),
    replace: vi.fn(),
    flush: vi.fn(),
    location: { href: '/join-department', state: {} as { joinCode?: string } },
  },
};

vi.mock('@ui/hooks', () => ({
  useDepartment: () => ({ department: null, role: null, joinByCode: mockJoinByCode }),
  useSession: () => ({ identity: mockIdentity() }),
}));
vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useNavigate: () => mockNavigate,
  useRouter: () => mockRouter,
}));
vi.mock('./switchBucket', () => ({ reloadIntoActiveBucket: vi.fn() }));
vi.mock('./QrScannerSheet', () => ({ QrScannerSheet: () => null }));

import { JoinDepartmentScreen } from './JoinDepartmentScreen';
import { reloadIntoActiveBucket } from './switchBucket';

const mockReload = vi.mocked(reloadIntoActiveBucket);

const OK = { ok: true, department: { id: 'd1', name: 'Hamden Fire Rescue', role: 'default' } };

beforeEach(() => {
  mockIdentity.mockReset().mockReturnValue({ kind: 'member', accountId: 'a1', displayName: 'X' });
  mockRouter.history.canGoBack.mockReset().mockReturnValue(false);
  mockRouter.history.back.mockReset();
  mockRouter.history.location.state = {};
  mockNavigate.mockReset();
  mockReload.mockReset();
  mockJoinByCode.mockReset().mockResolvedValue(OK);
});

describe('JoinDepartmentScreen (workflow #232 — join by invite code)', () => {
  it('joins with the code and shows the confirmation Sheet (role badge)', async () => {
    const user = userEvent.setup();
    render(<JoinDepartmentScreen />);
    await user.type(screen.getByLabelText('Enter it by hand'), 'HAMD-4F2K');
    await user.click(screen.getByRole('button', { name: 'Join department' }));
    expect(mockJoinByCode).toHaveBeenCalledWith('HAMD-4F2K');
    expect(await screen.findByText('Joined Hamden Fire Rescue')).toBeInTheDocument();
  });

  it('Continue switches onto the joined department (reloads its bucket)', async () => {
    const user = userEvent.setup();
    render(<JoinDepartmentScreen />);
    await user.type(screen.getByLabelText('Enter it by hand'), 'HAMD-4F2K');
    await user.click(screen.getByRole('button', { name: 'Join department' }));
    await user.click(await screen.findByRole('button', { name: 'Continue' }));
    expect(mockReload).toHaveBeenCalled();
  });

  it('shows a bad-code reason inline and opens no Sheet', async () => {
    mockJoinByCode.mockResolvedValue({ ok: false, reason: "That code didn't match a department." });
    const user = userEvent.setup();
    render(<JoinDepartmentScreen />);
    await user.type(screen.getByLabelText('Enter it by hand'), 'NOPE-0000');
    await user.click(screen.getByRole('button', { name: 'Join department' }));
    expect(await screen.findByText("That code didn't match a department.")).toBeInTheDocument();
    expect(screen.queryByText(/^Joined /)).not.toBeInTheDocument();
  });

  const gold = () =>
    screen
      .getAllByRole('button')
      .filter((b) => b.classList.contains('fs-button--primary') && !(b as HTMLButtonElement).disabled)
      .map((b) => b.textContent);

  it('has one gold button at a time: Scan, then Join once the code is complete (A3-27)', async () => {
    const user = userEvent.setup();
    render(<JoinDepartmentScreen />);
    expect(gold()).toEqual(['Scan QR code']);
    await user.type(screen.getByLabelText('Enter it by hand'), 'HAMD-4F2');
    expect(gold()).toEqual(['Scan QR code']);
    await user.type(screen.getByLabelText('Enter it by hand'), 'K');
    expect(gold()).toEqual(['Join department']);
  });

  it('while a join runs, no gold button and no "Enter your invite code"', async () => {
    mockJoinByCode.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    render(<JoinDepartmentScreen />);
    await user.type(screen.getByLabelText('Enter it by hand'), 'HAMD-4F2K');
    await user.click(screen.getByRole('button', { name: 'Join department' }));
    expect(gold()).toEqual([]);
    expect(screen.queryByText('Enter your invite code')).not.toBeInTheDocument();
  });

  it('a guest gets a Sign in button, and the code travels outside the address (A3-4)', async () => {
    mockIdentity.mockReturnValue({ kind: 'guest' });
    const user = userEvent.setup();
    render(<JoinDepartmentScreen />);
    await user.type(screen.getByLabelText('Enter it by hand'), 'HAMD-4F2K');
    await user.click(screen.getByRole('button', { name: 'Join department' }));
    expect(screen.getByText('You need to sign in before you can join.')).toBeInTheDocument();
    expect(gold()).toEqual(['Sign in']);
    expect(mockJoinByCode).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(mockRouter.history.replace).toHaveBeenCalledWith('/join-department', { joinCode: 'HAMD-4F2K' });
    expect(mockNavigate).toHaveBeenCalledWith({ to: '/auth', state: { joinCode: 'HAMD-4F2K' } });
  });

  it('opens with the code the guest typed before sign-in', () => {
    mockRouter.history.location.state = { joinCode: 'HAMD-4F2K' };
    render(<JoinDepartmentScreen />);
    expect(screen.getByLabelText('Enter it by hand')).toHaveValue('HAMD-4F2K');
  });

  it('a held join says so, and Got it opens Quick Find (#521)', async () => {
    mockJoinByCode.mockResolvedValue({ ok: false, queued: true, reason: 'offline' });
    const user = userEvent.setup();
    render(<JoinDepartmentScreen />);
    await user.type(screen.getByLabelText('Enter it by hand'), 'HAMD-4F2K');
    await user.click(screen.getByRole('button', { name: 'Join department' }));
    await user.click(await screen.findByRole('button', { name: 'Got it' }));
    expect(mockNavigate).toHaveBeenCalledWith({ to: '/quickfind' });
  });
});
