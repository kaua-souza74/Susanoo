"use client";

import { useEffect } from "react";
import { useMotionPreferences } from "@/components/motion-preferences";

/**
 * Smooth wheel scrolling for the page and any scrollable container.
 *
 * Each wheel tick moves a target; the element eases toward it with a
 * time-based exponential curve. Rules that keep it predictable:
 * - the target never runs more than one viewport ahead of the real position,
 *   so it can't keep gliding long after the wheel stops;
 * - the target is clamped at wheel time, never re-expanded if content grows;
 * - any other scroll input (scrollbar, keyboard, touch, anchors) cancels it.
 */

type Glide = {
  el: HTMLElement;
  target: number;
  pos: number;
  last: number;
  raf: number;
};

const EASE_MS = 120; // time constant: ~95% of the distance in ~360ms
let glide: Glide | null = null;

function maxScroll(el: HTMLElement) {
  return Math.max(0, el.scrollHeight - el.clientHeight);
}

function canScroll(el: HTMLElement, dir: number) {
  const max = maxScroll(el);
  if (max <= 1) return false;
  return dir > 0 ? el.scrollTop < max - 1 : el.scrollTop > 1;
}

function findScroller(target: EventTarget | null, dir: number): HTMLElement | null {
  let el = target instanceof Element ? (target as HTMLElement) : null;
  for (; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
    const { overflowY, overscrollBehaviorY } = getComputedStyle(el);
    if (["auto", "scroll", "overlay"].includes(overflowY) && canScroll(el, dir)) return el;
    // A scroll container that opts out of scroll chaining keeps the wheel to itself.
    if (overscrollBehaviorY !== "auto" && maxScroll(el) > 1 && overflowY !== "visible" && overflowY !== "hidden") return null;
  }
  const root = document.scrollingElement as HTMLElement | null;
  return root && canScroll(root, dir) ? root : null;
}

function stop() {
  if (glide) cancelAnimationFrame(glide.raf);
  glide = null;
}

function tick(now: number) {
  const g = glide;
  if (!g) return;
  if (!g.el.isConnected) return stop();

  // Something else moved the element: hand control back.
  if (Math.abs(g.el.scrollTop - Math.round(g.pos)) > 3) return stop();

  const dt = Math.min(now - g.last, 64);
  g.last = now;
  const remaining = g.target - g.pos;

  if (Math.abs(remaining) < 0.5) {
    g.el.scrollTop = g.target;
    return stop();
  }

  g.pos += remaining * (1 - Math.exp(-dt / EASE_MS));
  g.el.scrollTop = g.pos;
  g.raf = requestAnimationFrame(tick);
}

export default function ScrollGlide() {
  const { reduceMotion } = useMotionPreferences();

  useEffect(() => {
    if (reduceMotion) return;
    // Fine-grained trackpads already scroll smoothly; only glide wheel-like input.
    if (window.matchMedia("(pointer: coarse)").matches) return;

    const onWheel = (e: WheelEvent) => {
      if (e.defaultPrevented || !e.cancelable || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.deltaY === 0) return;
      const t = e.target instanceof Element ? e.target : null;
      if (t?.closest("textarea, select, [contenteditable], [data-scroll-native='true']")) return;

      let delta = e.deltaY;
      if (e.deltaMode === 1) delta *= 40;
      else if (e.deltaMode === 2) delta *= window.innerHeight * 0.9;

      // Small pixel deltas = precision trackpad: leave it native.
      if (e.deltaMode === 0 && Math.abs(delta) < 40 && !glide) return;

      const el = findScroller(e.target, Math.sign(delta));
      if (!el) return;
      e.preventDefault();

      if (!glide || glide.el !== el) {
        stop();
        glide = { el, target: el.scrollTop, pos: el.scrollTop, last: performance.now(), raf: 0 };
        glide.raf = requestAnimationFrame(tick);
      }

      const lead = el.clientHeight;
      const next = glide.target + delta;
      glide.target = Math.min(maxScroll(el), Math.max(0, Math.min(glide.pos + lead, Math.max(glide.pos - lead, next))));
    };

    const cancel = () => stop();
    const onKey = (e: KeyboardEvent) => {
      if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(e.key)) stop();
    };

    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("pointerdown", cancel, true);
    window.addEventListener("touchstart", cancel, { passive: true, capture: true });
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("pointerdown", cancel, true);
      window.removeEventListener("touchstart", cancel, true);
      window.removeEventListener("keydown", onKey, true);
      stop();
    };
  }, [reduceMotion]);

  return null;
}
