import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { Button, TextField } from '@ui/primitives';
import { useSession, useDepartment } from '@ui/hooks';
import { reloadIntoActiveBucket } from '@ui/dept/switchBucket';
import { useExits } from '@ui/dept/useExits';

/**
 * AuthScreen — the pre-shell sign-in route (workflow 06, 70-login-register.md).
 * Guest-first: only ever reached forward, never a cold-open wall (ADR-015);
 * Continue as guest is always a first-class exit.
 *
 * Sign-in only. Self sign-up is CLOSED (ADR-025 addendum 2026-10-26): accounts
 * are provisioned by a department Admin (#439) or the Firebase console, and the
 * project-level `disabledUserSignup` switch rejects any client-side create —
 * so no Create Account mode is offered here.
 *
 * Three views share the one screen:
 *  · form        — sign in (+ the two email actions)
 *  · sent        — a calm "check your email" confirmation after a link/reset send
 *  · completing  — "Signing you in…" while an opened magic-link finishes
 *
 * Magic-link + password reset ride Firebase's BUILT-IN email (accountService);
 * errors are inline + aria-live, never an alert() (Principle 3).
 */
export function AuthScreen() {
  const navigate = useNavigate();
  const router = useRouter();
  const { home, back } = useExits();
  const { signIn, sendMagicLink, isMagicLink, completeMagicLink, sendPasswordReset } = useSession();
  const { currentDepartmentId } = useDepartment();
  const landedRef = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  // Shown only after a tap or Enter, never while the person types (A3-8).
  const [missing, setMissing] = useState<{ email?: string; password?: string }>({});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<{ kind: 'magic' | 'reset'; email: string } | null>(null);
  const [completing, setCompleting] = useState(false);

  // Magic-link landing — opened from the email link, this URL carries the sign-in
  // code. Detect + finish it once; success drops into the app (or dept setup),
  // failure falls back to the form with a calm inline reason. The ref latch makes
  // it idempotent against StrictMode's double-invoke (the link is single-use — a
  // second consume would reject and clobber the success).
  useEffect(() => {
    if (landedRef.current) return;
    const href = window.location.href;
    if (!isMagicLink(href)) return;
    landedRef.current = true;
    setCompleting(true);
    void completeMagicLink(href).then((result) => {
      if (result.ok) {
        // Scrub the single-use oobCode from the URL/back-stack before leaving.
        window.history.replaceState(null, '', '/auth');
        afterAuth();
      } else {
        setCompleting(false);
        setError(result.reason);
      }
    });
    // Mount-only: the link is read once; the deps are stable singleton methods.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Read the department FRESH at navigation time — setMember re-discovers it
  // synchronously after auth, but the subscribed value is the stale mount-time one.
  // A returning member WITH a department must REBOOT onto that department's bucket
  // (only boot/activateBucket selects it) — a client-side navigate would leave the
  // app on the active guest bucket while the UI shows their department, so writes
  // land in the wrong (guest) cache. The no-department case client-navigates to dept
  // setup, which reloads on create/join. Mirrors the create/join/sign-out switch
  // sites (ui/dept/switchBucket).
  const afterAuth = () => {
    if (currentDepartmentId()) reloadIntoActiveBucket();
    else {
      // replace: Back must not return a signed-in person to the sign-in form.
      const joinCode = router.history.location.state.joinCode;
      if (joinCode) void navigate({ to: '/join-department', replace: true, state: { joinCode } });
      else void navigate({ to: '/create-department', replace: true });
    }
  };

  // Name what is missing and put the cursor there. True = nothing is missing.
  function ready(needPassword: boolean): boolean {
    const next: typeof missing = {};
    if (email.trim() === '') next.email = 'Enter your email first.';
    if (needPassword && password === '') next.password = 'Enter your password.';
    setMissing(next);
    const field = next.email ? 'email' : next.password ? 'current-password' : null;
    if (field) formRef.current?.querySelector<HTMLInputElement>(`[autocomplete="${field}"]`)?.focus();
    return field === null;
  }

  async function submit() {
    if (busy) return; // Enter does not pass through Button's own double-tap guard
    setError(null);
    if (!ready(true)) return;
    setBusy(true);
    const result = await signIn({ email, password });
    setBusy(false);
    if (!result.ok) {
      setError(result.reason);
      return;
    }
    afterAuth();
  }

  async function emailMagicLink() {
    if (busy) return;
    setError(null);
    if (!ready(false)) return;
    setBusy(true);
    const result = await sendMagicLink(email);
    setBusy(false);
    if (!result.ok) {
      setError(result.reason);
      return;
    }
    setSent({ kind: 'magic', email: email.trim() });
  }

  async function emailReset() {
    if (busy) return;
    setError(null);
    if (!ready(false)) return;
    setBusy(true);
    const result = await sendPasswordReset(email);
    setBusy(false);
    if (!result.ok) {
      setError(result.reason);
      return;
    }
    setSent({ kind: 'reset', email: email.trim() });
  }

  // Every view shares the chrome-free header + the centered narrow column.
  const shell = (children: ReactNode) => (
    <div
      className="flex flex-col gap-6 p-5"
      style={{ minHeight: '100dvh', background: 'var(--surface-bg)' }}
    >
      <header className="flex items-center gap-3">
        <Button variant="tertiary" size="standard" onPress={back}>
          Back
        </Button>
        <span className="fs-header-brand" style={{ font: 'var(--type-headline-1)' }}>
          Field<b>Shore</b>
        </span>
      </header>
      {/* auto margins center the card mid-viewport; collapses to natural flow (scroll) when taller */}
      <form
        ref={formRef}
        noValidate
        className="fs-account-form mx-auto flex w-full flex-col gap-5"
        style={{ width: '100%', maxWidth: 568, margin: 'auto' }}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {children}
      </form>
    </div>
  );

  if (completing) {
    return shell(
      <div className="flex flex-col gap-3" role="status" aria-live="polite">
        <h1 style={{ font: 'var(--type-headline-1)' }}>Signing you in…</h1>
        <p className="text-ink-tertiary" style={{ font: 'var(--type-body-lg)' }}>
          Finishing your sign-in link.
        </p>
      </div>,
    );
  }

  if (sent) {
    const isMagic = sent.kind === 'magic';
    return shell(
      <div className="flex flex-col gap-4">
        {/* role=status so a screen reader announces the view swap to the
            confirmation (the heading isn't a focus target, so without this the
            change is silent — matching the completing view's pattern). */}
        <div role="status" aria-live="polite" className="flex flex-col gap-4">
          <h1 style={{ font: 'var(--type-headline-1)' }}>Check your email</h1>
          <p className="text-ink-tertiary" style={{ font: 'var(--type-body-lg)' }}>
            {isMagic ? (
              <>
                We sent a sign-in link to <strong>{sent.email}</strong>. Open it on this device to
                finish signing in.
              </>
            ) : (
              <>
                We sent a password-reset link to <strong>{sent.email}</strong>. Follow it to set a
                new password.
              </>
            )}
          </p>
        </div>
        <p className="fs-field-msg fs-field-msg--error" aria-live="polite">
          {error}
        </p>
        {isMagic && (
          <Button variant="secondary" fullWidth disabled={busy} onPress={emailMagicLink}>
            {busy ? 'Sending…' : 'Resend link'}
          </Button>
        )}
        <Button
          variant="tertiary"
          fullWidth
          onPress={() => {
            setSent(null);
            setError(null);
          }}
        >
          {isMagic ? 'Use password instead' : 'Back to sign in'}
        </Button>
      </div>,
    );
  }

  return shell(
    <>
      <h1 style={{ font: 'var(--type-headline-1)' }}>Sign in</h1>
      <TextField
        label="Email"
        value={email}
        onChange={(v) => {
          setEmail(v);
          setMissing((m) => ({ ...m, email: undefined }));
        }}
        placeholder="reyes@dept14.gov"
        inputMode="email"
        autoComplete="email"
        error={missing.email}
      />
      <TextField
        label="Password"
        value={password}
        onChange={(v) => {
          setPassword(v);
          setMissing((m) => ({ ...m, password: undefined }));
        }}
        type="password"
        autoComplete="current-password"
        error={missing.password}
      />

      {/* Live region present so a post-submit failure is announced (Principle 9). */}
      <p className="fs-field-msg fs-field-msg--error" aria-live="polite">
        {error}
      </p>

      <Button
        variant="primary"
        fullWidth
        disabled={busy}
        onPress={submit}
      >
        {busy ? 'Signing in…' : 'Sign in'}
      </Button>
      {/* Button is always type="button", so Enter needs a real submit control. */}
      <button type="submit" hidden />

      <div className="flex flex-col">
        <Button variant="tertiary" size="standard" fullWidth onPress={emailReset}>
          Forgot password?
        </Button>
        <Button variant="tertiary" size="standard" fullWidth onPress={emailMagicLink}>
          Email me a sign-in link
        </Button>
      </div>

      <Button variant="secondary" fullWidth onPress={home}>
        Continue as guest
      </Button>

      {/* Sign-up is closed — the only way to a login is the department Admin
          (#439). Said here, where a new member looks after Sign In fails. */}
      <p
        className="text-ink-tertiary"
        style={{ font: 'var(--type-caption)', textAlign: 'center' }}
      >
        Need a login? Ask your department Admin.
      </p>

      {/* Way back to the public welcome page for the not-yet-signed-in (2026-07-13).
          A plain <a> — welcome.html is its own entry, not a router route. */}
      <p
        className="text-ink-tertiary"
        style={{ font: 'var(--type-caption)', textAlign: 'center' }}
      >
        New here?{' '}
        <a
          href="/welcome.html"
          style={{ color: 'var(--accent)', textDecoration: 'underline', textUnderlineOffset: 2 }}
        >
          See what FieldShore does
        </a>
      </p>
    </>,
  );
}
