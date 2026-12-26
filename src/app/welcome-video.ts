// Plays a clip on the welcome page. iPhone Safari refuses a video from a server that does
// not send it in parts (HTTP 206), and Firebase Hosting answers with the whole file (200).
// So the page fetches the short clip whole and plays that copy.

const loading = new WeakMap<HTMLVideoElement, Promise<void>>();
const wanted = new WeakSet<HTMLVideoElement>();

/** The clip named on the video, or its first <source> that fits this screen. */
const clipUrl = (v: HTMLVideoElement) =>
  v.src || [...v.querySelectorAll('source')].find((s) => !s.media || matchMedia(s.media).matches)!.src;

async function load(v: HTMLVideoElement) {
  const r = await fetch(clipUrl(v));
  if (!r.ok) throw new Error(`clip ${r.status}`);
  v.src = URL.createObjectURL(await r.blob());
}

export async function playVideo(v: HTMLVideoElement): Promise<void> {
  wanted.add(v);
  try {
    // No wait when the clip is here: a tap must reach play() directly.
    if (!v.src.startsWith('blob:')) {
      if (!loading.has(v)) loading.set(v, load(v).finally(() => loading.delete(v)));
      await loading.get(v);
      if (!wanted.has(v)) throw new DOMException('paused while loading', 'AbortError');
    }
    await v.play();
  } catch (e) {
    // After an error the video still says that it plays. Correct that, so the button is right.
    if ((e as DOMException).name !== 'AbortError') v.pause();
    throw e;
  }
}

export function pauseVideo(v: HTMLVideoElement) {
  wanted.delete(v);
  v.pause();
}
