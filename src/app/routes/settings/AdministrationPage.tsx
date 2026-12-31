import { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Button, Modal } from '@ui/primitives';
import { useDepartment, usePermissions, useAuditAccess, useCustomTitles } from '@ui/hooks';
import { AddCustomTitleModal } from '@ui/command/AddCustomTitleModal';
import { ChecklistEditor } from '@ui/settings/ChecklistEditor';
import { kindLabel } from '@core/org';
import { SettingsGroup, SettingsRow, SettingsNote, SettingsPageTitle } from './SettingsRows';

/**
 * Administration — the department's back-office editors (50-settings.md §Administration
 * + §Department config), composed per craft.md Stage 1b: gateways and actions are
 * quiet card rows; the page's one gold element is the Add-custom-title row. Each
 * block keeps its own gate (the page is only in the nav when the viewer holds one
 * of these entitlements). The after-action email policy has no row until the app can send
 * the email (#495); the stored preference stays.
 */
export function AdministrationPage() {
  const { department } = useDepartment();
  const perms = usePermissions();
  const audit = useAuditAccess();
  const { titles: customTitles, add: addCustomTitle, remove: removeCustomTitle } = useCustomTitles();
  const navigate = useNavigate();
  const [addTitleOpen, setAddTitleOpen] = useState(false);
  const [removing, setRemoving] = useState<{ id: string; title: string } | null>(null);
  // Its own flag: the Modal fades out after the close, and must keep the name on show.
  const [asking, setAsking] = useState(false);

  const ask = (title: { id: string; title: string }) => {
    setRemoving(title);
    setAsking(true);
  };

  const confirmRemove = () => {
    if (asking && removing) void removeCustomTitle(removing.id);
    setAsking(false);
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <SettingsPageTitle>Administration</SettingsPageTitle>
        <p className="fs-set-pagesub">Manage your department and review the incident record.</p>
      </div>

      {(perms.manageUsers || !!department) && (
        <SettingsGroup label="Department">
          {perms.manageUsers && (
            <SettingsRow
              label="Users & roles"
              description="Invite members, set what each role can do"
              onPress={() => navigate({ to: '/settings/administration/users' })}
            />
          )}
          {/* #429 — the gateway honors BOTH entitlement axes: the Incident view
              (IC/Operations, an ICS position) and the Administrative view
              (manageUsers). Pre-#429 it gated on canIncident alone, locking
              entitled admins out of the governance trail on phone. */}
          <SettingsRow
            label="Audit log"
            description={
              audit.canIncident || audit.canAdministrative
                ? 'Incident and governance record'
                : 'Requires Incident Commander or Operations assignment in an active operation, or user-management permission'
            }
            disabled={!(audit.canIncident || audit.canAdministrative)}
            onPress={() => navigate({ to: '/settings/administration/audit-log' })}
          />
        </SettingsGroup>
      )}

      {perms.manageSettings && (
        <SettingsGroup
          label="Custom ICS titles"
          description="Roles your department adds to the built-in ICS catalog. Strike Teams and Task Forces carry a member composition that auto-fills when placed."
        >
          {customTitles.length === 0 ? (
            <SettingsNote>None yet — your department&rsquo;s roles use the built-in ICS catalog.</SettingsNote>
          ) : (
            customTitles.map((t) => (
              <SettingsRow
                key={t.id}
                label={t.title}
                description={
                  kindLabel(t.kind) +
                  (t.members && t.members.length ? ` · ${t.members.map((m) => `${m.count} ${m.type}`).join(', ')}` : '')
                }
                trailing={
                  <Button variant="tertiary" size="standard" destructive onPress={() => ask(t)}>
                    Remove
                  </Button>
                }
              />
            ))
          )}
          <SettingsRow accent label="Add custom title" trailing={null} onPress={() => setAddTitleOpen(true)} />
        </SettingsGroup>
      )}

      {department && perms.manageSettings && <ChecklistEditor />}

      <AddCustomTitleModal open={addTitleOpen} onClose={() => setAddTitleOpen(false)} onAdd={addCustomTitle} />

      <Modal
        open={asking}
        onClose={() => setAsking(false)}
        title={`Remove ${removing?.title}?`}
        variant="destructive"
        footer={
          <>
            <Button variant="secondary" onPress={() => setAsking(false)}>
              <span data-modal-cancel>Cancel</span>
            </Button>
            <Button variant="primary" destructive onPress={confirmRemove}>
              Remove title
            </Button>
          </>
        }
      >
        <p>
          It goes off your department&rsquo;s title list for everyone. Positions already on an org
          chart keep the title.
        </p>
      </Modal>
    </div>
  );
}
