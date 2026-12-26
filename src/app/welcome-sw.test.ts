import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const source = readFileSync(fileURLToPath(new URL('../../public/welcome-sw.js', import.meta.url)), 'utf8');

const page = (body: string, ok = true) => ({ body, ok });
const saved = page('saved');

/** Run the worker file against a fake network and one saved copy; returns the answer, or null if it left the request alone. */
function open(path: string, network: () => Promise<unknown>, copy: unknown = saved, mode = 'navigate') {
  let listener!: (event: unknown) => void;
  new Function('self', 'fetch', 'caches', 'Response', source)(
    { addEventListener: (_: string, fn: typeof listener) => (listener = fn) },
    network,
    { match: async () => copy },
    { error: () => 'error' },
  );
  let answer: Promise<unknown> | null = null;
  const stopImmediatePropagation = vi.fn();
  listener({
    request: { mode, url: 'https://fieldshore.test' + path },
    stopImmediatePropagation,
    respondWith: (p: Promise<unknown>) => (answer = p),
  });
  expect(stopImmediatePropagation).toHaveBeenCalledTimes(answer ? 1 : 0);
  return answer as Promise<unknown> | null;
}

describe('welcome page service worker rule', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('shows the new page when the network answers', async () => {
    const fresh = page('fresh');
    expect(await open('/welcome.html?v=2', async () => fresh)).toBe(fresh);
  });

  it('shows the saved copy with no signal or a server error', async () => {
    expect(await open('/welcome.html', () => Promise.reject(new Error('offline')))).toBe(saved);
    expect(await open('/welcome.html', async () => page('500', false))).toBe(saved);
  });

  it('shows the saved copy after 3 seconds of silence, not before', async () => {
    const seen = vi.fn();
    void open('/welcome.html', () => new Promise(() => {}))!.then(seen);
    await vi.advanceTimersByTimeAsync(2900);
    expect(seen).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(seen).toHaveBeenCalledWith(saved);
  });

  it('waits for a slow network when there is no saved copy', async () => {
    const fresh = page('fresh');
    const answer = open('/welcome.html', () => new Promise((r) => setTimeout(() => r(fresh), 8000)), null);
    await vi.advanceTimersByTimeAsync(8100);
    expect(await answer).toBe(fresh);
  });

  it('leaves the app and all other files to the offline-first copy', () => {
    const network = async () => page('fresh');
    expect(open('/', network)).toBeNull();
    expect(open('/operations', network)).toBeNull();
    expect(open('/welcome.html', network, saved, 'cors')).toBeNull();
  });
});
