import { useState } from 'react';
import { Button } from '@ui/primitives';
import { QrImage } from './QrImage';

/**
 * InviteCrew — how an Admin brings the crew in. Sign-up is closed, so a login comes first
 * (Add member) and the invite code helps only a person who already has one.
 */
export function InviteCrew({
  code,
  onAddMember,
}: {
  code: string | null;
  /** Omit for a viewer who cannot manage users. */
  onAddMember?: () => void;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      /* clipboard unavailable — the code is shown for manual copy */
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {onAddMember && (
        <div className="flex flex-col gap-3">
          <p className="text-ink-tertiary" style={{ font: 'var(--type-body-lg)' }}>
            Add each person first. This makes their login.
          </p>
          <Button variant="primary" fullWidth onPress={onAddMember}>
            Add member
          </Button>
        </div>
      )}
      {code && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-col gap-1">
            <span className="fs-field-label">Invite code</span>
            <span className="text-ink-tertiary" style={{ font: 'var(--type-body)' }}>
              Only for a person who already has a login. They scan this or type the code.
            </span>
          </div>
          <QrImage value={code} />
          <div className="flex items-center gap-3">
            <strong style={{ font: 'var(--type-headline-2)', letterSpacing: '0.1em' }}>{code}</strong>
            <Button variant="secondary" size="standard" onPress={copy}>
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
