"use client";

import { useEffect, useRef } from "react";

const files = ["Prime contract.pdf", "Budget, May.xlsx", "Level 3 drawings", "Daily log, Tuesday", "Change order 14", "Rebar inspection", "Owner meeting notes", "Crane permit", "Insurance certificate", "Schedule, week 22", "Concrete quote", "Safety plan"];
const steps = [
  ["Connect your tools", "Keep the software you have. Uploading files works today, and app connections come next."],
  ["Bring your company knowledge together", "Contracts, spreadsheets, scans and notes, read and kept in one place. Each person sees only what they are allowed to."],
  ["Ask MAESTRO to help get work done", "Ask a question or hand over a task. You get an answer with its sources, or a document ready to review."],
];

const smooth = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** Scattered files fall into orbit and become the mind in the logo, as the visitor scrolls. */
export function Gather() {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = root.current!, view = canvas.current!, c = view.getContext("2d")!;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0, visible = false, shown = 0, w = 0, h = 0;
    const core = new Image();
    core.src = innerWidth * devicePixelRatio > 1200 ? "/core.webp" : "/core-small.webp";
    const size = () => {
      const scale = Math.min(devicePixelRatio, 2);
      w = view.clientWidth; h = view.clientHeight;
      view.width = w * scale; view.height = h * scale;
      c.setTransform(scale, 0, 0, scale, 0, 0);
      run();
    };
    const draw = (now: number) => {
      frame = 0;
      const box = el.getBoundingClientRect();
      const goal = Math.min(1, Math.max(0, -box.top / (box.height - innerHeight)));
      shown = still ? goal : shown + (goal - shown) * 0.09;
      el.dataset.step = String(goal < 0.34 ? 0 : goal < 0.7 ? 1 : 2);
      const t = still ? 0 : now / 1000;
      const phone = w < 700;
      const cx = w * 0.5, cy = h * 0.38, unit = Math.min(w * (phone ? 0.42 : 0.4), h * 0.56);
      const join = smooth(0.08, 0.5, shown), fall = smooth(0.62, 0.93, shown);
      c.clearRect(0, 0, w, h);

      const glow = c.createRadialGradient(cx, cy, 0, cx, cy, unit * (0.35 + join * 0.5));
      const power = 0.1 + join * 0.3 - fall * 0.2;
      glow.addColorStop(0, `rgba(226,255,140,${power})`);
      glow.addColorStop(0.08, `rgba(214,184,84,${power * 0.6})`);
      glow.addColorStop(0.4, `rgba(120,110,30,${power * 0.18})`);
      glow.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = glow;
      c.fillRect(0, 0, w, h);

      const tilt = -0.42;
      for (let ring = 0; ring < 3; ring++) {
        const r = unit * (0.62 + ring * 0.24) * (1 - fall * 0.96);
        c.save();
        c.translate(cx, cy);
        c.rotate(tilt);
        const line = c.createLinearGradient(-r, 0, r, 0);
        line.addColorStop(0, "rgba(246,214,120,.75)");
        line.addColorStop(0.45, "rgba(150,120,50,.12)");
        line.addColorStop(1, "rgba(255,236,170,.6)");
        c.strokeStyle = line;
        c.globalAlpha = join * (1 - fall);
        c.lineWidth = 1;
        c.beginPath();
        c.ellipse(0, 0, r, r * 0.3, 0, 0, Math.PI * 2);
        c.stroke();
        c.restore();
      }

            c.textBaseline = "middle";
      const list = phone ? files.slice(0, 6) : files;
      list.forEach((name, i) => {
        const ring = i % 3, r = unit * (0.62 + ring * 0.24) * (1 - fall * 0.98);
        const a = (i / list.length) * Math.PI * 2 * 1.618 + t * (0.1 - ring * 0.02) + fall * 2.4;
        const ex = Math.cos(a) * r, ey = Math.sin(a) * r * 0.3;
        const ox = cx + ex * Math.cos(tilt) - ey * Math.sin(tilt), oy = cy + ex * Math.sin(tilt) + ey * Math.cos(tilt);
        const row = (i * 5) % list.length;
        const sx = w * (0.06 + (row % 3) * (phone ? 0.17 : 0.27) + ((i * 0.381966) % 1) * (phone ? 0.06 : 0.09)) + Math.sin(t * 0.2 + i) * 9, sy = h * (0.08 + (row / (list.length - 1)) * 0.56) + Math.cos(t * 0.17 + i * 2) * 9;
        const own = smooth(0.04 + (i / list.length) * 0.16, 0.36 + (i / list.length) * 0.16, shown);
        const x = mix(sx, ox, own), y = mix(sy, oy, own);
        const near = mix(0.2 + (i % 4) * 0.27, 0.62 + 0.38 * Math.sin(a), own);
        const type = mix((phone ? 15 : 20) + (i % 4) * (phone ? 5 : 11), phone ? 12 : 16, own);
        c.font = `${own > 0.5 ? 400 : 300} ${type}px "Jost Variable", sans-serif`;
        const alpha = (0.35 + near * 0.6) * (1 - smooth(0.8, 1, fall));
        c.globalAlpha = Math.max(0, alpha);
        c.fillStyle = own > 0.5 ? "#f6dd94" : "#c9bf9c";
        c.beginPath();
        c.arc(x, y, 1.6 + own * 1.1, 0, Math.PI * 2);
        c.fill();
        c.globalAlpha = Math.max(0, alpha * (1 - smooth(0.35, 0.8, fall)));
        c.fillStyle = own > 0.5 ? "#f3ecd8" : "#c9bf9c";
        const flip = own > 0.5 && x > w * (phone ? 0.6 : 0.78);
        c.textAlign = flip ? "right" : "left";
        c.fillText(name, x + (flip ? -11 : 11), y);
      });

      // What everything becomes: the mind in the logo, faint while the files circle it.
      if (core.complete && core.naturalWidth) {
        const cw = unit * (phone ? 3.5 : 2.5) * (0.8 + fall * 0.2), ch = cw * core.naturalHeight / core.naturalWidth;
        c.globalCompositeOperation = "lighter";
        c.globalAlpha = join * 0.12 + fall * 0.88;
        c.drawImage(core, cx - cw * 0.5, cy - ch * 0.475, cw, ch);
        c.globalCompositeOperation = "source-over";
      }
      c.globalAlpha = 1;
      if (!still) run();
    };
    const run = () => { if (!frame && visible) frame = requestAnimationFrame(draw); };
    const watch = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; run(); });
    const resize = new ResizeObserver(size);
    watch.observe(el);
    resize.observe(view);
    addEventListener("scroll", run, { passive: true });
    return () => { visible = false; cancelAnimationFrame(frame); watch.disconnect(); resize.disconnect(); removeEventListener("scroll", run); };
  }, []);
  return (
    <section id="how" className="gather" ref={root} data-step="0" aria-label="How it works">
      <div className="gather-view">
        <canvas ref={canvas} aria-hidden="true" />
        <ol>
          {steps.map(([title, text]) => <li key={title}><h2>{title}</h2><p>{text}</p></li>)}
        </ol>
      </div>
    </section>
  );
}
