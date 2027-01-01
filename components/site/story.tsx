"use client";

import { useEffect, useRef } from "react";

/** How far the story has been scrolled: 0 to 3, one for each step. */
const progress = (el: HTMLElement) => Math.min(3, Math.max(0, (-el.getBoundingClientRect().top / (el.offsetHeight - innerHeight)) * 3));

/** The 3D story behind the first screens. Scrolling moves it, and it also moves by itself.
 * A browser that can't draw it, or only slowly, plays a recording that moves the same way (film.ts). */
export function Story({ children }: { children: React.ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = root.current!, view = canvas.current!;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches; // the scene doesn't follow the pointer then
    let gone = false, filming = false, stop = () => {}, pause = () => {};
    // The last drawn picture stays until the recording has started.
    const film = async () => {
      if (filming) return;
      filming = true;
      const close = stop;
      stop = () => {};
      pause();
      const flat = () => { close(); el.classList.remove("ready"); el.classList.add("flat"); };
      try {
        const { playFilm } = await import("./film");
        if (gone) return close();
        const end = playFilm(view.parentElement!, () => progress(el) / 3, () => { close(); el.classList.remove("ready"); el.classList.add("filmed"); }, flat);
        stop = () => { end(); close(); };
      } catch { flat(); }
    };
    (async () => {
      const { createScene } = await import("./scene");
      if (gone) return;
      const scene = await createScene(view);
      if (gone) return scene.dispose();
      let frame = 0, visible = true, shown = -1, last = 0, level = 0, gaps: number[] = [];
      const look = { x: 0, y: 0, tx: 0, ty: 0 };
      const run = () => { if (!frame && visible && !document.hidden) { last = 0; frame = requestAnimationFrame(draw); } };
      const next = () => { if (visible && !document.hidden) frame = requestAnimationFrame(draw); };
      const draw = (now: number) => {
        frame = 0;
        // Too slow to look smooth: draw it simpler, and at last play the recording. The first pictures don't count, they prepare the scene.
        if (last && level < 3) gaps.push(now - last);
        if (gaps.length === 15 || (gaps.length > 5 && gaps.reduce((a, b) => a + b) > 1500)) {
          const sorted = gaps.slice(3).sort((a, b) => a - b), usual = sorted[sorted.length >> 1];
          gaps = [];
          if (usual < 40) level = 3; // smooth enough, stop measuring
          else if (level === 2 || usual > 120) return void film();
          else scene.quality(++level);
        }
        const gap = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60, to = progress(el);
        last = now;
        shown = shown < 0 ? to : shown + (to - shown) * (1 - Math.exp(-6.3 * gap)); // as fast on every screen
        look.x += (look.tx - look.x) * 0.05;
        look.y += (look.ty - look.y) * 0.05;
        scene.draw(shown, now / 1000, look);
        next();
      };
      const theme = () => { scene.theme(document.documentElement.dataset.theme === "dark"); run(); };
      const themed = new MutationObserver(theme);
      const size = () => { scene.size(view.clientWidth, view.clientHeight); run(); };
      const move = (e: PointerEvent) => { if (calm || e.pointerType === "touch") return; look.tx = (e.clientX / innerWidth) * 2 - 1; look.ty = (e.clientY / innerHeight) * 2 - 1; };
      const watch = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; run(); });
      const resize = new ResizeObserver(size);
      size();
      theme();
      themed.observe(document.documentElement, { attributeFilter: ["data-theme"] });
      el.classList.add("ready");
      watch.observe(view);
      resize.observe(view);
      view.addEventListener("webglcontextlost", film);
      addEventListener("pointermove", move, { passive: true });
      addEventListener("scroll", run, { passive: true });
      document.addEventListener("visibilitychange", run);
      pause = () => { cancelAnimationFrame(frame); frame = 0; visible = false; watch.disconnect(); };
      stop = () => {
        pause();
        view.removeEventListener("webglcontextlost", film);
        resize.disconnect();
        themed.disconnect();
        removeEventListener("pointermove", move);
        removeEventListener("scroll", run);
        document.removeEventListener("visibilitychange", run);
        scene.dispose();
      };
    })().catch(film);
    return () => { gone = true; stop(); };
  }, []);
  return (
    <div className="story" ref={root}>
      <div className="story-track" aria-hidden="true"><div className="story-view"><canvas ref={canvas} /></div></div>
      {children}
    </div>
  );
}
