// The strut film on the welcome page. The words beside it move up in time with the
// picture, and both loop while the film is on the screen.

import { pauseVideo, playVideo } from './welcome-video';

/** Block i sits in the middle of the window at cues[i]. `e` is how far the move to the next block is. */
export function wordAt(t: number, cues: number[], end: number): { i: number; e: number } {
  let i = cues.length - 1;
  while (i > 0 && t < cues[i]!) i--;
  const next = cues[i + 1] ?? end;
  const gap = next - cues[i]!;
  const part = (from: number) => Math.min(1, Math.max(0, (t - from) / (next - from)));
  // Slow while a block is read, quicker between two blocks, never still. The quick part takes
  // 3.8 s at most, so the words of a long scene (the saw) stay in the middle.
  const q = part(next - Math.min(gap, 3.8));
  return { i, e: 0.35 * part(cues[i]!) + 0.65 * q * q * q * (q * (6 * q - 15) + 10) };
}

/** `steps` is "second:value" pairs, such as "0:6 1.7:5". */
export const countAt = (t: number, steps: string) =>
  steps
    .split(' ')
    .map((s) => s.split(':'))
    .filter(([from]) => t >= Number(from))
    .at(-1)?.[1] ?? '';

/**
 * `saveData`: the picture and the full list of words stay, and the film plays only on request.
 * Reduce Motion does not stop the film (Alex, 2026-12-26). The pause button is the way
 * to stop the motion, so do not remove it.
 */
export function initFilm(root: HTMLElement, saveData: boolean) {
  const video = root.querySelector<HTMLVideoElement>('video')!;
  const button = root.querySelector<HTMLButtonElement>('.video-btn')!;
  const view = root.querySelector<HTMLElement>('.film-words')!;
  const list = view.querySelector('ol')!;
  const blocks = [...list.children] as HTMLElement[];
  const cues = blocks.map((b) => Number(b.dataset.at));
  let stopped = saveData; // the visitor's choice wins over play on scroll

  // Copies above and below the list, so nothing jumps when the film starts again.
  const copy = (b: HTMLElement) => {
    const c = b.cloneNode(true) as HTMLElement;
    c.ariaHidden = 'true';
    return c;
  };
  const before = blocks.slice(-2).map(copy);
  list.prepend(...before);
  list.append(...blocks.slice(0, 3).map(copy));
  const all = [...list.children] as HTMLElement[];
  const counts = list.querySelectorAll<HTMLElement>('[data-count]');

  const middle = (n: number) => all[n]!.offsetTop + all[n]!.offsetHeight / 2;
  const draw = () => {
    const t = video.currentTime;
    const { i, e } = wordAt(t, cues, video.duration || Number(root.dataset.end));
    const n = i + before.length;
    list.style.transform = `translateY(${view.clientHeight / 2 - middle(n) - (middle(n + 1) - middle(n)) * e}px)`;
    const lit = (e > 0.82 ? i + 1 : i) % blocks.length;
    all.forEach((b, k) => b.classList.toggle('on', (k + blocks.length - before.length) % blocks.length === lit));
    counts.forEach((c) => (c.textContent = countAt(t, c.dataset.count!)));
  };
  let frame = 0;
  const tick = () => {
    cancelAnimationFrame(frame); // `playing` fires again after a stall
    if (video.paused) return;
    draw();
    frame = requestAnimationFrame(tick);
  };
  // `moving` closes the word list to a window. Without it, the full list shows.
  const setMoving = (on: boolean) => {
    root.classList.toggle('moving', on);
    if (on) draw();
    else list.style.transform = '';
  };

  const label = () => {
    button.dataset.state = video.paused ? 'paused' : 'playing';
    button.ariaLabel = video.paused ? 'Play video' : 'Pause video';
  };
  const play = () => {
    setMoving(true);
    playVideo(video).catch((e: unknown) => {
      // AbortError is our own pause. Anything else, such as iPhone Low Power Mode: show all the
      // words, and wait for a tap. A new try on each scroll would make the page jump.
      if ((e as DOMException).name === 'AbortError') return;
      stopped = true;
      setMoving(false);
    });
  };

  video.addEventListener('playing', () => {
    video.classList.add('on');
    tick();
  });
  video.addEventListener('play', label);
  video.addEventListener('pause', label);
  button.hidden = false;
  label();
  button.addEventListener('click', () => {
    stopped = !video.paused;
    if (stopped) pauseVideo(video);
    else play();
  });
  if (!saveData) setMoving(true);
  addEventListener('resize', () => root.classList.contains('moving') && draw());

  new IntersectionObserver(
    (entries) => {
      const e = entries.at(-1)!;
      if (!e.isIntersecting) pauseVideo(video);
      else if (e.intersectionRatio >= 0.35 && !stopped && video.paused) play();
    },
    { threshold: [0, 0.35] },
  ).observe(root.querySelector('.film-pic')!);
}
