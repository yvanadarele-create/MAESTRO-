"use client";

import { useEffect, useRef, useState } from "react";

/** The same scene, recorded (scripts/film.mjs). It shows the loop that belongs to the step on screen. */
function Film({ root }: { root: React.RefObject<HTMLDivElement | null> }) {
  const [step, setStep] = useState(0);
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === "dark");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const at = () => setStep(Math.round(progress(root.current!)));
    const themed = new MutationObserver(() => setDark(document.documentElement.dataset.theme === "dark"));
    at();
    addEventListener("scroll", at, { passive: true });
    themed.observe(document.documentElement, { attributeFilter: ["data-theme"] });
    return () => { removeEventListener("scroll", at); themed.disconnect(); };
  }, [root]);
  useEffect(() => {
    for (const [i, film] of [...box.current!.querySelectorAll("video")].entries()) {
      if (i === step) film.play().catch(() => {}); // refused, for example to save power: the picture behind it stays
      else film.pause();
    }
  }, [step, dark]);
  return (
    <div className="film" ref={box}>
      {[0, 1, 2, 3].map((i) => (
        <video key={`${dark}${i}`} src={`/film/${dark ? "dark" : "light"}-${i}.webm`} className={i === step ? "on" : undefined} muted loop playsInline
          preload={Math.abs(i - step) < 2 ? "auto" : "none"} onPlaying={() => root.current?.classList.add("filmed")} />
      ))}
    </div>
  );
}

/** How far the story has been scrolled: 0 to 3, one for each step. */
const progress = (el: HTMLElement) => Math.min(3, Math.max(0, (-el.getBoundingClientRect().top / (el.offsetHeight - innerHeight)) * 3));

/** The 3D story behind the first screens. Scrolling moves it, and it also moves by itself.
 * A computer that can't draw it, or only slowly, gets a recording instead, so nobody sees it stand still. */
export function Story({ children }: { children: React.ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [filmed, setFilmed] = useState(false);
  useEffect(() => {
    const el = root.current!, view = canvas.current!;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches; // the scene doesn't follow the pointer then
    let gone = false, stop = () => {};
    const film = () => { stop(); stop = () => {}; if (gone) return; el.classList.remove("ready"); el.classList.add("flat"); setFilmed(true); };
    (async () => {
      const { createScene } = await import("./scene");
      if (gone) return;
      const scene = await createScene(view);
      if (gone) return scene.dispose();
      let frame = 0, visible = true, shown = -1, last = 0, drawn = 0, spent = 0;
      const look = { x: 0, y: 0, tx: 0, ty: 0 };
      const run = () => { if (!frame && visible && !document.hidden) { last = 0; frame = requestAnimationFrame(draw); } };
      const next = () => { if (visible && !document.hidden) frame = requestAnimationFrame(draw); };
      const draw = (now: number) => {
        frame = 0;
        // The first frames prepare the scene. If the ones after them take over 90 ms each, the recording looks better.
        if (last && ++drawn > 5) { spent += now - last; if (drawn === 20 && spent / 15 > 90) return film(); }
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
      stop = () => {
        cancelAnimationFrame(frame);
        visible = false;
        view.removeEventListener("webglcontextlost", film);
        watch.disconnect();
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
      <div className="story-track" aria-hidden="true"><div className="story-view"><canvas ref={canvas} />{filmed && <Film root={root} />}</div></div>
      {children}
    </div>
  );
}
