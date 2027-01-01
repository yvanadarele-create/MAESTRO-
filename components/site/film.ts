/**
 * The 3D scene for browsers that can't draw it. It moves the way the real one does: scrolling moves the crane and the camera through
 * recorded pictures, and at rest the brain keeps turning in a recorded loop. Everything is drawn on one canvas, so nothing fades between scenes.
 * scripts/film.mjs makes the recordings.
 */
export const WIDTH = 1440, HEIGHT = 810;
export const FRAMES = 144; // pictures from the first step to the last
export const STOPS = 12; // places with a loop, evenly spread from the first step to the last

const nearest = (from: Iterable<number>, to: number) => {
  let best = -1;
  for (const i of from) if (best < 0 || Math.abs(i - to) < Math.abs(best - to)) best = i;
  return best;
};

/** Everything recorded for one theme. The pictures arrive in one file, a few from everywhere first, so that it can start early. */
class Reel {
  private files = new Map<number, Blob>();
  private pictures = new Map<number, ImageBitmap>();
  private loops = new Map<number, HTMLVideoElement>();
  private busy = new Set<number>();
  private closed = new AbortController();
  constructor(private theme: string, failed: () => void) {
    this.load().catch(() => { if (!this.closed.signal.aborted && !this.files.size) failed(); });
  }
  private async load() {
    const response = await fetch(`/film/${this.theme}.bin`, { signal: this.closed.signal });
    if (!response.ok || !response.body) throw new Error("The recording did not load");
    const reader = response.body.getReader();
    let rest = new Uint8Array(0);
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      const all = new Uint8Array(rest.length + value.length);
      all.set(rest); all.set(value, rest.length);
      let at = 0;
      // Each picture follows its place in the story and its size.
      for (const view = new DataView(all.buffer); at + 8 <= all.length;) {
        const size = view.getUint32(at + 4, true);
        if (at + 8 + size > all.length) break;
        this.files.set(view.getUint32(at, true), new Blob([all.subarray(at + 8, at + 8 + size)], { type: "image/webp" }));
        at += 8 + size;
      }
      rest = all.slice(at);
    }
  }
  /** The closest picture that is ready. Prepares the right one and the ones that come next. */
  picture(index: number, way: number) {
    for (const next of [0, 1, 2, 3, 4, -1]) {
      const i = nearest(this.files.keys(), Math.min(FRAMES, Math.max(0, index + next * way)));
      if (i < 0 || this.pictures.has(i) || this.busy.has(i) || this.busy.size > 3) continue;
      this.busy.add(i);
      createImageBitmap(this.files.get(i)!).then((picture) => {
        if (this.closed.signal.aborted) return picture.close();
        this.pictures.set(i, picture);
      }).catch(() => this.files.delete(i)).finally(() => this.busy.delete(i));
    }
    const ready = nearest(this.pictures.keys(), index);
    for (const [i, picture] of this.pictures) if (this.pictures.size > 16 && i !== ready && Math.abs(i - index) > 6) { picture.close(); this.pictures.delete(i); }
    return ready < 0 ? null : { index: ready, picture: this.pictures.get(ready)! };
  }
  /** The loop for a stop, once it plays. */
  loop(stop: number) {
    let video = this.loops.get(stop);
    if (!video) {
      video = document.createElement("video");
      Object.assign(video, { src: `/film/${this.theme}-${stop}.webm`, muted: true, loop: true, playsInline: true, preload: "auto" });
      this.loops.set(stop, video);
      for (const [i, old] of this.loops) if (this.loops.size > 4 && i !== stop) { old.removeAttribute("src"); old.load(); this.loops.delete(i); }
    }
    if (video.paused) video.play().catch(() => {}); // refused, for example to save power: the picture stays
    return !video.paused && video.readyState > 2 ? video : null;
  }
  rest() {
    for (const video of this.loops.values()) if (!video.paused) { video.pause(); video.currentTime = 0; }
  }
  close() {
    this.closed.abort();
    for (const picture of this.pictures.values()) picture.close();
    for (const video of this.loops.values()) { video.removeAttribute("src"); video.load(); }
  }
}

/** progress gives how far the story is scrolled, from 0 to 1. started runs when there is something to see, failed when there won't be. */
export function playFilm(view: HTMLElement, progress: () => number, started: () => void, failed: () => void) {
  const canvas = document.createElement("canvas"), before = document.createElement("canvas");
  canvas.className = "film";
  canvas.width = before.width = WIDTH; canvas.height = before.height = HEIGHT;
  const pen = canvas.getContext("2d"), copy = before.getContext("2d");
  if (!pen || !copy) { failed(); return () => {}; }
  view.append(canvas);

  const theme = () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  let reel = new Reel(theme(), failed);
  let frame = 0, visible = true, last = 0, scrolled = 0, at = progress(), shown = at, way = 1, drawn = "", mixed = -1e9, mixing = false;
  const draw = (now: number) => {
    frame = visible && !document.hidden ? requestAnimationFrame(draw) : 0;
    if (!frame) { reel.rest(); last = 0; return; }
    const gap = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60, to = progress();
    last = now;
    if (Math.abs(to - at) > 1e-4) { way = to > at ? 1 : -1; at = to; scrolled = now; }
    // At rest it glides to the closest place that has a loop, never further than a 24th of the story.
    const resting = now - scrolled > 160, goal = resting ? Math.round(at * STOPS) / STOPS : at;
    shown += (goal - shown) * (1 - Math.exp(-6.3 * gap));
    if (resting && Math.abs(goal - shown) < 0.5 / FRAMES) shown = goal;
    const loop = resting && shown === goal ? reel.loop(Math.round(goal * STOPS)) : null;
    if (!resting) reel.rest();
    const still = loop ? null : reel.picture(Math.round(shown * FRAMES), way), source = loop ?? still?.picture;
    if (!source) return;
    const kind = `${theme()} ${loop ? "loop" : "picture"}`, name = `${kind} ${loop ? Math.floor(loop.currentTime * 24) : still!.index}`;
    // From the picture to the loop only the light in the brain differs, so a very short mix hides the change.
    if (drawn && !drawn.startsWith(kind)) { copy.clearRect(0, 0, WIDTH, HEIGHT); copy.drawImage(canvas, 0, 0); mixed = now; }
    const mix = Math.min(1, (now - mixed) / 200);
    if (name === drawn && mix === 1 && !mixing) return;
    pen.clearRect(0, 0, WIDTH, HEIGHT);
    pen.globalAlpha = mix;
    pen.drawImage(source, 0, 0, WIDTH, HEIGHT);
    if (mix < 1) {
      pen.globalCompositeOperation = "lighter";
      pen.globalAlpha = 1 - mix;
      pen.drawImage(before, 0, 0);
      pen.globalCompositeOperation = "source-over";
    }
    mixing = mix < 1;
    if (!drawn) started();
    drawn = name;
  };
  const run = () => { if (!frame && visible && !document.hidden) frame = requestAnimationFrame(draw); };
  const watch = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; run(); });
  const themed = new MutationObserver(() => { reel.close(); reel = new Reel(theme(), failed); });
  watch.observe(view);
  themed.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  document.addEventListener("visibilitychange", run);
  run();
  return () => {
    cancelAnimationFrame(frame);
    visible = false;
    watch.disconnect();
    themed.disconnect();
    document.removeEventListener("visibilitychange", run);
    reel.close();
    canvas.remove();
  };
}
