import { useNavigate } from '@tanstack/react-router';
import { Badge, Button } from '@ui/primitives';
import { usePermissions, useSession, useDepartment } from '@ui/hooks';
import { InviteCrew } from '@ui/dept';
import { SettingsPageTitle } from './SettingsRows';

/** Department — connection, the device's back-office role, and the crew invite
 *  (50-settings.md §Department). A guest gets the forward "sign in to join" path. */
export function DepartmentPage() {
  const { identity } = useSession();
  const { department, role, inviteCode } = useDepartment();
  const navigate = useNavigate();
  const perms = usePermissions();

  return (
    <div className="flex flex-col gap-6">
      <SettingsPageTitle>Department</SettingsPageTitle>
      {identity.kind !== 'member' ? (
        <section className="flex flex-col gap-3">
          <p className="text-ink-tertiary" style={{ font: 'var(--type-body-lg)' }}>
            Sign in to create or join a department and sync with your crew.
          </p>
          <Button variant="primary" onPress={() => navigate({ to: '/auth' })}>
            Sign in
          </Button>
        </section>
      ) : department ? (
        <section className="flex flex-col gap-3">
          <p className="flex items-center gap-2" style={{ font: 'var(--type-body-lg)' }}>
            <strong>{department.name}</strong>
            {role === 'admin' && <Badge variant="label">Admin</Badge>}
          </p>
          <InviteCrew
            code={inviteCode}
            onAddMember={perms.manageUsers ? () => void navigate({ to: '/settings/administration/users' }) : undefined}
          />
        </section>
      ) : (
        <section className="flex flex-col gap-3">
          <p className="text-ink-tertiary" style={{ font: 'var(--type-body-lg)' }}>
            You&rsquo;re not part of a department yet.
          </p>
          <Button variant="primary" onPress={() => navigate({ to: '/create-department' })}>
            Create new department
          </Button>
          <Button variant="secondary" onPress={() => navigate({ to: '/join-department' })}>
            Join existing department
          </Button>
        </section>
      )}
    </div>
  );
}
