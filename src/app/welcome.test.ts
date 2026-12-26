// @vitest-environment jsdom
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { countAt, initFilm, wordAt } from './welcome-film';
import { pauseVideo, playVideo } from './welcome-video';
import { inchText, initTool, sizeOpening, toolText } from './welcome-tool';

const html = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), 'welcome.html'), 'utf8');
const parse = () => new DOMParser().parseFromString(html, 'text/html');

describe('welcome page numbers', () => {
  it('prints the engine result for the 54-inch 6x6 default', () => {
    const doc = parse();
    const text: Record<string, string> = toolText(54, '6x6');
    const outs = [...doc.querySelectorAll<HTMLElement>('[data-out]')];
    expect(outs.length).toBeGreaterThanOrEqual(12);
    for (const el of outs) expect([el.dataset.out, el.textContent]).toEqual([el.dataset.out, text[el.dataset.out ?? '']]);
    expect(doc.querySelector('[data-cut]')?.textContent).toBe(text.cut);
  });

  it('matches the known shore: 40⅛ strut, 12 fits, LS 304 at 22,000 lb, 41½ cut', () => {
    const r = sizeOpening(54, '6x6');
    expect([r.required, r.count, r.best?.strut.model, r.best?.capacity, r.cut]).toEqual([40.125, 12, 'LS 304', 22000, 41.5]);
  });

  it('finds a rated strut at every slider stop and flags full extension', () => {
    const flagged: string[] = [];
    for (const wood of ['4x4', '6x6'] as const) {
      for (let o = 48; o <= 120; o += 0.125) {
        const { best } = sizeOpening(o, wood);
        if (!best || best.unrated) throw new Error(`no rated strut at ${o} ${wood}`);
        if (toolText(o, wood).detail.includes('Fully extended')) flagged.push(`${o} ${wood}`);
      }
    }
    expect(flagged).toContain('63.875 6x6');
  });

  it('formats eighths', () => {
    expect([0, 0.125, 40.125, 54].map(inchText)).toEqual(['0″', '⅛″', '40⅛″', '54″']);
  });
});

describe('sizing tool', () => {
  beforeEach(() => {
    document.body.innerHTML = parse().body.innerHTML;
    initTool(document.querySelector<HTMLElement>('#size')!);
  });
  const out = (k: string) => document.querySelector(`[data-out="${k}"]`)?.textContent;

  it('recalculates on a wood change and an eighth step', () => {
    document.querySelector<HTMLButtonElement>('[data-wood="4x4"]')!.click();
    expect([out('required'), out('cut')]).toEqual(['44⅛″', '45½″']);
    document.querySelector<HTMLButtonElement>('[data-step="0.125"]')!.click();
    expect([out('opening'), out('cut')]).toEqual(['54⅛″', '45⅝″']);
  });
});

describe('welcome page media', () => {
  it('has every picture and clip that the page names', () => {
    const files = new Set(html.match(/\/media\/welcome\/[\w.-]+/g));
    expect(files.size).toBeGreaterThanOrEqual(15);
    const missing = [...files].filter((f) => !existsSync(resolve(dirname(fileURLToPath(import.meta.url)), `../../public${f}`)));
    expect(missing).toEqual([]);
  });
});

describe('strut film', () => {
  let scroll: (ratio: number) => void;
  let frame: () => void;
  let play: ReturnType<typeof vi.fn>;
  const start = (saveData: boolean) => {
    document.body.innerHTML = parse().body.innerHTML;
    const root = document.querySelector<HTMLElement>('.film')!;
    const video = root.querySelector('video')!;
    video.src = 'blob:film'; // already loaded; the load has its own tests below
    let paused = true;
    Object.defineProperty(video, 'paused', { get: () => paused });
    Object.defineProperty(video, 'currentTime', { value: 0, writable: true });
    play = vi.fn(() => {
      paused = false;
      video.dispatchEvent(new Event('play'));
      video.dispatchEvent(new Event('playing'));
      return Promise.resolve();
    });
    video.play = play as never;
    video.pause = () => {
      paused = true;
      video.dispatchEvent(new Event('pause'));
    };
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => ((frame = f), 1));
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: (e: { isIntersecting: boolean; intersectionRatio: number }[]) => void) {
          scroll = (r) => cb([{ isIntersecting: r > 0, intersectionRatio: r }]);
        }
        observe() {}
      },
    );
    initFilm(root, saveData);
    const real = (q: string) => root.querySelector(`.film-words li:not([aria-hidden])${q}`);
    return {
      root,
      button: root.querySelector<HTMLButtonElement>('.video-btn')!,
      at: (t: number) => {
        video.currentTime = t;
        frame();
        return [real('.on h3')?.textContent, real('.on .film-num')?.textContent];
      },
    };
  };
  afterEach(() => vi.unstubAllGlobals());

  it('plays on scroll with no tap, and the words follow the film', () => {
    const s = start(false);
    scroll(0.1);
    expect(play).not.toHaveBeenCalled(); // not far enough into view
    scroll(0.5);
    expect(s.button.ariaLabel).toBe('Pause video');
    expect([0.5, 2.3, 4.5, 9, 13, 21.5].map(s.at)).toEqual([
      ['Rescue 2 carries six LS 304', '6 of 6 on hand'],
      ['Rescue 2 carries six LS 304', '4 of 6 on hand'],
      ['Enter the opening', '54″'],
      ['Read the required strut length', '40⅛″'],
      ['Cut the wood post', '41½″'],
      ['Rescue 2 carries six LS 304', '6 of 6 on hand'], // the loop starts again on the same words
    ]);
  });

  it('stops off screen, and stays stopped after the visitor pauses', () => {
    const s = start(false);
    scroll(0.5);
    scroll(0);
    expect(s.button.ariaLabel).toBe('Play video');
    scroll(0.5);
    s.button.click();
    scroll(0);
    scroll(0.5);
    expect([s.button.ariaLabel, play.mock.calls.length]).toEqual(['Play video', 2]);
  });

  it('shows the picture and every word for Save-Data, until the visitor asks', () => {
    const s = start(true);
    scroll(1);
    expect([s.root.classList.contains('moving'), play.mock.calls.length]).toEqual([false, 0]);
    s.button.click();
    expect([s.root.classList.contains('moving'), play.mock.calls.length]).toEqual([true, 1]);
  });

  it('shows every word when the film cannot play, and does not try again on scroll', async () => {
    const s = start(false);
    play.mockImplementation(() => Promise.reject(new DOMException('', 'NotAllowedError')));
    scroll(0.5);
    await Promise.resolve();
    await Promise.resolve();
    scroll(0);
    scroll(0.5);
    expect([s.root.classList.contains('moving'), play.mock.calls.length]).toEqual([false, 1]);
    s.button.click();
    expect(play).toHaveBeenCalledTimes(2);
  });

  it('names the wood shore before the collar moves', () => {
    const s = start(false);
    scroll(0.5);
    expect(s.at(13.65)[0]).toBe('Record the wood shore first'); // the collar starts to back off at 13.7 s
  });

  it('prints the same strut and cut length as the engine', () => {
    const nums = [...parse().querySelectorAll('.film-num')].map((e) => e.textContent);
    const text = toolText(54, '6x6');
    expect(nums).toEqual(['6 of 6 on hand', text.opening, text.required, text.cut, '6 of 6 on hand']);
  });

  it('moves without a jump from one block to the next', () => {
    expect(wordAt(0, [0, 4], 10)).toEqual({ i: 0, e: 0 });
    expect(wordAt(3.999, [0, 4], 10).e).toBeCloseTo(1, 2);
    expect(wordAt(10, [0, 4], 10)).toEqual({ i: 1, e: 1 });
    expect([0, 1.7, 5].map((t) => countAt(t, '0:6 1.7:5 2.2:4'))).toEqual(['6', '5', '4']);
  });
});

describe('clip loading', () => {
  const setup = (ok = true) => {
    const v = document.createElement('video');
    v.src = '/media/welcome/film.mp4';
    v.play = vi.fn(() => Promise.resolve());
    v.pause = vi.fn();
    const fetched = vi.fn(() => Promise.resolve({ ok, status: ok ? 200 : 404, blob: () => Promise.resolve(new Blob()) }));
    vi.stubGlobal('fetch', fetched);
    URL.createObjectURL = () => 'blob:copy';
    return { v, fetched };
  };
  afterEach(() => vi.unstubAllGlobals());

  it('fetches the clip whole, one time, and plays the copy (iPhone Safari)', async () => {
    const { v, fetched } = setup();
    await Promise.all([playVideo(v), playVideo(v)]);
    await playVideo(v);
    expect([v.src, fetched.mock.calls.length]).toEqual(['blob:copy', 1]);
    expect(v.play).toHaveBeenCalledTimes(3);
  });

  it('does not start when the visitor scrolls away during the load', async () => {
    const { v } = setup();
    const p = playVideo(v);
    pauseVideo(v);
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
    expect(v.play).not.toHaveBeenCalled();
  });

  it('reports a missing clip, and leaves the video paused', async () => {
    const { v } = setup(false);
    await expect(playVideo(v)).rejects.toThrow('clip 404');
    expect(v.pause).toHaveBeenCalled();
  });
});
