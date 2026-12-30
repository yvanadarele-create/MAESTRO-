"use client";

import { useEffect, useRef } from "react";

/** The 3D story behind the first screens. Scrolling moves it; without WebGL a picture takes its place. */
export function Story({ children }: { children: React.ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = root.current!, view = canvas.current!;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let gone = false, stop = () => {};
    (async () => {
      const { createScene } = await import("./scene");
      if (gone) return;
      const scene = await createScene(view);
      if (gone) return scene.dispose();
      let frame = 0, visible = true, shown = -1;
      const look = { x: 0, y: 0, tx: 0, ty: 0 };
      const goal = () => Math.min(3, Math.max(0, (-el.getBoundingClientRect().top / (el.offsetHeight - innerHeight)) * 3));
      const run = () => { if (!frame && visible && !document.hidden) frame = requestAnimationFrame(draw); };
      const draw = (now: number) => {
        frame = 0;
        const to = goal();
        shown = still || shown < 0 ? to : shown + (to - shown) * 0.1;
        look.x += (look.tx - look.x) * 0.05;
        look.y += (look.ty - look.y) * 0.05;
        scene.draw(still ? Math.round(shown) : shown, still ? 1 : now / 1000, look);
        if (!still) run();
      };
      const theme = () => { scene.theme(document.documentElement.dataset.theme === "dark"); run(); };
      const themed = new MutationObserver(theme);
      const size = () => { scene.size(view.clientWidth, view.clientHeight); run(); };
      const move = (e: PointerEvent) => { if (still || e.pointerType === "touch") return; look.tx = (e.clientX / innerWidth) * 2 - 1; look.ty = (e.clientY / innerHeight) * 2 - 1; };
      const watch = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; run(); });
      const resize = new ResizeObserver(size);
      size();
      theme();
      themed.observe(document.documentElement, { attributeFilter: ["data-theme"] });
      el.classList.add("ready");
      watch.observe(view);
      resize.observe(view);
      addEventListener("pointermove", move, { passive: true });
      addEventListener("scroll", run, { passive: true });
      document.addEventListener("visibilitychange", run);
      stop = () => {
        cancelAnimationFrame(frame);
        visible = false;
        watch.disconnect();
        resize.disconnect();
        themed.disconnect();
        removeEventListener("pointermove", move);
        removeEventListener("scroll", run);
        document.removeEventListener("visibilitychange", run);
        scene.dispose();
      };
    })().catch(() => el.classList.add("flat"));
    return () => { gone = true; stop(); };
  }, []);
  return (
    <div className="story" ref={root}>
      <div className="story-track" aria-hidden="true"><div className="story-view"><canvas ref={canvas} /></div></div>
      {children}
    </div>
  );
}
