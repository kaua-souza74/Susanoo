"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "framer-motion";
import { AlertCircle, ArrowDown, Check, LoaderCircle } from "lucide-react";

type PullPhase = "idle" | "pulling" | "ready" | "refreshing" | "success" | "error";
type RefreshResult = boolean | void;

interface PullToRefreshProps {
  children: ReactNode;
  onRefresh: () => Promise<RefreshResult>;
  className?: string;
  contentClassName?: string;
  regionLabel: string;
  disabled?: boolean;
  threshold?: number;
  enableMouseDrag?: boolean;
}

interface DragGesture {
  id: number | null;
  startX: number;
  startY: number;
}

const MAX_PULL = 132;
const IGNORED_TARGETS = "button, a, label, summary, input, textarea, select, [role='button'], [role='link'], [contenteditable='true'], [data-pull-refresh-ignore]";

export function PullToRefresh({
  children,
  onRefresh,
  className = "",
  contentClassName = "",
  regionLabel,
  disabled = false,
  threshold = 88,
  enableMouseDrag = false,
}: PullToRefreshProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const gestureRef = useRef<DragGesture | null>(null);
  const distanceRef = useRef(0);
  const phaseRef = useRef<PullPhase>("idle");
  const disabledRef = useRef(disabled);
  const onRefreshRef = useRef(onRefresh);
  const timerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const [phase, setPhase] = useState<PullPhase>("idle");

  const pullOffset = useMotionValue(0);
  const springOffset = useSpring(pullOffset, { stiffness: 260, damping: 18 });
  const prefersReducedMotion = useReducedMotion();
  const contentOffset = prefersReducedMotion ? pullOffset : springOffset;
  const indicatorScale = useTransform(contentOffset, [0, threshold], [0.78, 1]);
  const indicatorRotation = useTransform(contentOffset, [0, threshold], [0, 180]);

  const changePhase = useCallback((next: PullPhase) => {
    phaseRef.current = next;
    if (mountedRef.current) setPhase(next);
  }, []);

  const setDistance = useCallback((rawDistance: number) => {
    const positiveDistance = Math.max(0, rawDistance);
    const resistedDistance = positiveDistance <= 180
      ? positiveDistance * 0.55
      : 99 + 60 * (1 - 1 / ((positiveDistance - 180) * 0.55 / 60 + 1));
    const nextDistance = Math.min(MAX_PULL, resistedDistance);

    distanceRef.current = nextDistance;
    pullOffset.set(nextDistance);

    const nextPhase: PullPhase = nextDistance >= threshold
      ? "ready"
      : nextDistance > 8 ? "pulling" : "idle";
    if (phaseRef.current === "idle" || phaseRef.current === "pulling" || phaseRef.current === "ready") {
      if (phaseRef.current !== nextPhase) changePhase(nextPhase);
    }
  }, [changePhase, pullOffset, threshold]);

  const settle = useCallback(() => {
    gestureRef.current = null;
    distanceRef.current = 0;
    pullOffset.set(0);
    changePhase("idle");
  }, [changePhase, pullOffset]);

  const runRefresh = useCallback(async () => {
    if (disabledRef.current || phaseRef.current === "refreshing") {
      settle();
      return;
    }

    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    distanceRef.current = 58;
    pullOffset.set(58);
    changePhase("refreshing");

    let succeeded = false;
    try {
      succeeded = (await onRefreshRef.current()) !== false;
    } catch {
      succeeded = false;
    }

    if (!mountedRef.current) return;
    changePhase(succeeded ? "success" : "error");
    timerRef.current = window.setTimeout(() => {
      if (!mountedRef.current) return;
      settle();
      timerRef.current = null;
    }, succeeded ? 650 : 950);
  }, [changePhase, pullOffset, settle]);

  const finishGesture = useCallback(() => {
    if (!gestureRef.current) return;
    gestureRef.current = null;
    if (distanceRef.current >= threshold && !disabledRef.current) {
      void runRefresh();
    } else {
      settle();
    }
  }, [runRefresh, settle, threshold]);

  useEffect(() => {
    disabledRef.current = disabled;
  }, [disabled]);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const isIgnoredTarget = (target: EventTarget | null) =>
      target instanceof Element && Boolean(target.closest(IGNORED_TARGETS));

    const start = (x: number, y: number, target: EventTarget | null, id: number | null) => {
      if (disabledRef.current || phaseRef.current !== "idle" || viewport.scrollTop > 1 || isIgnoredTarget(target)) return;
      gestureRef.current = { id, startX: x, startY: y };
    };

    const move = (x: number, y: number, preventDefault: () => void, id: number | null) => {
      const gesture = gestureRef.current;
      if (!gesture || gesture.id !== id) return;

      const deltaX = x - gesture.startX;
      const deltaY = y - gesture.startY;
      if (Math.abs(deltaX) > 12 && Math.abs(deltaX) > Math.abs(deltaY)) {
        settle();
        return;
      }
      if (deltaY <= 0) {
        setDistance(0);
        return;
      }

      preventDefault();
      setDistance(deltaY);
    };

    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) {
        if (gestureRef.current) settle();
        return;
      }
      const touch = event.touches[0];
      start(touch.clientX, touch.clientY, event.target, null);
    };
    const onTouchMove = (event: TouchEvent) => {
      if (event.touches.length !== 1) {
        if (gestureRef.current) settle();
        return;
      }
      const touch = event.touches[0];
      move(touch.clientX, touch.clientY, () => {
        if (event.cancelable) event.preventDefault();
      }, null);
    };
    const onTouchEnd = (event: TouchEvent) => {
      if (event.touches.length === 0) finishGesture();
    };
    const onTouchCancel = () => {
      if (gestureRef.current) settle();
    };

    const onPointerDown = (event: PointerEvent) => {
      if (!enableMouseDrag || event.pointerType === "touch" || event.button !== 0) return;
      start(event.clientX, event.clientY, event.target, event.pointerId);
      if (gestureRef.current?.id === event.pointerId) {
        try {
          viewport.setPointerCapture(event.pointerId);
        } catch {
          // Pointer capture can fail if the pointer ended before the gesture started.
        }
      }
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!enableMouseDrag || event.pointerType === "touch") return;
      move(event.clientX, event.clientY, () => event.preventDefault(), event.pointerId);
    };
    const onPointerEnd = (event: PointerEvent) => {
      if (enableMouseDrag && event.pointerType !== "touch" && gestureRef.current?.id === event.pointerId) finishGesture();
    };

    viewport.addEventListener("touchstart", onTouchStart, { passive: true });
    viewport.addEventListener("touchmove", onTouchMove, { passive: false });
    viewport.addEventListener("touchend", onTouchEnd, { passive: true });
    viewport.addEventListener("touchcancel", onTouchCancel, { passive: true });
    if (enableMouseDrag) {
      viewport.addEventListener("pointerdown", onPointerDown);
      viewport.addEventListener("pointermove", onPointerMove);
      viewport.addEventListener("pointerup", onPointerEnd);
      viewport.addEventListener("pointercancel", onPointerEnd);
    }

    return () => {
      viewport.removeEventListener("touchstart", onTouchStart);
      viewport.removeEventListener("touchmove", onTouchMove);
      viewport.removeEventListener("touchend", onTouchEnd);
      viewport.removeEventListener("touchcancel", onTouchCancel);
      if (enableMouseDrag) {
        viewport.removeEventListener("pointerdown", onPointerDown);
        viewport.removeEventListener("pointermove", onPointerMove);
        viewport.removeEventListener("pointerup", onPointerEnd);
        viewport.removeEventListener("pointercancel", onPointerEnd);
      }
    };
  }, [enableMouseDrag, finishGesture, setDistance, settle]);

  const indicatorLabel = phase === "ready"
    ? "Solte para atualizar"
    : phase === "refreshing"
      ? "Atualizando notificações…"
      : phase === "success"
        ? "Notificações atualizadas"
        : phase === "error"
          ? "Não foi possível atualizar"
          : "Puxe para atualizar";
  const mouseDragCursor = enableMouseDrag
    ? phase === "pulling" || phase === "ready" ? "cursor-grabbing select-none" : "cursor-grab select-none"
    : "";

  return (
    <div
      ref={viewportRef}
      role="region"
      aria-label={`${regionLabel}. Puxe para baixo para atualizar.`}
      aria-busy={phase === "refreshing"}
      className={`relative min-h-0 overflow-x-hidden overflow-y-auto overscroll-y-contain ${mouseDragCursor} ${className}`}
    >
      <AnimatePresence initial={false}>
        {phase !== "idle" && (
          <motion.div
            key="pull-indicator"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.16 }}
            className="pointer-events-none absolute inset-x-0 top-3 z-30 flex justify-center"
            aria-live="polite"
          >
            <div className="flex items-center gap-2.5 rounded-full border border-surface-border bg-surface/95 py-2 pl-2 pr-4 text-xs font-semibold text-foreground shadow-lg backdrop-blur-xl">
              <motion.span
                style={{ scale: indicatorScale, rotate: phase === "pulling" || phase === "ready" ? indicatorRotation : 0 }}
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${phase === "success" ? "bg-emerald-500/15 text-emerald-500" : phase === "error" ? "bg-red-500/15 text-red-500" : "bg-foreground/8 text-foreground"}`}
              >
                {phase === "refreshing" ? <LoaderCircle className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />
                  : phase === "success" ? <Check className="h-4 w-4" aria-hidden="true" />
                    : phase === "error" ? <AlertCircle className="h-4 w-4" aria-hidden="true" />
                      : <ArrowDown className="h-4 w-4" aria-hidden="true" />}
              </motion.span>
              <span>{indicatorLabel}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.div style={{ y: contentOffset }} className={contentClassName}>
        {children}
      </motion.div>
    </div>
  );
}
