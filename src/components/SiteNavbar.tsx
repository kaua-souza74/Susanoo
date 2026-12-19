"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { usePathname } from "next/navigation";

const NAV_LINKS = [
  ["Como funciona", "/tutorial"],
  ["Modelos de site", "/marketplace"],
  ["Para desenvolvedores", "/sou-desenvolvedor"],
  ["FAQ", "/faq"],
] as const;
import { Menu, X } from "lucide-react";

export function SiteNavbar() {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileMenuOpen(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [mobileMenuOpen]);

  if (pathname !== "/" && pathname !== "/tutorial" && pathname !== "/faq") {
    return null;
  }

  return (
    <nav className="fixed top-0 z-[100] w-full p-3 md:p-6" aria-label="Navegação principal">
      <div className="max-w-7xl mx-auto flex items-center justify-between bg-surface/40 backdrop-blur-2xl border border-surface-border p-2.5 px-4 md:p-3 md:px-6 rounded-2xl md:rounded-3xl shadow-2xl hover:border-accent/20 transition-all duration-500">
        <Link href="/" className="flex items-center cursor-pointer">
          <Logo size="sm" />
        </Link>
        <div className="hidden lg:flex items-center gap-7">
          {NAV_LINKS.map(([label, href]) => (
            <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined} className="text-[13px] font-bold uppercase tracking-widest opacity-70 transition-opacity hover:opacity-100 focus-visible:opacity-100">{label}</Link>
          ))}
        </div>
        <div className="flex items-center gap-2 md:gap-4">
          <Link href="/login" className="hidden text-[13px] font-black uppercase tracking-widest opacity-80 hover:opacity-100 md:inline">Entrar</Link>
          <Link
            href="/register?role=client"
            className="inline-flex h-10 items-center rounded-2xl bg-accent px-4 text-[11px] font-black uppercase tracking-wider text-white shadow-xl shadow-accent/20 transition-all hover:scale-[1.03] active:scale-95 md:px-5"
          >
            Quero meu site
          </Link>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((current) => !current)}
            aria-label={mobileMenuOpen ? "Fechar menu" : "Abrir menu"}
            aria-expanded={mobileMenuOpen}
            aria-controls="site-mobile-menu"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-foreground/5 text-foreground transition-colors hover:bg-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent lg:hidden"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileMenuOpen ? (
        <div id="site-mobile-menu" className="mx-auto mt-2 flex max-w-7xl flex-col gap-1 rounded-2xl border border-surface-border bg-surface/95 p-2 shadow-2xl backdrop-blur-2xl lg:hidden">
          {NAV_LINKS.map(([label, href]) => (
            <Link key={href} href={href} onClick={() => setMobileMenuOpen(false)} aria-current={pathname === href ? "page" : undefined} className={`rounded-xl px-4 py-3 text-sm font-black transition-colors ${pathname === href ? "bg-accent/10 text-accent" : "text-foreground/60 hover:bg-foreground/5 hover:text-foreground"}`}>
              {label}
            </Link>
          ))}
          <Link href="/login" onClick={() => setMobileMenuOpen(false)} className="mt-1 rounded-xl bg-foreground px-3 py-3 text-center text-xs font-black text-background">Entrar</Link>
        </div>
      ) : null}
    </nav>
  );
}
