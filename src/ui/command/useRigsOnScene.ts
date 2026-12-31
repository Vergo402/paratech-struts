import { useMemo } from 'react';
import type { OrgResourceRef } from '@core/schema';
import { positionForResource } from '@core/org';
import { deployedRigs } from '@core/shorepoint';
import { useApparatus, useOrg, useShorePoints } from '@ui/hooks';

export interface RigOnScene {
  resource: OrgResourceRef;
  /** Its org-chart position, else "Equipment in use" while its struts stand, else null. */
  at: string | null;
}

/**
 * The rigs working the active operation — the ONE rule behind the rail's count, its roster
 * and the Transfer Command list (#582 A2-6), so the three cannot disagree. The app has no
 * on-scene telemetry (R6, 2026-08-17), so a rig counts only on evidence: it is on the org
 * chart, a live shore point names it, or its equipment is deployed and not yet returned.
 * Idle department rigs never appear. Org-chart rigs come first, in chart order.
 */
export function useRigsOnScene(): RigOnScene[] {
  const positions = useOrg();
  const shorePoints = useShorePoints();
  const { roster } = useApparatus();
  return useMemo(() => {
    const rigs = new Map<string, OrgResourceRef>();
    for (const p of Object.values(positions)) {
      for (const r of p.assignedResources) if (r.ref === 'apparatus' && !rigs.has(r.value)) rigs.set(r.value, r);
    }
    // Shore points and deployed equipment carry the rig's NAME, the org chart its id.
    const byName = new Map(roster.map((app) => [app.name, app]));
    const inUse = new Set<string>();
    for (const sp of shorePoints) {
      if (sp.deletedAt != null) continue;
      const deployed = sp.status === 'returned' ? [] : deployedRigs(sp);
      for (const name of deployed) inUse.add(name);
      for (const name of [sp.assignedResource, ...deployed]) {
        const app = name ? byName.get(name) : undefined;
        if (app && !rigs.has(app.id)) rigs.set(app.id, { ref: 'apparatus', value: app.id, label: app.name });
      }
    }
    return [...rigs.values()].map((resource) => ({
      resource,
      at: positionForResource(positions, resource)?.title ?? (inUse.has(resource.label) ? 'Equipment in use' : null),
    }));
  }, [positions, shorePoints, roster]);
}
