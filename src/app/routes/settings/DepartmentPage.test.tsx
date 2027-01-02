// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockUseSession = vi.fn();
const mockUseDepartment = vi.fn();
const mockNavigate = vi.fn();
const mockManageUsers = vi.fn();

vi.mock('@ui/hooks', () => ({
  useSession: () => mockUseSession(),
  useDepartment: () => mockUseDepartment(),
  usePermissions: () => ({ manageUsers: mockManageUsers() }),
}));
vi.mock('@ui/dept/QrImage', () => ({ QrImage: () => null }));
vi.mock('@ui/dept', async () => ({ InviteCrew: (await import('@ui/dept/InviteCrew')).InviteCrew }));
vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useNavigate: () => mockNavigate,
}));

import { DepartmentPage } from './DepartmentPage';

function asMember() {
  mockUseSession.mockReturnValue({ identity: { kind: 'member', accountId: 'a1', displayName: 'Capt. Marchetti' } });
}

beforeEach(() => {
  mockNavigate.mockReset();
  mockManageUsers.mockReset().mockReturnValue(false);
  mockUseSession.mockReturnValue({ identity: { kind: 'guest' } });
  mockUseDepartment.mockReturnValue({ department: null, role: null, inviteCode: null });
});

describe('DepartmentPage (workflow 07)', () => {
  it('a guest sees the forward sign-in path', async () => {
    const user = userEvent.setup();
    render(<DepartmentPage />);
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(mockNavigate).toHaveBeenCalledWith({ to: '/auth' });
  });

  it('a member without a department sees Create new department → /create-department', async () => {
    const user = userEvent.setup();
    asMember();
    render(<DepartmentPage />);
    await user.click(screen.getByRole('button', { name: 'Create new department' }));
    expect(mockNavigate).toHaveBeenCalledWith({ to: '/create-department' });
  });

  it('a member with a department sees its name and the Admin badge', () => {
    asMember();
    mockUseDepartment.mockReturnValue({
      department: { id: 'd1', name: 'Hamden Fire Rescue' },
      role: 'admin',
      inviteCode: 'ABCD-2345',
    });
    render(<DepartmentPage />);
    expect(screen.getByText('Hamden Fire Rescue')).toBeInTheDocument();
    expect(screen.getByText('Admin')).toBeInTheDocument();
  });

  it('Add member shows only to a person who can manage users, and opens Users & roles (A3-4)', async () => {
    asMember();
    mockUseDepartment.mockReturnValue({
      department: { id: 'd1', name: 'Hamden Fire Rescue' },
      role: 'default',
      inviteCode: 'ABCD-2345',
    });
    const { unmount } = render(<DepartmentPage />);
    expect(screen.queryByRole('button', { name: 'Add member' })).not.toBeInTheDocument();
    expect(screen.getByText(/already has a login/)).toBeInTheDocument();
    unmount();
    mockManageUsers.mockReturnValue(true);
    render(<DepartmentPage />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Add member' }));
    expect(mockNavigate).toHaveBeenCalledWith({ to: '/settings/administration/users' });
  });

  it('a member with a department copies the invite code', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    asMember();
    mockUseDepartment.mockReturnValue({
      department: { id: 'd1', name: 'Hamden Fire Rescue' },
      role: 'admin',
      inviteCode: 'ABCD-2345',
    });
    render(<DepartmentPage />);
    expect(screen.getByText('ABCD-2345')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Copy' }));
    expect(writeText).toHaveBeenCalledWith('ABCD-2345');
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });
});
