"use client";

import { useEffect, useRef } from "react";

/** Marks what has scrolled into view, so the styles can bring it in once. */
export function Reveal() {
  useEffect(() => {
    const seen = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add("in"); seen.unobserve(e.target); }
    }, { rootMargin: "0px 0px -12% 0px" });
    document.documentElement.classList.add("reveals");
    document.querySelectorAll("[data-in]").forEach((el) => seen.observe(el));
    return () => { seen.disconnect(); document.documentElement.classList.remove("reveals"); };
  }, []);
  return null;
}

/** A pool of gold light that follows the pointer across large type. */
export function Lantern({ children, className }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div ref={ref} className={`lantern ${className ?? ""}`} onPointerMove={(e) => {
      const box = ref.current!.getBoundingClientRect();
      ref.current!.style.setProperty("--x", `${e.clientX - box.left}px`);
      ref.current!.style.setProperty("--y", `${e.clientY - box.top}px`);
    }}>{children}</div>
  );
}
