import { useState } from 'react';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { Badge, Button, Sheet, TextField } from '@ui/primitives';
import { useDepartment, useSession } from '@ui/hooks';
import { QrScannerSheet } from './QrScannerSheet';
import { reloadIntoActiveBucket } from './switchBucket';
import { useExits } from './useExits';

/**
 * JoinDepartmentScreen — the pre-shell "join an existing department" route
 * (workflow #232 / 72-invite-code.md). Scan the dept QR (primary, ADR-022) or
 * type/paste the human-readable code, tap Join, and land as a Default-role
 * member. Reached forward (after sign-in with no department, or Settings → Join),
 * never a cold-open wall (ADR-015) — Continue as guest is always a first-class
 * exit until the join commits. Composes existing primitives + the QR scanner
 * sheet; no new primitive. joinByCode is local-first and maps every failure to a
 * calm inline message (Principle 3) — never an alert().
 */
// A loose completeness gate so Join enables only once a plausible code is present
// (spec: disabled until well-formed). The authoritative format + validity check is
// the service's job — this just avoids enabling the button on an empty field.
function looksComplete(raw: string): boolean {
  return raw.replace(/[^a-z0-9]/gi, '').length >= 8;
}

export function JoinDepartmentScreen() {
  const navigate = useNavigate();
  const router = useRouter();
  const { home, back } = useExits();
  const { joinByCode } = useDepartment();
  const { identity } = useSession();
  const [code, setCode] = useState(() => router.history.location.state.joinCode ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [joined, setJoined] = useState<{ name: string; role: string } | null>(null);
  const [queued, setQueued] = useState(false); // offline: held, will auto-complete on reconnect

  const [needsSignIn, setNeedsSignIn] = useState(false);

  // One gold button at a time (A3-27): Scan until a full code is typed, then Join.
  const complete = looksComplete(code);

  async function submit(codeOverride?: string) {
    if (busy) return; // a scan can fire while a tapped Join is in flight — one at a time
    const value = codeOverride ?? code;
    setError(null);
    if (identity.kind !== 'member') {
      setNeedsSignIn(true);
      return;
    }
    setBusy(true);
    const result = await joinByCode(value);
    setBusy(false);
    if (!result.ok) {
      // Offline → the intent is held; show the calm "will join on reconnect" state, not an error.
      if (result.queued) setQueued(true);
      else setError(result.reason);
      return;
    }
    setJoined({ name: result.department.name, role: result.department.role });
  }

  function onScanned(text: string) {
    setScanOpen(false);
    setCode(text);
    void submit(text);
  }

  async function paste() {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setCode(text);
    } catch {
      /* clipboard denied/unavailable — the field stays typeable */
    }
  }

  // Keep the code on THIS history entry, so Back and a finished sign-in both find it.
  // flush: the router would merge an unflushed replace into the push.
  function signInFirst() {
    const { href, state } = router.history.location;
    router.history.replace(href, { ...state, joinCode: code });
    router.history.flush();
    void navigate({ to: '/auth', state: { joinCode: code } });
  }

  function enterApp() {
    // Switch onto the joined department's bucket, deferred to this tap so the
    // confirmation Sheet renders first (see ui/dept/switchBucket).
    reloadIntoActiveBucket();
  }

  return (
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

      <div className="fs-account-form mx-auto flex w-full flex-col gap-5" style={{ maxWidth: 568 }}>
        <h1 style={{ font: 'var(--type-headline-1)' }}>Join department</h1>

        <div className="flex flex-col gap-3">
          <span className="fs-field-label">Invite code</span>
          <Button
            variant={complete || needsSignIn ? 'secondary' : 'primary'}
            fullWidth
            onPress={() => setScanOpen(true)}
          >
            Scan QR code
          </Button>

          {/* or-divider */}
          <div className="flex items-center gap-3" aria-hidden="true">
            <span style={{ flex: 1, height: 1, background: 'var(--surface-stroke)' }} />
            <span className="text-ink-tertiary" style={{ font: 'var(--type-caption)' }}>
              or
            </span>
            <span style={{ flex: 1, height: 1, background: 'var(--surface-stroke)' }} />
          </div>

          <div className="flex items-start gap-2">
            <div className="flex-1">
              <TextField
                label="Enter it by hand"
                value={code}
                onChange={(v) => {
                  setCode(v);
                  setError(null);
                  setNeedsSignIn(false);
                }}
                placeholder="HAMD-4F2K"
                error={needsSignIn ? 'You need to sign in before you can join.' : (error ?? undefined)}
                autoComplete="off"
              />
            </div>
            <div className="fs-account-paste">
              <Button variant="secondary" onPress={paste}>
                Paste
              </Button>
            </div>
          </div>
          {needsSignIn && (
            <Button
              variant="primary"
              fullWidth
              onPress={signInFirst}
            >
              Sign in
            </Button>
          )}
        </div>

        <p className="text-ink-tertiary" style={{ font: 'var(--type-caption)' }}>
          Ask your department Admin for a code if you don&rsquo;t have one.
        </p>

        <Button
          variant={needsSignIn ? 'secondary' : 'primary'}
          fullWidth
          disabled={!complete || busy}
          disabledReason={complete ? undefined : 'Enter your invite code'}
          onPress={() => submit()}
        >
          {busy ? 'Joining…' : 'Join department'}
        </Button>

        <Button variant="tertiary" fullWidth onPress={home}>
          Continue as guest
        </Button>
      </div>

      <QrScannerSheet open={scanOpen} onClose={() => setScanOpen(false)} onDetect={onScanned} />

      <Sheet open={queued} onClose={home} title="You're offline">
        <div className="flex flex-col gap-5">
          <p style={{ font: 'var(--type-body-lg)' }}>We&rsquo;ll finish joining automatically when you reconnect.</p>
          <p className="text-ink-tertiary" style={{ font: 'var(--type-body)' }}>
            Keep working — your invite code is saved on this device, and you&rsquo;ll land in the
            department once it joins.
          </p>
          <Button variant="primary" fullWidth onPress={home}>
            Got it
          </Button>
        </div>
      </Sheet>

      <Sheet
        open={joined !== null}
        onClose={enterApp}
        title={joined ? `Joined ${joined.name}` : ''}
      >
        {joined && (
          <div className="flex flex-col gap-5">
            <p className="flex items-center gap-2" style={{ font: 'var(--type-body-lg)' }}>
              Your role <Badge variant="label">{joined.role === 'admin' ? 'Admin' : 'Default'}</Badge>
            </p>
            <p className="text-ink-tertiary" style={{ font: 'var(--type-body)' }}>
              You can read everything and run field work. Your Admin can change your role anytime.
            </p>
            <Button variant="primary" fullWidth onPress={enterApp}>
              Continue
            </Button>
          </div>
        )}
      </Sheet>
    </div>
  );
}
