"use client";

import { RichText, plainText } from "@/components/chat/RichText";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, Check, RefreshCw, ShoppingCart } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { ThemeToggle } from "@/components/theme-toggle";
import { useCart } from "@/components/CartContext";
import { loadVisibleNotifications, markOwnNotificationRead } from "@/lib/notifications.mjs";
import { Skeleton } from "@/components/ui/skeleton";
import { PullToRefresh } from "@/components/ui/pull-to-refresh";

type DashboardNotification = {
  id: string;
  title: string;
  content: string;
  type: string;
  created_at: string;
  read: boolean;
  user_id: string | null;
};

export function DashboardHeaderActions({ showCart = true }: { showCart?: boolean }) {
  const { items, setIsCartOpen } = useCart();
  const [notifications, setNotifications] = useState<DashboardNotification[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [notificationsError, setNotificationsError] = useState<string | null>(null);
  const [loadingNotifications, setLoadingNotifications] = useState(true);
  const [refreshingNotifications, setRefreshingNotifications] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [isGuest, setIsGuest] = useState(false);
  const userIdRef = useRef<string | null>(userId);
  const fetchInProgressRef = useRef(false);
  const dismissedGlobalNotificationIds = useRef<Set<string>>(new Set());
  userIdRef.current = userId;

  const refreshNotifications = useCallback(async (initialLoad = false): Promise<boolean> => {
    const requestedUserId = userIdRef.current;
    if (!requestedUserId || fetchInProgressRef.current) return false;

    fetchInProgressRef.current = true;
    if (initialLoad) setLoadingNotifications(true);
    else setRefreshingNotifications(true);

    try {
      const data = await loadVisibleNotifications(supabase, requestedUserId);
      if (userIdRef.current === requestedUserId) {
        setNotificationsError(null);
        setNotifications((data as DashboardNotification[]).filter((item) =>
          item.user_id !== null || !dismissedGlobalNotificationIds.current.has(item.id),
        ));
      }
      return true;
    } catch {
      if (userIdRef.current === requestedUserId) {
        setNotificationsError("Não foi possível carregar as notificações. Tente novamente.");
      }
      return false;
    } finally {
      fetchInProgressRef.current = false;
      if (userIdRef.current === requestedUserId) {
        setLoadingNotifications(false);
        setRefreshingNotifications(false);
      }
    }
  }, []);

  useEffect(() => {
    let active = true;
    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) setNotificationsError("Não foi possível verificar a sessão das notificações.");
      const nextUserId = data.session?.user.id ?? null;
      setUserId(nextUserId);
      setIsGuest(!nextUserId && !error);
      if (!nextUserId) setLoadingNotifications(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => { if (active) { setUserId(session?.user.id ?? null); setIsGuest(!session); } });
    return () => { active = false; data.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | null = null;
    if (!userId) {
      setNotifications([]);
      setNotificationsError(null);
      setLoadingNotifications(false);
      return;
    }

    try {
      dismissedGlobalNotificationIds.current = new Set(JSON.parse(localStorage.getItem(`susanoo_dismissed_notifications_${userId}`) || "[]"));
    } catch {
      dismissedGlobalNotificationIds.current = new Set();
    }

    // DashboardHeaderActions can be rendered in the mobile header, sidebar and
    // page header at the same time. Each instance needs its own channel topic;
    // Supabase reuses channels with the same topic and rejects handlers added
    // after the first instance has already subscribed.
    const channelInstanceId = crypto.randomUUID();
    channel = supabase
      .channel(`dashboard-header-notifications-${userId}-${channelInstanceId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications" }, () => { void refreshNotifications(); })
      .subscribe();

    void refreshNotifications(true);
    const onVisible = () => { if (document.visibilityState === "visible") void refreshNotifications(); };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      if (channel) supabase.removeChannel(channel);
    };
  }, [refreshNotifications, userId]);

  const markAsRead = async (id: string) => {
    const notification = notifications.find((item) => item.id === id);
    if (!notification) return;

    // A broadcast has one shared read flag, so dismiss it only in this view.
    if (notification.user_id === null) {
      dismissedGlobalNotificationIds.current.add(id);
      if (userId) { try { localStorage.setItem(`susanoo_dismissed_notifications_${userId}`, JSON.stringify([...dismissedGlobalNotificationIds.current])); } catch { /* In-memory dismissal still works in this tab. */ } }
      setNotifications((current) => {
        const next = current.filter((item) => item.id !== id);
        if (next.length === 0) setShowNotifications(false);
        return next;
      });
      return;
    }

    try {
      if (!userId) throw new Error("Sessão ausente.");
      await markOwnNotificationRead(supabase, userId, id);
      setNotifications((current) => {
        const next = current.filter((item) => item.id !== id);
        if (next.length === 0) setShowNotifications(false);
        return next;
      });
    } catch { setNotificationsError("Não foi possível marcar esta notificação como lida."); }
  };

  const hasUnread = notifications.some((notification) => !notification.read);

  // Fecha o painel ao clicar fora dele (ou apertar Esc).
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!showNotifications) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setShowNotifications(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setShowNotifications(false); };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
  }, [showNotifications]);

  return (
    <div ref={rootRef} className="relative flex items-center gap-1.5 rounded-2xl bg-surface/80 p-1.5 shadow-[0_10px_35px_rgba(15,23,42,0.08)] backdrop-blur-xl dark:shadow-black/20">
      <ThemeToggle className="h-10 w-10" />

      {isGuest ? null : <button
        type="button"
        onClick={() => {
          if (!showNotifications) void refreshNotifications();
          setShowNotifications(!showNotifications);
        }}
        aria-label="Abrir notificações"
        aria-expanded={showNotifications}
        className="relative flex h-10 w-10 items-center justify-center rounded-xl text-foreground/70 transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <Bell className="h-[18px] w-[18px]" />
        {hasUnread ? <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-accent ring-2 ring-surface" /> : null}
      </button>}

      {showCart ? (
        <button
          type="button"
          onClick={() => setIsCartOpen(true)}
          aria-label={`Abrir carrinho com ${items.length} ${items.length === 1 ? "item" : "itens"}`}
          className="relative flex h-10 w-10 items-center justify-center rounded-xl text-foreground/70 transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <ShoppingCart className="h-[18px] w-[18px]" />
          {items.length > 0 ? (
            <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[9px] font-bold tabular-nums text-white ring-2 ring-surface">
              {items.length > 99 ? "99+" : items.length}
            </span>
          ) : null}
        </button>
      ) : null}

      {showNotifications ? (
        <div className="absolute right-0 top-[calc(100%+0.65rem)] z-[100] w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-3xl bg-surface p-2 shadow-2xl ring-1 ring-foreground/10">
          <div className="flex items-center justify-between px-3 pb-2 pt-2">
            <div>
              <h2 className="text-sm font-bold text-foreground">Notificações</h2>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void refreshNotifications()}
                disabled={!userId || loadingNotifications || refreshingNotifications}
                aria-label="Atualizar notificações"
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-foreground/55 transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshingNotifications ? "motion-safe:animate-spin" : ""}`} aria-hidden="true" />
              </button>
              <span className="rounded-full bg-foreground/5 px-2 py-1 text-[10px] font-bold text-foreground/60">
                {notifications.length}
              </span>
            </div>
          </div>

          <PullToRefresh
            onRefresh={() => refreshNotifications()}
            disabled={loadingNotifications || refreshingNotifications}
            regionLabel="Lista de notificações"
            className="max-h-72"
            contentClassName="flex flex-col gap-1"
            enableMouseDrag
          >
            {notificationsError && notifications.length === 0 ? (
              <div role="alert" className="p-4 text-xs text-red-500">
                {notificationsError}
                <button type="button" onClick={() => void refreshNotifications()} className="ml-2 cursor-pointer underline">Tentar novamente</button>
              </div>
            ) : (
              <>
                {notificationsError ? (
                  <div role="alert" className="rounded-xl bg-red-500/10 p-3 text-xs text-red-500">
                    {notificationsError}
                    <button type="button" onClick={() => void refreshNotifications()} className="ml-2 cursor-pointer underline">Tentar novamente</button>
                  </div>
                ) : null}

                {loadingNotifications ? (
                  <div role="status" aria-label="Carregando notificações" aria-busy="true" className="space-y-3 p-4">
                    <Skeleton className="h-3 w-2/3" />
                    <Skeleton className="h-3 w-full" />
                    <Skeleton className="h-3 w-4/5" />
                  </div>
                ) : notifications.length === 0 ? (
                  <p className="rounded-2xl bg-background/70 px-4 py-8 text-center text-xs font-medium text-foreground/60">
                    Nenhuma notificação por enquanto.
                  </p>
                ) : notifications.map((notification) => {
                  const purchaseProjectId = /^marketplace_purchase:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(notification.type)?.[1];
                  return (
                  <div
                    key={notification.id}
                    className={`rounded-2xl p-3 transition-colors ${notification.read ? "bg-transparent opacity-60" : "bg-accent/8"}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className={`truncate text-xs font-bold ${notification.read ? "text-foreground" : "text-accent"}`}>
                          {plainText(notification.title)}
                        </p>
                        <div className="mt-1 text-[11px] leading-relaxed text-foreground/70"><RichText text={notification.content} /></div>
                      </div>
                      {!notification.read ? (
                        <button
                          type="button"
                          onClick={() => markAsRead(notification.id)}
                          aria-label={`Dispensar notificação: ${notification.title}`}
                          className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl text-emerald-500 transition-colors hover:bg-emerald-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                      ) : null}
                    </div>
                    {purchaseProjectId ? (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Link
                          href="/projects"
                          onClick={() => { void markAsRead(notification.id); }}
                          className="rounded-lg bg-accent px-3 py-2 text-[10px] font-bold text-white transition-colors hover:bg-accent/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          Ver Minhas Compras
                        </Link>
                        <Link
                          href={`/timeline?project=${encodeURIComponent(purchaseProjectId)}`}
                          onClick={() => { void markAsRead(notification.id); }}
                          className="rounded-lg border border-surface-border px-3 py-2 text-[10px] font-bold text-foreground/70 transition-colors hover:border-accent/35 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          Acompanhar
                        </Link>
                      </div>
                    ) : null}
                    <time className="mt-2 block text-[9px] font-medium text-foreground/45">
                      {new Date(notification.created_at).toLocaleString("pt-BR")}
                    </time>
                  </div>
                  );
                })}
              </>
            )}
          </PullToRefresh>
        </div>
      ) : null}
    </div>
  );
}
