// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockRemoveTitle = vi.fn();
const mockUsePermissions = vi.fn();
const mockUseAuditAccess = vi.fn();

vi.mock('@ui/hooks', () => ({
  useDepartment: () => ({ department: { id: 'd1', name: 'Hamden' } }),
  usePermissions: () => mockUsePermissions(),
  useAuditAccess: () => mockUseAuditAccess(),
  useCustomTitles: () => ({
    titles: [{ id: 'ct-1', title: 'Tunneling Group Supervisor', kind: 'group' }],
    add: vi.fn(),
    remove: mockRemoveTitle,
  }),
}));
// Heavy children pull their own @data hooks — stub them.
vi.mock('@ui/settings/ChecklistEditor', () => ({ ChecklistEditor: () => null }));
vi.mock('@ui/command/AddCustomTitleModal', () => ({ AddCustomTitleModal: () => null }));
vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useNavigate: () => vi.fn(),
}));

import { AdministrationPage } from './AdministrationPage';

const PERMS = (over: Record<string, boolean>) => ({
  read: true,
  runFieldWork: false,
  manageOperations: false,
  manageInventory: false,
  manageRoster: false,
  manageSettings: false,
  manageUsers: false,
  manageData: false,
  ...over,
});

beforeEach(() => {
  mockRemoveTitle.mockReset();
  mockUsePermissions.mockReturnValue(PERMS({ manageSettings: true }));
  mockUseAuditAccess.mockReturnValue({ canIncident: false, canAdministrative: false });
});

describe('AdministrationPage — after-action email (#495, A3-19)', () => {
  it('shows no email switch to an Admin until the app can send the email', () => {
    render(<AdministrationPage />);
    expect(screen.getByText('Custom ICS titles')).toBeInTheDocument(); // the Admin sections render
    expect(screen.queryByText(/after-action/i)).not.toBeInTheDocument();
    expect(screen.queryByText('Department policies')).not.toBeInTheDocument();
  });
});

describe('AdministrationPage — remove a custom title (A3-14)', () => {
  it('asks first, and Cancel keeps the title', async () => {
    const user = userEvent.setup();
    render(<AdministrationPage />);
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    expect(screen.getByRole('dialog', { name: 'Remove Tunneling Group Supervisor?' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(mockRemoveTitle).not.toHaveBeenCalled();
  });

  it('removes the title on confirm', async () => {
    const user = userEvent.setup();
    render(<AdministrationPage />);
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    await user.click(screen.getByRole('button', { name: 'Remove title' }));
    expect(mockRemoveTitle.mock.calls).toEqual([['ct-1']]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('AdministrationPage — Audit log gateway (#429)', () => {
  it('enables the Audit log row for a canAdministrative-only admin (no ICS position)', () => {
    mockUsePermissions.mockReturnValue(PERMS({ manageUsers: true }));
    mockUseAuditAccess.mockReturnValue({ canIncident: false, canAdministrative: true });
    render(<AdministrationPage />);
    const row = screen.getByRole('button', { name: /audit log/i });
    expect(row).not.toBeDisabled();
    expect(screen.getByText('Incident and governance record')).toBeInTheDocument();
  });

  it('keeps the row disabled when the viewer holds neither entitlement', () => {
    mockUsePermissions.mockReturnValue(PERMS({ manageUsers: true })); // page visible via Users & roles
    mockUseAuditAccess.mockReturnValue({ canIncident: false, canAdministrative: false });
    render(<AdministrationPage />);
    expect(screen.getByRole('button', { name: /audit log/i })).toBeDisabled();
  });

  it('still enables for an IC without manageUsers (the incident axis)', () => {
    mockUsePermissions.mockReturnValue(PERMS({}));
    mockUseAuditAccess.mockReturnValue({ canIncident: true, canAdministrative: false });
    render(<AdministrationPage />);
    expect(screen.getByRole('button', { name: /audit log/i })).not.toBeDisabled();
  });
});
