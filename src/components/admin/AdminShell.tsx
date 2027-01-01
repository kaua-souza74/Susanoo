"use client";
import { ReactNode, useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  LayoutDashboard, Users, MessageSquareText, LogOut, LayoutList, Rocket, Plus, Clock, Bell, Menu, X, Zap,
  WandSparkles, BadgeCheck, ChevronRight, Headset, FolderKanban, Store, UserRound, Settings, SlidersHorizontal, ShoppingBag, Receipt, Wallet, UserCheck, Star, CalendarClock } from "lucide-react";
import { motion, AnimatePresence, MotionConfig } from "framer-motion";
import { supabase } from "@/lib/supabase";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "@/components/theme-toggle";

type NavLeaf = { label: string; href: string; icon: ReactNode; badgeKey?: BadgeKey; exact?: boolean };
type NavGroup = { id: string; label: string; icon: ReactNode; items: NavLeaf[] };
type BadgeKey = "chat" | "tasks" | "notifications";

const ICON = "h-[18px] w-[18px]";

const OVERVIEW: NavLeaf = { label: "Visão geral", href: "/admin", icon: <LayoutDashboard className={ICON} />, exact: true };

const GROUPS: NavGroup[] = [
  {
    id: "relationship",
    label: "Atendimento",
    icon: <Headset className={ICON} />,
    items: [
      { label: "Clientes", href: "/admin/clients", icon: <Users className={ICON} /> },
      { label: "Candidaturas", href: "/admin/candidaturas", icon: <UserCheck className={ICON} /> },
      { label: "Avaliações", href: "/admin/avaliacoes", icon: <Star className={ICON} /> },
      { label: "Compras", href: "/admin/purchases", icon: <Receipt className={ICON} /> },
      { label: "Planos mensais", href: "/admin/plans", icon: <CalendarClock className={ICON} /> },
      { label: "Repasses", href: "/admin/payouts", icon: <Wallet className={ICON} /> },
      { label: "Mensagens", href: "/admin/chat", icon: <MessageSquareText className={ICON} />, badgeKey: "chat" },
      { label: "Notificações", href: "/admin/notifications", icon: <Bell className={ICON} />, badgeKey: "notifications" },
    ],
  },
  {
    id: "projects",
    label: "Projetos",
    icon: <FolderKanban className={ICON} />,
    items: [
      { label: "Sites personalizados", href: "/admin/requests", icon: <WandSparkles className={ICON} /> },
      { label: "Tarefas", href: "/admin/tasks", icon: <LayoutList className={ICON} />, badgeKey: "tasks" },
      { label: "Cronograma", href: "/admin/timeline", icon: <Clock className={ICON} /> },
    ],
  },
  {
    id: "catalog",
    label: "Catálogo",
    icon: <Store className={ICON} />,
    items: [
      { label: "Adicionar site", href: "/admin/add-site", icon: <Plus className={ICON} /> },
      { label: "Deploy e publicação", href: "/admin/deploy", icon: <Rocket className={ICON} /> },
      { label: "Ver marketplace", href: "/admin/marketplace-view", icon: <ShoppingBag className={ICON} /> },
      { label: "Moderação do marketplace", href: "/admin/marketplace", icon: <BadgeCheck className={ICON} /> },
    ],
  },
  {
    id: "system",
    label: "Sistema",
    icon: <Settings className={ICON} />,
    items: [
      { label: "Configurações", href: "/admin/settings", icon: <SlidersHorizontal className={ICON} /> },
    ],
  },
];

const OPEN_GROUPS_KEY = "susanoo_admin_nav_groups";

function isActive(pathname: string | null, item: NavLeaf) {
  if (!pathname) return false;
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}

type AdminIdentity = { name: string; email: string; avatar_url: string | null };

export default function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [unreadChat, setUnreadChat] = useState(0);
  const [unreadTasks, setUnreadTasks] = useState(0);
  const [unreadMarketplaceNotifications, setUnreadMarketplaceNotifications] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [railHovered, setRailHovered] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({ relationship: true, projects: true, catalog: true });
  const [identity, setIdentity] = useState<AdminIdentity | null>(null);

  const badges: Record<BadgeKey, number> = { chat: unreadChat, tasks: unreadTasks, notifications: unreadMarketplaceNotifications };

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(OPEN_GROUPS_KEY) || "null");
      if (saved && typeof saved === "object") queueMicrotask(() => setOpenGroups(prev => ({ ...prev, ...saved })));
    } catch { /* ignore malformed preference */ }
  }, []);

  const toggleGroup = (id: string) => {
    setOpenGroups(prev => {
      const next = { ...prev, [id]: !prev[id] };
      localStorage.setItem(OPEN_GROUPS_KEY, JSON.stringify(next));
      return next;
    });
  };

  const loadIdentity = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession();
    const user = session?.user;
    if (!user) return;
    const { data } = await supabase.from("profiles").select("name, avatar_url").eq("id", user.id).maybeSingle();
    setIdentity({
      name: data?.name || user.user_metadata?.name || user.email?.split("@")[0] || "Administrador",
      email: user.email || "",
      avatar_url: data?.avatar_url || user.user_metadata?.avatar_url || null,
    });
  }, []);

  useEffect(() => {
    const initial = window.setTimeout(() => void loadIdentity(), 0);
    const refresh = () => void loadIdentity();
    window.addEventListener("accountIdentityChanged", refresh);
    return () => { window.clearTimeout(initial); window.removeEventListener("accountIdentityChanged", refresh); };
  }, [loadIdentity]);

  useEffect(() => {
    let active = true;
    let fetching = false;
    const refreshMarketplaceNotifications = async () => {
      if (fetching) return;
      fetching = true;
      try {
        const response = await fetch("/api/admin/notifications", { cache: "no-store" });
        if (!response.ok) return;
        const result = await response.json();
        if (active) {
          const unread = (result.notifications ?? []).filter((notification: { type?: string; read?: boolean }) =>
            (notification.type === "marketplace_submission" || notification.type === "payout_request") && notification.read === false,
          ).length;
          setUnreadMarketplaceNotifications(unread);
        }
      } catch {
        // O contador é auxiliar; a central continua disponível se a consulta falhar.
      } finally {
        fetching = false;
      }
    };

    const initialLoad = window.setTimeout(() => void refreshMarketplaceNotifications(), 0);
    const refreshTimer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refreshMarketplaceNotifications();
    }, 30000);
    const channel = supabase.channel(`admin-marketplace-notifications-${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications" }, () => {
        void refreshMarketplaceNotifications();
      })
      .subscribe();

    return () => {
      active = false;
      window.clearTimeout(initialLoad);
      window.clearInterval(refreshTimer);
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
     queueMicrotask(() => {
       if (pathname?.includes('/admin/chat')) setUnreadChat(0);
       if (pathname?.includes('/admin/tasks')) setUnreadTasks(0);
     });

     const ch = supabase.channel(`admin-notifs-${crypto.randomUUID()}`)
       .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, () => {
           if (!pathname?.includes('/admin/chat')) setUnreadChat(prev => prev + 1);
       })
       .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'tasks' }, () => {
           if (!pathname?.includes('/admin/tasks')) setUnreadTasks(prev => prev + 1);
       }).subscribe();
     return () => { supabase.removeChannel(ch); }
  }, [pathname]);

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
        const response = await fetch("/api/admin/session", { method: "DELETE", cache: "no-store" });
        if (!response.ok) throw new Error("Não foi possível encerrar a sessão administrativa.");
        const { error } = await supabase.auth.signOut();
        if (error) throw error;
        window.location.replace("/admin/login");
      } catch {
        window.location.reload();
      }
  };

  const renderNav = (expanded: boolean) => (
    <>
      <NavItem item={OVERVIEW} active={isActive(pathname, OVERVIEW)} expanded={expanded} />
      {GROUPS.map(group => {
        const groupActive = group.items.some(item => isActive(pathname, item));
        const groupBadge = group.items.reduce((sum, item) => sum + (item.badgeKey ? badges[item.badgeKey] : 0), 0);
        // Collapsed rail always lists every icon; groups only fold when the labels are visible.
        const open = !expanded || openGroups[group.id] !== false || false;
        return (
          <div key={group.id} className="mt-3">
            {expanded ? (
              <button
                type="button"
                onClick={() => toggleGroup(group.id)}
                aria-expanded={open}
                className="flex h-7 w-full items-center gap-2 rounded-md px-2.5 text-[11px] font-medium text-foreground/55 transition-colors hover:text-foreground/70"
              >
                <motion.span animate={{ rotate: open ? 90 : 0 }} transition={{ duration: 0.18 }} className="flex">
                  <ChevronRight className="h-3 w-3" />
                </motion.span>
                <span className="flex-1 text-left">{group.label}</span>
                {!open && groupBadge > 0 && <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-label={`${groupBadge} pendências`} />}
                {!open && groupActive && groupBadge === 0 && <span className="h-1.5 w-1.5 rounded-full bg-foreground/40" aria-hidden="true" />}
              </button>
            ) : (
              <div className="mx-auto my-1 h-px w-6 bg-surface-border" aria-hidden="true" />
            )}
            <AnimatePresence initial={false}>
              {open && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  className="overflow-hidden"
                >
                  <div className={`flex flex-col gap-0.5 ${expanded ? "relative ml-[17px] border-l border-surface-border pl-2 pt-0.5" : ""}`}>
                    {group.items.map(item => (
                      <NavItem key={item.href} item={item} active={isActive(pathname, item)} expanded={expanded} badge={item.badgeKey ? badges[item.badgeKey] : 0} />
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </>
  );

  const profileActive = pathname?.startsWith("/admin/profile");

  return (
    <MotionConfig>
    <div className="admin-theme flex h-svh flex-col bg-background font-sans text-foreground transition-colors duration-300 md:flex-row">
      <aside
        onMouseEnter={() => setRailHovered(true)}
        onMouseLeave={() => setRailHovered(false)}
        onFocus={() => setRailHovered(true)}
        onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setRailHovered(false); }}
        className={`absolute z-50 hidden h-full shrink-0 flex-col overflow-hidden border-r border-surface-border bg-background transition-[width,box-shadow] duration-200 ease-out md:flex ${railHovered ? "w-[248px] shadow-2xl shadow-black/40" : "w-16"}`}
      >
        <div className="flex h-14 shrink-0 items-center gap-3 border-b border-surface-border px-[14px]">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-foreground text-background"><Zap className="h-4 w-4 fill-current" /></span>
          <div className={`min-w-0 transition-opacity duration-150 ${railHovered ? "opacity-100" : "opacity-0"}`}>
            <p className="truncate text-sm font-semibold leading-none">Susanoo</p>
            <p className="mt-1 flex items-center gap-1.5 text-[11px] text-foreground/60"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Administração</p>
          </div>
        </div>

        <nav aria-label="Navegação administrativa" className="custom-scrollbar min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 py-3">
          {renderNav(railHovered)}
        </nav>

        <div className="shrink-0 border-t border-surface-border p-3">
          <Link
            href="/admin/profile"
            title={railHovered ? undefined : "Meu perfil"}
            className={`flex h-10 items-center gap-2.5 rounded-lg px-[5px] transition-colors ${profileActive ? "bg-foreground/[0.08]" : "hover:bg-foreground/[0.05]"}`}
          >
            <Avatar identity={identity} size={30} />
            <span className={`min-w-0 flex-1 transition-opacity duration-150 ${railHovered ? "opacity-100" : "opacity-0"}`}>
              <span className="block truncate text-[13px] font-medium leading-tight">{identity?.name ?? "Meu perfil"}</span>
              <span className="block truncate text-[11px] leading-tight text-foreground/60">{identity?.email ?? "Administrador"}</span>
            </span>
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            title={railHovered ? undefined : "Sair"}
            className="mt-1 flex h-9 w-full items-center gap-3 rounded-lg px-[11px] text-[13px] text-foreground/65 transition-colors hover:bg-red-500/10 hover:text-red-500"
          >
            <LogOut className={`${ICON} shrink-0`} />
            <span className={`whitespace-nowrap transition-opacity duration-150 ${railHovered ? "opacity-100" : "opacity-0"}`}>Sair</span>
          </button>
        </div>
      </aside>

      <div className="hidden w-16 shrink-0 md:block" />

      <main className="flex h-svh min-w-0 flex-1 flex-col overflow-hidden bg-background transition-colors duration-300">
         <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-surface-border px-3 md:hidden">
           <button type="button" onClick={() => setMobileMenuOpen(true)} aria-label="Abrir menu administrativo" aria-expanded={mobileMenuOpen} className="flex h-9 w-9 items-center justify-center rounded-lg text-foreground/60 hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
             <Menu className="h-5 w-5" />
           </button>
           <Link href="/admin" className="flex min-w-0 flex-1 items-center gap-2 text-sm font-semibold">
             <span className="flex h-7 w-7 items-center justify-center rounded-md bg-foreground text-background"><Zap className="h-3.5 w-3.5 fill-current" /></span>
             <span className="truncate">Susanoo Admin</span>
           </Link>
           <ThemeToggle className="h-9 w-9" />
         </header>
         <header className="hidden h-14 shrink-0 items-center justify-between px-8 md:flex">
           <div className="text-sm text-foreground/60">Painel administrativo</div>
           <div className="flex items-center gap-4">
             <ThemeToggle />
           </div>
         </header>
         {children}
      </main>

      <AnimatePresence>
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-[120] md:hidden" role="dialog" aria-modal="true" aria-label="Menu administrativo">
          <motion.button initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} type="button" aria-label="Fechar menu" onClick={() => setMobileMenuOpen(false)} className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
          <motion.aside initial={{ x: "-100%" }} animate={{ x: 0 }} exit={{ x: "-100%" }} transition={{ type: "spring", stiffness: 420, damping: 40 }} className="relative flex h-full w-[min(18rem,86vw)] flex-col border-r border-surface-border bg-background p-3 shadow-2xl">
            <div className="flex items-center justify-between gap-3 px-1 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-foreground text-background"><Zap className="h-4 w-4 fill-current" /></span>
                <div><p className="text-sm font-semibold leading-none">Susanoo</p><p className="mt-1 text-[11px] text-foreground/60">Administração</p></div>
              </div>
              <button type="button" onClick={() => setMobileMenuOpen(false)} aria-label="Fechar menu" className="flex h-9 w-9 items-center justify-center rounded-lg text-foreground/65 hover:bg-foreground/5 hover:text-foreground"><X className="h-5 w-5" /></button>
            </div>
            <nav onClick={event => { if ((event.target as HTMLElement).closest("a")) setMobileMenuOpen(false); }} className="custom-scrollbar min-h-0 flex-1 overflow-y-auto">
              {renderNav(true)}
            </nav>
            <div className="border-t border-surface-border pt-2">
              <Link href="/admin/profile" onClick={() => setMobileMenuOpen(false)} className="flex h-11 items-center gap-2.5 rounded-lg px-1.5 hover:bg-foreground/5">
                <Avatar identity={identity} size={30} />
                <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{identity?.name ?? "Meu perfil"}</span><span className="block truncate text-[11px] text-foreground/60">{identity?.email}</span></span>
              </Link>
              <button type="button" onClick={handleLogout} className="flex h-10 w-full items-center gap-3 rounded-lg px-2.5 text-[13px] text-foreground/65 hover:bg-red-500/10 hover:text-red-500"><LogOut className={ICON} /> Sair</button>
            </div>
          </motion.aside>
        </div>
      ) : null}
      </AnimatePresence>
    </div>
    </MotionConfig>
  );
}

function Avatar({ identity, size }: { identity: AdminIdentity | null; size: number }) {
  return (
    <span style={{ width: size, height: size }} className="flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-foreground/[0.08] text-[11px] font-semibold uppercase text-foreground/60">
      {identity?.avatar_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={identity.avatar_url} alt={identity.name ? `Foto de perfil de ${identity.name}` : "Foto de perfil do administrador"} className="h-full w-full object-cover" />
      ) : identity?.name ? identity.name.slice(0, 2) : <UserRound className="h-4 w-4" />}
    </span>
  );
}

function NavItem({ item, active, expanded, badge = 0 }: { item: NavLeaf; active: boolean; expanded: boolean; badge?: number }) {
  return (
    <Link
      href={item.href}
      title={expanded ? undefined : item.label}
      aria-current={active ? "page" : undefined}
      className={`relative flex h-9 items-center gap-3 rounded-lg px-[11px] text-[13px] transition-colors ${active ? "text-foreground" : "text-foreground/70 hover:bg-foreground/[0.05] hover:text-foreground"}`}
    >
      {active && <motion.span layoutId={`admin-nav-active-${expanded ? "x" : "r"}`} className="absolute inset-0 rounded-lg bg-foreground/[0.08]" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
      <span className="relative shrink-0">
        {item.icon}
        {badge > 0 && !expanded && <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-accent ring-2 ring-background" />}
      </span>
      <span className={`relative flex-1 truncate whitespace-nowrap transition-opacity duration-150 ${expanded ? "opacity-100" : "opacity-0"} ${active ? "font-medium" : ""}`}>{item.label}</span>
      {badge > 0 && expanded && (
        <span className="relative flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1.5 text-[10px] font-semibold tabular-nums text-white">{badge > 99 ? "99+" : badge}</span>
      )}
    </Link>
  );
}
