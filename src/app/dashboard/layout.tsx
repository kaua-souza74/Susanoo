"use client";

import { ReactNode, useEffect, useState } from "react";
import { ProgressiveImage } from "@/components/ui/progressive-image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  Check,
  Compass,
  Inbox,
  LogOut,
  Menu,
  MessageSquareText,
  Plus,
  Settings,
  Sun,
  Moon,
  ShoppingBag,
  Sparkles,
  User,
  WandSparkles,
  X,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useTheme } from "@/components/theme-provider";
import { isUserAdmin } from "@/lib/admin/access";
import { getProfileAccountType } from "@/lib/commerce/account-role";
import AccountDeletionGuard from "@/components/account/AccountDeletionGuard";

type UserType = "Comércio" | "Desenvolvedor";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [userType, setUserType] = useState<UserType>("Comércio");
  const [accountName, setAccountName] = useState("Minha conta");
  const [accountAvatarUrl, setAccountAvatarUrl] = useState<string | null>(null);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [globalToast, setGlobalToast] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  useEffect(() => {
    const flash = sessionStorage.getItem("susanoo_flash_toast");
    if (!flash) return;

    sessionStorage.removeItem("susanoo_flash_toast");
    const showTimer = window.setTimeout(() => setGlobalToast(flash), 0);
    const hideTimer = window.setTimeout(() => setGlobalToast(null), 3500);
    return () => {
      window.clearTimeout(showTimer);
      window.clearTimeout(hideTimer);
    };
  }, [pathname]);

  useEffect(() => {
    let active = true;
    let messageChannel: ReturnType<typeof supabase.channel> | null = null;

    const checkType = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!active) return;
      if (isUserAdmin(user)) {
        router.replace("/admin");
        return;
      }
      const type = user ? await getProfileAccountType(user.id) : null;
      if (!active) return;
      if (type) setUserType(type);
      if (user) {
        const { data: accountProfile } = await supabase
          .from("profiles")
          .select("name,avatar_url")
          .eq("id", user.id)
          .maybeSingle();
        if (!active) return;
        const fallbackName = user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split("@")[0] || "Minha conta";
        setAccountName(String(accountProfile?.name || fallbackName).trim() || "Minha conta");
        setAccountAvatarUrl(typeof accountProfile?.avatar_url === "string" ? accountProfile.avatar_url : null);
      } else {
        setAccountName("Minha conta");
        setAccountAvatarUrl(null);
      }
    };

    const listenForMessages = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!active || !session?.user?.id) return;

      const userId = session.user.id;
      messageChannel = supabase
        .channel(`user-chat-counter-${userId}-${crypto.randomUUID()}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (payload) => {
          const message = payload.new as { user_id?: string };
          if (message?.user_id !== userId && window.location.pathname !== "/chat") {
            setUnreadChatCount((current) => current + 1);
          }
        })
        .subscribe();
    };

    checkType();
    listenForMessages();
    window.addEventListener("profileTypeChanged", checkType);
    window.addEventListener("accountIdentityChanged", checkType);

    return () => {
      active = false;
      window.removeEventListener("profileTypeChanged", checkType);
      window.removeEventListener("accountIdentityChanged", checkType);
      if (messageChannel) supabase.removeChannel(messageChannel);
    };
  }, [router]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileMenuOpen(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [mobileMenuOpen]);

  const handleLogout = async () => {
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      window.location.replace("/");
    } catch {
      setGlobalToast("Não foi possível encerrar sua sessão. Tente novamente.");
    }
  };

  return (
    <div className="flex h-svh flex-col gap-2 rounded-[30px] bg-surface/35 p-2 font-sans text-foreground selection:bg-accent selection:text-white md:mx-3 md:my-3 md:h-[calc(100svh-1.5rem)] md:flex-row md:gap-3 md:rounded-[34px] md:bg-surface/45 md:p-3">
      <header className="flex h-16 shrink-0 items-center gap-2 rounded-[20px] bg-background px-3 shadow-sm backdrop-blur-xl md:hidden">
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          aria-label="Abrir menu"
          aria-expanded={mobileMenuOpen}
          className="flex h-10 w-10 items-center justify-center rounded-xl text-foreground/65 transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Menu className="h-5 w-5" />
        </button>
        {pathname !== "/dashboard" ? (
          <button
            type="button"
            onClick={() => router.back()}
            aria-label="Voltar"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-foreground/70 transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
        ) : null}
        <Link href="/profile" className={`ml-1 flex min-w-0 flex-1 items-center gap-2 rounded-xl px-2 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${pathname === "/profile" ? "bg-accent/10" : "hover:bg-foreground/5"}`} aria-label={`Abrir perfil de ${accountName}`}>
          <span className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-surface-border bg-surface text-foreground/70">
            {accountAvatarUrl ? <ProgressiveImage src={accountAvatarUrl} alt={`Foto de perfil de ${accountName}`} loading="eager" className="h-full w-full object-cover" /> : <User className="h-4 w-4" aria-hidden="true" />}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-xs font-bold text-foreground">{accountName}</span>
            <span className="block text-[10px] font-medium text-foreground/60">Meu perfil</span>
          </span>
        </Link>
      </header>

      <aside className="relative hidden w-20 shrink-0 md:block" aria-label="Navegação principal">
        <div className="group/sidebar absolute inset-y-0 left-0 z-[80] flex w-20 flex-col overflow-hidden rounded-[28px] bg-background py-4 shadow-[12px_0_40px_rgba(15,23,42,0.04)] backdrop-blur-xl transition-[width,box-shadow] duration-200 ease-out hover:w-64 hover:shadow-[18px_0_55px_rgba(15,23,42,0.12)] focus-within:w-64 focus-within:shadow-[18px_0_55px_rgba(15,23,42,0.12)] dark:shadow-[12px_0_40px_rgba(0,0,0,0.16)]">
          <SidebarContent userType={userType} pathname={pathname} accountName={accountName} accountAvatarUrl={accountAvatarUrl} unreadChatCount={pathname === "/chat" ? 0 : unreadChatCount} onLogout={handleLogout} compact />
        </div>
      </aside>

      <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-[24px] bg-background md:rounded-[28px]">
        {children}
      </main>

      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-[100] md:hidden" role="dialog" aria-modal="true" aria-label="Menu de navegação">
          <button type="button" className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setMobileMenuOpen(false)} aria-label="Fechar menu" />
          <div className="relative flex h-full w-[min(20rem,88vw)] flex-col rounded-r-[28px] bg-background p-4 shadow-2xl">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Fechar menu"
              className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-xl text-foreground/70 hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <X className="h-5 w-5" />
            </button>
            <SidebarContent userType={userType} pathname={pathname} accountName={accountName} accountAvatarUrl={accountAvatarUrl} unreadChatCount={pathname === "/chat" ? 0 : unreadChatCount} onLogout={handleLogout} onNavigate={() => setMobileMenuOpen(false)} />
          </div>
        </div>
      ) : null}

      {globalToast ? (
        <div className="fixed bottom-6 right-6 z-[120] flex max-w-sm items-center gap-3 rounded-2xl bg-surface/95 px-5 py-3.5 shadow-2xl ring-1 ring-emerald-500/30 backdrop-blur-md">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-500"><Check className="h-4 w-4" /></div>
          <p className="text-xs font-bold text-foreground md:text-sm">{globalToast}</p>
        </div>
      ) : null}
      <AccountDeletionGuard />
    </div>
  );
}

function SidebarContent({ userType, pathname, accountName, accountAvatarUrl, unreadChatCount, onLogout, onNavigate, compact = false }: { userType: UserType; pathname: string | null; accountName: string; accountAvatarUrl: string | null; unreadChatCount: number; onLogout: () => void; onNavigate?: () => void; compact?: boolean }) {
  const labelClass = compact ? "whitespace-nowrap opacity-0 transition-opacity duration-150 group-hover/sidebar:opacity-100 group-focus-within/sidebar:opacity-100" : "whitespace-nowrap";
  const profileLabelClass = compact
    ? "flex min-w-0 max-w-0 flex-col overflow-hidden whitespace-nowrap opacity-0 transition-[max-width,opacity] duration-150 group-hover/sidebar:max-w-40 group-hover/sidebar:opacity-100 group-focus-within/sidebar:max-w-40 group-focus-within/sidebar:opacity-100"
    : "flex min-w-0 flex-col whitespace-nowrap";

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col">
        <Link href="/profile" onClick={onNavigate} aria-label={`Abrir perfil de ${accountName}`} aria-current={pathname === "/profile" ? "page" : undefined} className={`mx-3 flex h-14 items-center gap-3 overflow-hidden rounded-2xl px-2.5 text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${pathname === "/profile" ? "bg-accent/10" : "hover:bg-foreground/5"}`}>
          <span className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-surface-border bg-surface text-foreground/70">
            {accountAvatarUrl ? <ProgressiveImage src={accountAvatarUrl} alt={`Foto de perfil de ${accountName}`} width={40} height={40} loading="eager" className="h-full w-full object-cover" /> : <User className="h-4 w-4" aria-hidden="true" />}
          </span>
          <span className={profileLabelClass}>
            <span className="truncate text-xs font-bold">{accountName}</span>
            <span className="mt-0.5 text-[10px] font-medium text-foreground/60">Meu perfil</span>
          </span>
        </Link>

        <nav className="custom-scrollbar mt-6 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-3">
          {userType === "Desenvolvedor" ? (
            <>
              <NavItem onNavigate={onNavigate} compact={compact} icon={<Sparkles className="h-5 w-5" />} label="Painel" active={pathname === "/dashboard"} href="/dashboard" />
              <NavItem onNavigate={onNavigate} compact={compact} icon={<Inbox className="h-5 w-5" />} label="Pedidos" active={Boolean(pathname === "/orders" || pathname === "/requests")} href="/orders" />
              <NavItem onNavigate={onNavigate} compact={compact} icon={<Compass className="h-5 w-5" />} label="Marketplace" active={pathname === "/marketplace"} href="/marketplace" />
              <NavItem onNavigate={onNavigate} compact={compact} icon={<ShoppingBag className="h-5 w-5" />} label="Minhas compras" active={pathname === "/projects" || Boolean(pathname?.startsWith("/projects/"))} href="/projects" />
              <NavItem onNavigate={onNavigate} compact={compact} icon={<Plus className="h-5 w-5" />} label="Publicar site" active={Boolean(pathname?.includes("/add-site"))} href="/dashboard/add-site" />
              <NavItem onNavigate={onNavigate} compact={compact} badge={unreadChatCount} icon={<MessageSquareText className="h-5 w-5" />} label="Chat" active={pathname === "/chat"} href="/chat" />
            </>
          ) : (
            <>
              <NavItem onNavigate={onNavigate} compact={compact} icon={<Compass className="h-5 w-5" />} label="Marketplace" active={pathname === "/marketplace"} href="/marketplace" />
              <NavItem onNavigate={onNavigate} compact={compact} icon={<User className="h-5 w-5" />} label="Profissionais" active={pathname === "/developers" || Boolean(pathname?.startsWith("/developers/"))} href="/developers" />
              <NavItem onNavigate={onNavigate} compact={compact} icon={<ShoppingBag className="h-5 w-5" />} label="Minhas compras" active={pathname === "/projects" || Boolean(pathname?.startsWith("/projects/"))} href="/projects" />
              <NavItem onNavigate={onNavigate} compact={compact} icon={<WandSparkles className="h-5 w-5" />} label="Solicitações" active={pathname === "/requests"} href="/requests" />
              <NavItem onNavigate={onNavigate} compact={compact} badge={unreadChatCount} icon={<MessageSquareText className="h-5 w-5" />} label="Chat" active={pathname === "/chat"} href="/chat" />
            </>
          )}

          <NavItem onNavigate={onNavigate} compact={compact} icon={<Calendar className="h-5 w-5" />} label="Progresso Integrado" active={Boolean(pathname === "/timeline" || pathname?.startsWith("/kanban/"))} href="/timeline" />
          <div className="mx-auto my-2 h-px w-8 bg-surface-border transition-[width] duration-150 group-hover/sidebar:w-full group-focus-within/sidebar:w-full" aria-hidden="true" />
          <NavItem onNavigate={onNavigate} compact={compact} icon={<Settings className="h-5 w-5" />} label="Configurações" active={pathname === "/settings"} href="/settings" />
          {userType === "Desenvolvedor" && <ThemeNavButton compact={compact} />}
        </nav>

      </div>

      <button type="button" onClick={onLogout} title={compact ? "Fazer logout" : undefined} aria-label="Fazer logout" className="mx-3 mt-2 flex h-12 items-center gap-3 overflow-hidden rounded-2xl px-3 text-sm font-bold text-foreground/65 transition-colors hover:bg-red-500/10 hover:text-red-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500">
        <LogOut className="h-5 w-5 shrink-0" />
        <span className={labelClass}>Fazer logout</span>
      </button>
    </>
  );
}

function NavItem({ icon, label, active = false, href, warning = false, badge = 0, compact = false, onNavigate }: { icon: ReactNode; label: string; active?: boolean; href: string; warning?: boolean; badge?: number; compact?: boolean; onNavigate?: () => void }) {
  const labelClass = compact
    ? "max-w-0 overflow-hidden whitespace-nowrap opacity-0 transition-[max-width,opacity] duration-150 group-hover/sidebar:max-w-48 group-hover/sidebar:opacity-100 group-focus-within/sidebar:max-w-48 group-focus-within/sidebar:opacity-100"
    : "whitespace-nowrap";
  const itemLayoutClass = compact
    ? "justify-center px-0 group-hover/sidebar:justify-between group-hover/sidebar:px-3 group-focus-within/sidebar:justify-between group-focus-within/sidebar:px-3"
    : "justify-between px-3";
  const iconLabelLayoutClass = compact
    ? "flex min-w-0 items-center gap-0 transition-[gap] duration-150 group-hover/sidebar:gap-3 group-focus-within/sidebar:gap-3"
    : "flex min-w-0 items-center gap-3";

  return (
    <Link href={href} onClick={onNavigate} aria-label={label} title={compact ? label : undefined} className={`group/item relative flex h-12 items-center overflow-hidden rounded-2xl text-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${itemLayoutClass} ${active ? "bg-accent/10 font-bold text-accent shadow-sm" : "font-medium text-foreground/70 hover:bg-foreground/5 hover:text-foreground"}`}>
      <span className={iconLabelLayoutClass}>
        <span className={`flex h-6 w-6 shrink-0 items-center justify-center ${active ? "text-accent" : "text-foreground/60 group-hover/item:text-foreground"}`}>{icon}</span>
        <span className={labelClass}>{label}</span>
      </span>
      {badge > 0 || warning ? (
        <span className={`${compact ? "absolute right-1 top-1" : "ml-2"} flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1 text-[9px] font-black text-white ${warning ? "bg-amber-500" : "bg-red-500"}`}>{warning ? "!" : badge > 99 ? "99+" : badge}</span>
      ) : null}
    </Link>
  );
}

function ThemeNavButton({ compact = false }: { compact?: boolean }) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";
  const label = isDark ? "Modo claro" : "Modo escuro";
  const labelClass = compact
    ? "max-w-0 overflow-hidden whitespace-nowrap opacity-0 transition-[max-width,opacity] duration-150 group-hover/sidebar:max-w-48 group-hover/sidebar:opacity-100 group-focus-within/sidebar:max-w-48 group-focus-within/sidebar:opacity-100"
    : "whitespace-nowrap";
  const layoutClass = compact
    ? "justify-center px-0 gap-0 group-hover/sidebar:justify-start group-hover/sidebar:px-3 group-hover/sidebar:gap-3 group-focus-within/sidebar:justify-start group-focus-within/sidebar:px-3 group-focus-within/sidebar:gap-3"
    : "justify-start gap-3 px-3";
  return (
    <button
      type="button"
      onClick={(event) => {
        const b = event.currentTarget.getBoundingClientRect();
        toggleTheme({ x: b.left + 24, y: b.top + b.height / 2 });
      }}
      aria-label={label}
      title={compact ? label : undefined}
      className={`group/item flex h-12 shrink-0 items-center overflow-hidden rounded-2xl text-sm font-medium text-foreground/70 transition-all hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${layoutClass}`}
    >
      <span className="flex h-6 w-6 shrink-0 items-center justify-center text-foreground/60 group-hover/item:text-foreground">
        {isDark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
      </span>
      <span className={labelClass}>{label}</span>
    </button>
  );
}
