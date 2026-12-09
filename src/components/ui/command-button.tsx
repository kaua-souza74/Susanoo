"use client";

/* MIT-licensed Command Button, adapted from DesignBookmark's motion component. */

import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { AnimatePresence, motion, useMotionValue, useReducedMotion, useSpring } from "framer-motion";

const THEME = {
  "--cb-bg": "var(--surface)",
  "--cb-bg-hover": "color-mix(in srgb, var(--surface) 94%, var(--foreground))",
  "--cb-text": "var(--foreground)",
  "--cb-strong": "var(--foreground)",
  "--cb-placeholder": "color-mix(in srgb, var(--foreground) 38%, transparent)",
  "--cb-muted": "color-mix(in srgb, var(--foreground) 58%, transparent)",
  "--cb-key": "color-mix(in srgb, var(--foreground) 8%, transparent)",
  "--cb-key-on": "color-mix(in srgb, var(--foreground) 18%, transparent)",
} as CSSProperties;

const PRESS = { stiffness: 520, damping: 34, mass: 0.6 };
const openSpring = (bounce: number) => ({
  type: "spring" as const,
  stiffness: 300,
  damping: 34 - (Math.min(100, Math.max(0, bounce)) / 100) * 20,
});
const SWAP = { duration: 0.18, ease: [0.23, 1, 0.32, 1] } as const;

type Modifier = "mod" | "ctrl" | "alt" | "shift";
const MODIFIERS: Modifier[] = ["mod", "ctrl", "alt", "shift"];
const MAC: Record<Modifier, string> = { mod: "⌘", ctrl: "⌃", alt: "⌥", shift: "⇧" };
const PC: Record<Modifier, string> = { mod: "Ctrl", ctrl: "Ctrl", alt: "Alt", shift: "Shift" };

function parse(shortcut: string) {
  const parts = shortcut.toLowerCase().split("+").map((part) => part.trim()).filter(Boolean);
  const modifiers = parts.filter((part): part is Modifier => MODIFIERS.includes(part as Modifier));
  const key = parts.find((part) => !MODIFIERS.includes(part as Modifier)) ?? "k";
  return { modifiers, key };
}

const isKey = (event: KeyboardEvent, key: string) =>
  event.key.toLowerCase() === key || event.code === `Key${key.toUpperCase()}` || event.code === `Digit${key}`;

const noSubscribe = () => () => {};
function readIsMac(): boolean | null {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  return /mac|iphone|ipad|ipod/i.test(nav.userAgentData?.platform ?? navigator.platform);
}

function isDown(modifier: Modifier, event: KeyboardEvent, mac: boolean) {
  if (modifier === "mod") return mac ? event.metaKey : event.ctrlKey;
  if (modifier === "ctrl") return event.ctrlKey;
  if (modifier === "alt") return event.altKey;
  return event.shiftKey;
}

const isTypingTarget = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

function Key({ label, on = false }: { label: string; on?: boolean }) {
  return (
    <kbd
      data-on={on || undefined}
      className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-[var(--cb-key)] px-1.5 font-sans text-[11px] font-medium leading-none text-[var(--cb-muted)] transition-colors duration-150 data-[on]:bg-[var(--cb-key-on)] data-[on]:text-[var(--cb-strong)] data-[on]:duration-75"
    >
      {label}
    </kbd>
  );
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4 shrink-0 text-[var(--cb-muted)]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

type CommandButtonProps = {
  children?: ReactNode;
  shortcut?: string;
  placeholder?: string;
  value?: string;
  onValueChange?: (query: string) => void;
  onSearch?: (query: string) => void;
  width?: number;
  bounce?: number;
  autoClose?: number;
  className?: string;
  style?: CSSProperties;
};

export default function CommandButton({
  children = "Buscar no Marketplace",
  shortcut = "mod+k",
  placeholder = "Buscar sites, categorias ou tecnologias",
  value,
  onValueChange,
  onSearch,
  width = 672,
  bounce = 30,
  autoClose,
  className = "",
  style,
}: CommandButtonProps) {
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const reduce = useReducedMotion();
  const mac = useSyncExternalStore(noSubscribe, readIsMac, () => null);
  const [open, setOpen] = useState(false);
  const [internalQuery, setInternalQuery] = useState("");
  const [held, setHeld] = useState<{ mods: Modifier[]; key: boolean }>({ mods: [], key: false });
  const query = value ?? internalQuery;

  const updateQuery = (next: string) => {
    if (value === undefined) setInternalQuery(next);
    onValueChange?.(next);
  };

  const pressTarget = useMotionValue(1);
  const scale = useSpring(pressTarget, PRESS);
  const press = (down: boolean) => pressTarget.set(down && !reduce ? 0.97 : 1);

  const { modifiers, key } = parse(shortcut);
  const live = useRef({ modifiers, key, open });
  useLayoutEffect(() => {
    live.current = { modifiers, key, open };
  });
  const takeFocus = useRef(false);

  const openWith = (trusted: boolean) => {
    takeFocus.current = trusted;
    setOpen(true);
  };
  const close = () => {
    if (!live.current.open) return;
    setOpen(false);
    if (value === undefined) setInternalQuery("");
    input.current?.blur();
  };

  useEffect(() => {
    if (mac === null) return;
    const sync = (event: KeyboardEvent, down: boolean) => {
      const { modifiers, key } = live.current;
      const next = { mods: modifiers.filter((modifier) => isDown(modifier, event, mac)), key: down && isKey(event, key) };
      setHeld((current) => current.key === next.key && current.mods.join() === next.mods.join() ? current : next);
      press(next.key || next.mods.length > 0);
    };
    const onDown = (event: KeyboardEvent) => {
      const { modifiers, key, open } = live.current;
      if (open) return;
      if (!modifiers.some((modifier) => modifier !== "shift") && isTypingTarget(event.target)) return;
      sync(event, true);
      if (!event.repeat && modifiers.every((modifier) => isDown(modifier, event, mac)) && isKey(event, key)) {
        event.preventDefault();
        openWith(event.isTrusted);
      }
    };
    const onUp = (event: KeyboardEvent) => sync(event, false);
    const release = () => {
      setHeld({ mods: [], key: false });
      press(false);
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", release);
    };
    // Motion values keep this global listener stable while the pressed state animates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mac]);

  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) close();
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  useEffect(() => {
    if (!open || !autoClose || query) return;
    const timer = setTimeout(close, autoClose);
    return () => clearTimeout(timer);
  }, [open, autoClose, query]);

  const labels = mac === false ? PC : MAC;

  return (
    <motion.div
      ref={root}
      layout
      transition={{ layout: reduce ? { duration: 0 } : openSpring(bounce) }}
      style={{ ...THEME, ...style, scale, borderRadius: 16, width: open ? width : "auto", maxWidth: "100%" }}
      onPointerDown={() => { if (!open) press(true); }}
      onPointerUp={() => press(false)}
      onPointerLeave={() => press(false)}
      className={`relative flex h-10 items-center overflow-hidden bg-[var(--cb-bg)] font-sans text-sm font-medium text-[var(--cb-text)] transition-colors duration-150 ${open ? "" : "hover:bg-[var(--cb-bg-hover)]"} ${className}`}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        {open ? (
          <motion.div
            key="field"
            className="flex w-full items-center gap-2.5 pl-3.5 pr-2.5"
            initial={{ opacity: 0, filter: "blur(4px)" }}
            animate={{ opacity: 1, filter: "blur(0px)", transition: { ...SWAP, delay: 0.06 } }}
            exit={{ opacity: 0, filter: "blur(4px)", transition: SWAP }}
            onAnimationStart={() => { if (takeFocus.current) input.current?.focus({ preventScroll: true }); }}
          >
            <SearchIcon />
            <input
              ref={input}
              value={query}
              onChange={(event) => updateQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  updateQuery("");
                  close();
                }
                if (event.key === "Enter" && query.trim()) onSearch?.(query.trim());
              }}
              onBlur={() => { if (!query) close(); }}
              placeholder={placeholder}
              aria-label={placeholder}
              className="min-w-0 flex-1 bg-transparent text-[var(--cb-strong)] outline-none placeholder:text-[var(--cb-placeholder)]"
            />
            <Key label="Esc" />
          </motion.div>
        ) : (
          <motion.button
            key="button"
            type="button"
            aria-label={`${typeof children === "string" ? children : placeholder} (${shortcut})`}
            aria-keyshortcuts={[...modifiers.map((modifier) => (modifier === "mod" ? (mac ? "Meta" : "Control") : modifier[0].toUpperCase() + modifier.slice(1))), key.toUpperCase()].join("+")}
            aria-expanded={false}
            onClick={(event) => openWith(event.isTrusted)}
            className="flex h-10 cursor-pointer select-none items-center gap-3 whitespace-nowrap pl-4 pr-2.5 outline-none focus-visible:ring-2 focus-visible:ring-accent"
            initial={{ opacity: 0, filter: "blur(4px)" }}
            animate={{ opacity: 1, filter: "blur(0px)", transition: { ...SWAP, delay: 0.06 } }}
            exit={{ opacity: 0, filter: "blur(4px)", transition: SWAP }}
          >
            <SearchIcon />
            {children}
            <span aria-hidden="true" className={`flex items-center gap-1 transition-opacity duration-200 ${mac === null ? "opacity-0" : ""}`}>
              {modifiers.map((modifier) => <Key key={modifier} label={labels[modifier]} on={held.mods.includes(modifier)} />)}
              <Key label={key.length === 1 ? key.toUpperCase() : key} on={held.key} />
            </span>
          </motion.button>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
