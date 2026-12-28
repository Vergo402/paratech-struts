// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockUseSession = vi.fn();
const mockUseDepartment = vi.fn();
const mockSignIn = vi.fn();
const mockNavigate = vi.fn();
const mockSendMagicLink = vi.fn();
const mockSendPasswordReset = vi.fn();
const mockIsMagicLink = vi.fn();
const mockCompleteMagicLink = vi.fn();
const mockRouter = {
  history: { canGoBack: vi.fn(), back: vi.fn(), location: { state: {} as { joinCode?: string } } },
};

vi.mock('@ui/hooks', () => ({
  useSession: () => mockUseSession(),
  useDepartment: () => mockUseDepartment(),
  useOnboarding: () => ({ start: vi.fn() }),
}));
vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useNavigate: () => mockNavigate,
  useRouter: () => mockRouter,
}));
vi.mock('@ui/dept/switchBucket', () => ({ reloadIntoActiveBucket: vi.fn() }));

import { AuthScreen } from './AuthScreen';
import { reloadIntoActiveBucket } from '@ui/dept/switchBucket';

const mockReload = vi.mocked(reloadIntoActiveBucket);

const OK = { ok: true, member: { accountId: 'a1', displayName: 'X' } };

beforeEach(() => {
  mockNavigate.mockReset();
  mockRouter.history.canGoBack.mockReset().mockReturnValue(false);
  mockRouter.history.back.mockReset();
  mockRouter.history.location.state = {};
  mockReload.mockReset();
  mockSignIn.mockReset().mockResolvedValue(OK);
  mockSendMagicLink.mockReset().mockResolvedValue({ ok: true });
  mockSendPasswordReset.mockReset().mockResolvedValue({ ok: true });
  mockIsMagicLink.mockReset().mockReturnValue(false); // not a magic-link landing by default
  mockCompleteMagicLink.mockReset().mockResolvedValue(OK);
  mockUseSession.mockReturnValue({
    identity: { kind: 'guest' },
    signIn: mockSignIn,
    signOut: vi.fn(),
    sendMagicLink: mockSendMagicLink,
    sendPasswordReset: mockSendPasswordReset,
    isMagicLink: mockIsMagicLink,
    completeMagicLink: mockCompleteMagicLink,
  });
  // Default: a freshly-authed member has no department → forward to setup.
  // currentDepartmentId() is the FRESH read used for the post-auth route.
  mockUseDepartment.mockReset().mockReturnValue({
    department: null,
    role: null,
    createDepartment: vi.fn(),
    currentDepartmentId: () => null,
  });
});

describe('AuthScreen (workflow 06 — sign in; sign-up closed, ADR-025 addendum 2026-10-26)', () => {
  it('offers sign-in only — no Create Account mode, no display name field, and the department Admin hint', () => {
    render(<AuthScreen />);
    expect(screen.queryByRole('radio', { name: 'Create Account' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create Account' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Display name')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.getByText(/Ask your department Admin/)).toBeInTheDocument();
  });

  it('gives the reason only after a tap, on the field, with the cursor there (A3-8)', async () => {
    const user = userEvent.setup();
    render(<AuthScreen />);
    expect(screen.getByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByText(/^Enter your/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('Enter your email first.')).toBeInTheDocument();
    expect(screen.getByText('Enter your password.')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveFocus();
    await user.type(screen.getByLabelText('Email'), 'reyes@dept14.gov');
    expect(screen.queryByText('Enter your email first.')).not.toBeInTheDocument();
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  it('Enter signs in, once (A3-7)', async () => {
    mockSignIn.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    render(<AuthScreen />);
    await user.type(screen.getByLabelText('Email'), 'reyes@dept14.gov');
    await user.type(screen.getByLabelText('Password'), 'hunter2{Enter}{Enter}');
    expect(mockSignIn).toHaveBeenCalledTimes(1);
    expect(mockSignIn).toHaveBeenCalledWith({ email: 'reyes@dept14.gov', password: 'hunter2' });
  });

  it('a guest sent here from Join returns there with the code', async () => {
    mockRouter.history.location.state = { joinCode: 'HAMD-4F2K' };
    const user = userEvent.setup();
    render(<AuthScreen />);
    await user.type(screen.getByLabelText('Email'), 'reyes@dept14.gov');
    await user.type(screen.getByLabelText('Password'), 'hunter2{Enter}');
    expect(mockNavigate).toHaveBeenCalledWith({
      to: '/join-department',
      replace: true,
      state: { joinCode: 'HAMD-4F2K' },
    });
  });

  it('Back returns to the last screen, or to Quick Find when there is none (#527)', async () => {
    const user = userEvent.setup();
    render(<AuthScreen />);
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(mockNavigate).toHaveBeenCalledWith({ to: '/quickfind' });
    mockNavigate.mockReset();
    mockRouter.history.canGoBack.mockReturnValue(true);
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(mockRouter.history.back).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('Sign In calls the seam and forwards to department setup when none exists', async () => {
    const user = userEvent.setup();
    render(<AuthScreen />);
    await user.type(screen.getByLabelText('Email'), 'reyes@dept14.gov');
    await user.type(screen.getByLabelText('Password'), 'hunter2');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(mockSignIn).toHaveBeenCalledWith({ email: 'reyes@dept14.gov', password: 'hunter2' });
    expect(mockNavigate).toHaveBeenCalledWith({ to: '/create-department', replace: true });
  });

  it('Sign In goes straight to the app when the member already has a department', async () => {
    mockUseDepartment.mockReturnValue({
      department: { id: 'd1', name: 'Hamden Fire Rescue' },
      role: 'admin',
      createDepartment: vi.fn(),
      currentDepartmentId: () => 'd1',
    });
    const user = userEvent.setup();
    render(<AuthScreen />);
    await user.type(screen.getByLabelText('Email'), 'reyes@dept14.gov');
    await user.type(screen.getByLabelText('Password'), 'hunter2');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(mockReload).toHaveBeenCalled();
  });

  it('a rejected sign-in shows the reason inline and does not navigate', async () => {
    const user = userEvent.setup();
    mockSignIn.mockResolvedValue({ ok: false, reason: "That email and password don't match." });
    render(<AuthScreen />);
    await user.type(screen.getByLabelText('Email'), 'reyes@dept14.gov');
    await user.type(screen.getByLabelText('Password'), 'wrong');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText("That email and password don't match.")).toBeInTheDocument();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('Continue as guest opens Quick Find without touching the seam', async () => {
    const user = userEvent.setup();
    render(<AuthScreen />);
    await user.click(screen.getByRole('button', { name: 'Continue as guest' }));
    expect(mockNavigate).toHaveBeenCalledWith({ to: '/quickfind' });
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  it('the password reveal toggles masking', async () => {
    const user = userEvent.setup();
    render(<AuthScreen />);
    const pw = screen.getByLabelText('Password');
    expect(pw).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(pw).toHaveAttribute('type', 'text');
  });

  it('an email action without an email asks for it and sends nothing', async () => {
    const user = userEvent.setup();
    render(<AuthScreen />);
    for (const name of ['Email me a sign-in link', 'Forgot password?']) {
      await user.click(screen.getByRole('button', { name }));
      expect(screen.getByText('Enter your email first.')).toBeInTheDocument();
    }
    expect(screen.queryByText('Enter your password.')).not.toBeInTheDocument();
    expect(mockSendMagicLink).not.toHaveBeenCalled();
    expect(mockSendPasswordReset).not.toHaveBeenCalled();
  });

  it('"Email me a sign-in link" sends the link and shows a check-your-email confirmation', async () => {
    const user = userEvent.setup();
    render(<AuthScreen />);
    await user.type(screen.getByLabelText('Email'), 'reyes@dept14.gov');
    await user.click(screen.getByRole('button', { name: 'Email me a sign-in link' }));
    expect(mockSendMagicLink).toHaveBeenCalledWith('reyes@dept14.gov');
    expect(screen.getByText('Check your email')).toBeInTheDocument();
    expect(screen.getByText('reyes@dept14.gov')).toBeInTheDocument();
    // a way back to the form
    expect(screen.getByRole('button', { name: 'Use password instead' })).toBeInTheDocument();
  });

  it('"Forgot password?" sends a reset and shows the reset confirmation', async () => {
    const user = userEvent.setup();
    render(<AuthScreen />);
    await user.type(screen.getByLabelText('Email'), 'reyes@dept14.gov');
    await user.click(screen.getByRole('button', { name: 'Forgot password?' }));
    expect(mockSendPasswordReset).toHaveBeenCalledWith('reyes@dept14.gov');
    expect(screen.getByText(/password-reset link/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back to sign in' })).toBeInTheDocument();
  });

  it('a failed magic-link send shows the reason inline and stays on the form', async () => {
    mockSendMagicLink.mockResolvedValue({ ok: false, reason: 'Too many attempts — try again in a moment.' });
    const user = userEvent.setup();
    render(<AuthScreen />);
    await user.type(screen.getByLabelText('Email'), 'reyes@dept14.gov');
    await user.click(screen.getByRole('button', { name: 'Email me a sign-in link' }));
    expect(screen.getByText('Too many attempts — try again in a moment.')).toBeInTheDocument();
    expect(screen.queryByText('Check your email')).not.toBeInTheDocument();
  });

  it('opening from a magic-link completes the sign-in and forwards into the app', async () => {
    mockIsMagicLink.mockReturnValue(true);
    mockUseDepartment.mockReturnValue({
      department: { id: 'd1', name: 'Hamden Fire Rescue' },
      role: 'default',
      createDepartment: vi.fn(),
      currentDepartmentId: () => 'd1',
    });
    render(<AuthScreen />);
    // landing shows the "signing you in" view immediately
    expect(screen.getByText('Signing you in…')).toBeInTheDocument();
    await vi.waitFor(() => expect(mockCompleteMagicLink).toHaveBeenCalled());
    await vi.waitFor(() => expect(mockReload).toHaveBeenCalled());
  });

  it('a returning member (no dept at mount, re-discovered on completion) lands in the app, not setup', async () => {
    mockIsMagicLink.mockReturnValue(true);
    // department is null at mount (guest session row) but the store re-discovers
    // it during completion — currentDepartmentId reads the FRESH value, so the
    // route must be the app, not /create-department (the stale-closure bug).
    mockUseDepartment.mockReturnValue({
      department: null,
      role: null,
      createDepartment: vi.fn(),
      currentDepartmentId: () => 'd1',
    });
    render(<AuthScreen />);
    await vi.waitFor(() => expect(mockReload).toHaveBeenCalled());
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('a failed magic-link landing drops back to the form with the reason', async () => {
    mockIsMagicLink.mockReturnValue(true);
    mockCompleteMagicLink.mockResolvedValue({
      ok: false,
      reason: 'Open the link on the same device you requested it from.',
    });
    render(<AuthScreen />);
    await vi.waitFor(() =>
      expect(
        screen.getByText('Open the link on the same device you requested it from.'),
      ).toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
  });
});
