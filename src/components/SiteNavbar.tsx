"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, useMotionValueEvent, useScroll } from "framer-motion";
import { Menu, X } from "lucide-react";
import { trackRouteChange } from "@/components/BackButton";
import { Wordmark } from "@/components/wordmark";

const NAV_LINKS = [
  ["Como funciona", "/tutorial"],
  ["Modelos", "/modelos"],
  ["Para desenvolvedores", "/sou-desenvolvedor"],
  ["Dúvidas", "/faq"],
] as const;

const PUBLIC_PATHS = ["/", "/tutorial", "/planos", "/quem-somos", "/faq", "/sou-desenvolvedor", "/termos", "/modelos", "/privacidade", "/acordo-desenvolvedor"];

/** `always` mostra a barra fora das páginas públicas (vitrine aberta para visitantes). */
export function SiteNavbar({ always = false }: { always?: boolean }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const anchor = useRef(0);
  const { scrollY, scrollYProgress } = useScroll();

  useEffect(() => trackRouteChange(pathname), [pathname]);

  // Some ao descer e volta assim que a pessoa sobe.
  useMotionValueEvent(scrollY, "change", (y) => {
    if (y < 120) { anchor.current = y; setHidden(false); return; }
    if (Math.abs(y - anchor.current) < 12) return;
    setHidden(y > anchor.current);
    anchor.current = y;
  });

  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [open]);

  if (!always && !PUBLIC_PATHS.includes(pathname)) return null;

  return (
    <>
    {/* Na vitrine quem rola é um painel interno, então a barra da página não se aplica. */}
    {always ? null : <motion.div aria-hidden="true" style={{ scaleX: scrollYProgress }} className="pointer-events-none fixed inset-x-0 top-0 z-[101] h-[3px] origin-left bg-accent" />}
    <nav
      aria-label="Navegação principal"
      className={`fixed inset-x-0 top-3 z-[100] mx-auto w-[calc(100%-1.5rem)] max-w-4xl transition-transform duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] has-focus-visible:translate-y-0 ${hidden && !open ? "-translate-y-20" : "translate-y-0"}`}
    >
      <div className="flex h-12 items-center justify-between rounded-full border border-surface-border bg-background/85 pl-5 pr-1.5 backdrop-blur-xl">
        <Link href="/" className="rounded-sm py-2 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent">
          <Wordmark className="h-[9px]" />
        </Link>
        <div className="hidden items-center gap-6 md:flex">
          {NAV_LINKS.map(([label, href]) => (
            <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined} className="text-[13px] font-medium text-foreground/65 transition-colors duration-150 hover:text-foreground aria-[current=page]:text-foreground">
              {label}
            </Link>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <Link href="/login" className="hidden px-3 text-[13px] font-medium text-foreground/65 transition-colors duration-150 hover:text-foreground sm:block">Entrar</Link>
          <Link href="/register?role=client" className="inline-flex h-9 items-center rounded-full bg-foreground px-4 text-[13px] font-semibold text-background transition-transform duration-150 active:scale-[0.97]">
            Quero meu site
          </Link>
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-label={open ? "Fechar menu" : "Abrir menu"}
            aria-expanded={open}
            aria-controls="site-mobile-menu"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-foreground focus-visible:outline-2 focus-visible:outline-accent md:hidden"
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>
      {open ? (
        <div id="site-mobile-menu" className="mt-2 flex flex-col rounded-3xl border border-surface-border bg-background p-2 md:hidden">
          {[...NAV_LINKS, ["Entrar", "/login"] as const].map(([label, href]) => (
            <Link key={href} href={href} onClick={() => setOpen(false)} aria-current={pathname === href ? "page" : undefined} className="rounded-2xl px-4 py-3 text-base font-medium text-foreground/75 active:bg-foreground/5 aria-[current=page]:text-foreground">
              {label}
            </Link>
          ))}
        </div>
      ) : null}
    </nav>
    </>
  );
}
