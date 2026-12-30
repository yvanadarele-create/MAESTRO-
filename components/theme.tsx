"use client";

import { Moon, Sun } from "lucide-react";

/** Light or dark, for the website and the app. components/theme-script.ts restores the choice. */
export function ThemeSwitch() {
  const flip = () => {
    const root = document.documentElement, dark = root.dataset.theme !== "dark";
    const apply = () => {
      if (dark) root.dataset.theme = "dark"; else delete root.dataset.theme;
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#060a04" : "#ffffff");
      try { localStorage.setItem("theme", dark ? "dark" : "light"); } catch { /* private windows may refuse; the switch still works for this visit */ }
    };
    if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) document.startViewTransition(apply); else apply();
  };
  return (
    <button type="button" className="icon-btn theme" onClick={flip} aria-label="Switch between light and dark" title="Switch between light and dark">
      <Moon size={19} className="to-dark" /><Sun size={19} className="to-light" />
    </button>
  );
}
