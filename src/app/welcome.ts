// Welcome page entry (#442). The HTML is complete without this file; this adds the
// live sizing tool, the strut film, the app tour, and the footage.
import '@fontsource-variable/geist';
import '@fontsource-variable/inter';
import './welcome.css';
import { initFilm } from './welcome-film';
import { initTool } from './welcome-tool';
import { pauseVideo, playVideo } from './welcome-video';

document.documentElement.classList.add('js');

const size = document.querySelector<HTMLElement>('#size');
if (size) initTool(size);

/* ---- App tour: one open step, one screen ---- */

const shot = document.querySelector<HTMLImageElement>('#tour-shot');
const steps = document.querySelectorAll<HTMLButtonElement>('.tour-btn');
steps.forEach((b) =>
  b.addEventListener('click', () => {
    steps.forEach((x) => x.setAttribute('aria-expanded', String(x === b)));
    if (!shot) return;
    shot.width = Number(b.dataset.w);
    shot.height = Number(b.dataset.h);
    shot.alt = b.dataset.alt ?? '';
    shot.src = b.dataset.src ?? '';
  }),
);

/* ---- Footage ---- */

const saveData =
  (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;

const film = document.querySelector<HTMLElement>('.film');
if (film) initFilm(film, saveData);

const videos = document.querySelectorAll<HTMLVideoElement>('.hero video, .close video');
// The still stays underneath, so a video that never plays leaves a complete picture.
videos.forEach((v) => v.addEventListener('playing', () => v.classList.add('on')));

const hero = document.querySelector<HTMLVideoElement>('.hero video');
const button = document.querySelector<HTMLButtonElement>('.hero .video-btn');
// Reduce Motion does not stop the footage (Alex, 2026-12-26). The button is invisible and covers
// the video (Alex, 2026-12-26): a tap is the way to stop the hero. The close plays one time only.
let stopped = saveData; // the visitor's choice wins over autoplay on scroll

if (hero && button) {
  const label = () => {
    button.ariaLabel = hero.paused ? 'Play video' : 'Pause video';
  };
  button.hidden = false;
  label();
  hero.addEventListener('play', label);
  hero.addEventListener('pause', label);
  button.addEventListener('click', () => {
    stopped = !hero.paused;
    if (stopped) pauseVideo(hero);
    else void playVideo(hero).catch(() => undefined);
  });
}

const io = new IntersectionObserver(
  (entries) => {
    entries.forEach((e) => {
      const v = e.target as HTMLVideoElement;
      if (!e.isIntersecting) pauseVideo(v);
      else if (!(v === hero ? stopped : saveData) && !v.ended) void playVideo(v).catch(() => undefined);
    });
  },
  { threshold: 0.3 },
);
videos.forEach((v) => io.observe(v));
