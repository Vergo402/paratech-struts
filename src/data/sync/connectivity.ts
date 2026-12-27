import { syncService } from './syncService';
import { syncStatusStore } from './syncStatus';

// data/sync — online/offline detection (cloud-sync Increment 2, extended in Increment 4).
// Tracks a reactive online flag for the sync banner (syncStatusStore) AND, on reconnect,
// kicks the best-effort work that was waiting on a connection: flush queued events, and
// auto-complete a queued department join (Increment 4). Factory + singleton mirror the
// other sync seams; window access + the online getter are injected so unit tests stay
// window-free. Both 'online' and 'offline' are wired (Increment 2 only watched 'online').

// "Offline since" needs the last moment we were ONLINE, not the moment the 'offline' event
// fires: a tablet asleep since 21:20 fires it on wake at 21:50, and one reopened offline
// never fires it. So stamp the time while online and read the stamp back. Persisted, so
// it survives closing the app; at most one beat old, which errs toward an older board.
export const LAST_ONLINE_KEY = 'fieldshore_last_online';
const BEAT_MS = 15_000;
// A longer gap between beats means the device slept. (Browsers slow a hidden tab to one
// beat a minute, so the limit sits above that.)
const SLEPT_MS = 120_000;

function readLastOnline(): number | null {
  try {
    return Number(localStorage.getItem(LAST_ONLINE_KEY)) || null;
  } catch {
    return null; // storage blocked → the banner just omits the time
  }
}
function writeLastOnline(at: number): void {
  try {
    localStorage.setItem(LAST_ONLINE_KEY, String(at));
  } catch {
    // storage blocked → in-memory stamp still covers this session
  }
}

export interface Connectivity {
  start(): void;
  stop(): void;
}

export function createConnectivity(deps: {
  onOnline: () => void;
  onOffline?: () => void;
  setOnline?: (online: boolean) => void;
  setOfflineSince?: (at: number | null) => void;
  isOnline?: () => boolean;
  addListener?: (type: 'online' | 'offline', fn: () => void) => void;
  removeListener?: (type: 'online' | 'offline', fn: () => void) => void;
}): Connectivity {
  const add = deps.addListener ?? ((t, fn) => window.addEventListener(t, fn));
  const remove = deps.removeListener ?? ((t, fn) => window.removeEventListener(t, fn));
  const setOnline = deps.setOnline ?? ((o) => syncStatusStore.setOnline(o));
  const isOnline = deps.isOnline ?? (() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const setOfflineSince = deps.setOfflineSince ?? ((at) => syncStatusStore.setOfflineSince(at));
  let lastOnline: number | null = null;
  let beat: ReturnType<typeof setInterval> | null = null;
  const stamp = () => {
    if (!isOnline()) return; // the 'offline' event is on its way; keep the last good stamp
    lastOnline = Date.now();
    writeLastOnline(lastOnline);
  };
  // On wake the overdue beat can run while the browser still reports "online". Skip that
  // one, or an old board would look fresh; the next beat stamps if we really are online.
  let lastBeat = 0;
  const onBeat = () => {
    const slept = Date.now() - lastBeat > SLEPT_MS;
    lastBeat = Date.now();
    if (!slept) stamp();
  };
  let onlineHandler: (() => void) | null = null;
  let offlineHandler: (() => void) | null = null;

  return {
    start() {
      if (onlineHandler) return; // idempotent
      lastOnline = readLastOnline();
      stamp();
      setOfflineSince(isOnline() ? null : lastOnline);
      setOnline(isOnline()); // seed the reactive flag at boot
      lastBeat = Date.now();
      beat = setInterval(onBeat, BEAT_MS);
      onlineHandler = () => {
        stamp();
        setOfflineSince(null);
        setOnline(true);
        deps.onOnline();
      };
      offlineHandler = () => {
        setOfflineSince(lastOnline);
        setOnline(false);
        deps.onOffline?.();
      };
      add('online', onlineHandler);
      add('offline', offlineHandler);
    },
    stop() {
      if (onlineHandler) remove('online', onlineHandler);
      if (offlineHandler) remove('offline', offlineHandler);
      if (beat) clearInterval(beat);
      beat = null;
      onlineHandler = null;
      offlineHandler = null;
    },
  };
}

/**
 * The app's singleton. On reconnect: (1) flush queued events; (2) retry a queued
 * department join and, if it completes, reload onto the new bucket (the established
 * switch mechanism, ui/dept/switchBucket = window.location.assign('/operations') —
 * inlined here to keep data/* from importing ui/*). departmentService is lazily
 * imported so this module stays firebase-free at load.
 */
export const connectivity = createConnectivity({
  onOnline: () => {
    void syncService.flush();
    void import('../dept/departmentService').then(async ({ departmentService }) => {
      // Re-push a created-offline dept's orgs node + invite code (#419). No reload
      // needed — the dept is already the active local bucket; only the cloud lagged.
      void departmentService.retryPendingDeptPush();
      const joined = await departmentService.retryPendingJoin();
      if (joined) window.location.assign('/operations');
    });
  },
});
