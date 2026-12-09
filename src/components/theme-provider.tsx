"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { usePathname } from "next/navigation";
import { supportsThemePreference } from "@/lib/theme-routes.mjs";
import { useMotionPreferences } from "@/components/motion-preferences";

type Theme = "dark" | "light";
export const ACCENTS = ["violet", "blue", "green", "pink", "orange"] as const;
export type Accent = (typeof ACCENTS)[number];
type ThemeTransitionOrigin = { x: number; y: number };
type ViewTransitionCapableDocument = Document & {
  startViewTransition?: (update: () => void) => { finished: Promise<void> };
};

const ThemeContext = createContext<{ theme: Theme; toggleTheme: (origin?: ThemeTransitionOrigin) => void; accent: Accent; setAccent: (accent: Accent) => void }>({
  theme: "dark",
  toggleTheme: () => {},
  accent: "violet",
  setAccent: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>("dark");
  const [accent, setAccentState] = useState<Accent>("violet");
  const [mounted, setMounted] = useState(false);
  const pathname = usePathname();
  const { reduceMotion } = useMotionPreferences();
  const transitionIdRef = useRef(0);

  const isAuthArea = supportsThemePreference(pathname);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      let initial: Theme = "dark";
      try {
        const stored = localStorage.getItem("susanoo-theme");
        if (stored === "light" || stored === "dark") initial = stored;
      } catch { /* The switch remains usable when browser storage is blocked. */ }
      setTheme(initial);
      try {
        const storedAccent = localStorage.getItem("susanoo-accent");
        if (storedAccent && (ACCENTS as readonly string[]).includes(storedAccent)) setAccentState(storedAccent as Accent);
      } catch { /* Fica a cor padrão. */ }
      setMounted(true);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!mounted) return;
    try { localStorage.setItem("susanoo-theme", theme); } catch { /* Keep the in-memory preference. */ }
    if (isAuthArea) {
      // Aplica a preferência do usuário nas páginas internas pós-login
      document.documentElement.classList.toggle("dark", theme === "dark");
    } else {
      // Força modo escuro cinematográfico em todas as telas pré-login (Início, Login, FAQ, Tutorial, etc.)
      document.documentElement.classList.add("dark");
    }
  }, [theme, pathname, isAuthArea, mounted]);

  useEffect(() => {
    if (!mounted) return;
    const root = document.documentElement;
    // A cor escolhida vale só nas páginas internas; as públicas mantêm a identidade roxa.
    if (isAuthArea && accent !== "violet") root.dataset.accent = accent;
    else delete root.dataset.accent;
  }, [accent, isAuthArea, mounted]);

  const setAccent = (next: Accent) => {
    setAccentState(next);
    try { localStorage.setItem("susanoo-accent", next); } catch { /* Vale só nesta sessão. */ }
  };

  const toggleTheme = (origin?: ThemeTransitionOrigin) => {
    const nextTheme: Theme = theme === "dark" ? "light" : "dark";
    const root = document.documentElement;
    const transitionDocument = document as ViewTransitionCapableDocument;
    const applyTheme = () => {
      root.classList.toggle("dark", nextTheme === "dark");
      setTheme(nextTheme);
    };

    if (!origin || reduceMotion || !transitionDocument.startViewTransition) {
      applyTheme();
      return;
    }

    const farthestX = Math.max(origin.x, window.innerWidth - origin.x);
    const farthestY = Math.max(origin.y, window.innerHeight - origin.y);
    root.style.setProperty("--theme-reveal-x", `${origin.x}px`);
    root.style.setProperty("--theme-reveal-y", `${origin.y}px`);
    root.style.setProperty("--theme-reveal-radius", `${Math.hypot(farthestX, farthestY) + 2}px`);
    root.classList.add("theme-reveal");
    const transitionId = ++transitionIdRef.current;

    try {
      const transition = transitionDocument.startViewTransition(() => {
        flushSync(applyTheme);
      });
      void transition.finished.catch(() => {}).finally(() => {
        if (transitionId !== transitionIdRef.current) return;
        root.classList.remove("theme-reveal");
        root.style.removeProperty("--theme-reveal-x");
        root.style.removeProperty("--theme-reveal-y");
        root.style.removeProperty("--theme-reveal-radius");
      });
    } catch {
      root.classList.remove("theme-reveal");
      root.style.removeProperty("--theme-reveal-x");
      root.style.removeProperty("--theme-reveal-y");
      root.style.removeProperty("--theme-reveal-radius");
      applyTheme();
    }
  };

  return (
    <ThemeContext.Provider value={{ theme: isAuthArea ? theme : "dark", toggleTheme, accent, setAccent }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
