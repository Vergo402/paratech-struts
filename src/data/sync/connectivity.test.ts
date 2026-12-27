import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { createConnectivity } from './connectivity';

// Reconnect/disconnect detection — updates the reactive online flag (setOnline) and,
// on 'online', kicks the injected onOnline (flush + join-retry in prod). window access
// + the online getter are injected so the test stays window-free.

describe('connectivity — online/offline tracking + reconnect action', () => {
  function harness(initialOnline = true) {
    const onOnline = vi.fn();
    const setOnline = vi.fn();
    const handlers: Record<string, () => void> = {};
    const add = vi.fn((t: 'online' | 'offline', fn: () => void) => void (handlers[t] = fn));
    const remove = vi.fn();
    const c = createConnectivity({
      onOnline,
      setOnline,
      isOnline: () => initialOnline,
      addListener: add,
      removeListener: remove,
    });
    return { c, onOnline, setOnline, handlers, add, remove };
  }

  it('seeds the online flag on start and wires both online + offline listeners', () => {
    const { c, setOnline, add } = harness(false);
    c.start();
    expect(setOnline).toHaveBeenCalledWith(false); // seeded from isOnline()
    expect(add).toHaveBeenCalledWith('online', expect.any(Function));
    expect(add).toHaveBeenCalledWith('offline', expect.any(Function));
  });

  it('online event sets online=true and fires onOnline; offline sets online=false only', () => {
    const { c, onOnline, setOnline, handlers } = harness(true);
    c.start();
    setOnline.mockClear();

    handlers['offline']!();
    expect(setOnline).toHaveBeenLastCalledWith(false);
    expect(onOnline).not.toHaveBeenCalled();

    handlers['online']!();
    expect(setOnline).toHaveBeenLastCalledWith(true);
    expect(onOnline).toHaveBeenCalledTimes(1);
  });

  it('start() is idempotent and stop() detaches both listeners', () => {
    const { c, add, remove } = harness();
    c.start();
    c.start();
    expect(add).toHaveBeenCalledTimes(2); // online + offline, once each
    c.stop();
    expect(remove).toHaveBeenCalledWith('online', expect.any(Function));
    expect(remove).toHaveBeenCalledWith('offline', expect.any(Function));
  });
});

describe('connectivity — offlineSince (when other crews\' updates stopped)', () => {
  const T0 = 1_800_000_000_000;
  let net = true;
  const boot = () => {
    const setOfflineSince = vi.fn();
    const handlers: Record<string, () => void> = {};
    const c = createConnectivity({
      onOnline: () => {},
      setOnline: () => {},
      setOfflineSince,
      isOnline: () => net,
      addListener: (t, fn) => void (handlers[t] = fn),
      removeListener: () => {},
    });
    c.start();
    return { c, setOfflineSince, handlers };
  };
  beforeEach(() => {
    const mem = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v) });
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    net = true;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('reports the last online beat, then clears on reconnect', () => {
    const { c, setOfflineSince, handlers } = boot();
    vi.advanceTimersByTime(60_000);
    net = false;
    handlers['offline']!();
    expect(setOfflineSince).toHaveBeenLastCalledWith(T0 + 60_000);
    net = true;
    handlers['online']!();
    expect(setOfflineSince).toHaveBeenLastCalledWith(null);
    c.stop();
  });

  it('a tablet that slept reports when it fell asleep, not when it woke', () => {
    const { c, setOfflineSince, handlers } = boot();
    vi.setSystemTime(T0 + 30 * 60_000); // asleep: the clock moves, no beat runs
    net = false;
    handlers['offline']!();
    expect(setOfflineSince).toHaveBeenLastCalledWith(T0);
    c.stop();
  });

  it('the overdue beat on wake does not make an old board look fresh', () => {
    const { c, setOfflineSince, handlers } = boot();
    vi.setSystemTime(T0 + 30 * 60_000);
    vi.advanceTimersByTime(15_000); // one beat runs; the browser still says "online"
    net = false;
    handlers['offline']!();
    expect(setOfflineSince).toHaveBeenLastCalledWith(T0);
    c.stop();
  });

  it('stamps again on the beat after a wake that is really online', () => {
    const { c, setOfflineSince, handlers } = boot();
    vi.setSystemTime(T0 + 30 * 60_000);
    vi.advanceTimersByTime(30_000);
    net = false;
    handlers['offline']!();
    expect(setOfflineSince).toHaveBeenLastCalledWith(T0 + 30 * 60_000 + 30_000);
    c.stop();
  });

  it('closed and reopened offline: keeps the stored time; no record gives null', () => {
    boot().c.stop();
    net = false;
    vi.setSystemTime(T0 + 3_600_000);
    const again = boot();
    expect(again.setOfflineSince).toHaveBeenLastCalledWith(T0);
    again.c.stop();
    vi.stubGlobal('localStorage', undefined);
    const fresh = boot();
    expect(fresh.setOfflineSince).toHaveBeenLastCalledWith(null);
    fresh.c.stop();
  });
});
