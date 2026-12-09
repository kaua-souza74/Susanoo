"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff } from "lucide-react";
import { playNotificationSound } from "@/lib/utils";

const ALERTS_KEY = "susanoo_chat_alerts";

export function ChatNotificationSettings({ variant = "inline" }: { variant?: "inline" | "menu" }) {
  const [permission, setPermission] = useState<string>("default");
  const [enabled, setEnabled] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPermission("Notification" in window ? Notification.permission : "unsupported");
      setEnabled(localStorage.getItem(ALERTS_KEY) !== "false");
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const enable = async () => {
    setError(false);
    try {
      localStorage.setItem(ALERTS_KEY, "true");
      setEnabled(true);
      playNotificationSound();
      if ("Notification" in window && Notification.permission === "default") setPermission(await Notification.requestPermission());
    } catch { setError(true); }
  };

  const disable = () => {
    localStorage.setItem(ALERTS_KEY, "false");
    setEnabled(false);
  };

  if (variant === "menu") {
    const on = enabled && permission !== "denied";
    return (
      <>
        <button
          role="menuitemcheckbox"
          aria-checked={on}
          type="button"
          onClick={() => (on ? disable() : void enable())}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-foreground/80 hover:bg-foreground/5"
        >
          {on ? <Bell className="h-4 w-4 text-foreground/60" /> : <BellOff className="h-4 w-4 text-foreground/60" />}
          <span className="flex-1">Alertas de mensagens</span>
          <span className={`relative h-4 w-7 rounded-full transition-colors ${on ? "bg-accent" : "bg-foreground/15"}`} aria-hidden="true">
            <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white shadow transition-transform duration-200 ${on ? "translate-x-3.5" : "translate-x-0.5"}`} />
          </span>
        </button>
        {permission === "denied" && <p className="px-2.5 pb-1.5 text-[11px] leading-snug text-foreground/60">Bloqueadas pelo navegador. Libere nas configurações do site.</p>}
        {error && <p role="alert" className="px-2.5 pb-1.5 text-[11px] text-red-500">Não foi possível ativar os alertas.</p>}
      </>
    );
  }

  return <div className="mb-3 text-xs text-foreground/65">
    {permission !== "denied" && <button type="button" onClick={() => void enable()} className="rounded-lg border border-surface-border px-3 py-2 font-semibold">{permission === "granted" ? "Ativar e testar som" : permission === "unsupported" ? "Ativar som de mensagens" : "Ativar alertas de mensagens"}</button>}
    {permission === "denied" && <p>Notificações bloqueadas pelo navegador. Para recebê-las, permita notificações nas configurações deste site.</p>}
    {error && <p role="alert" className="mt-2">Não foi possível ativar os alertas neste navegador.</p>}
  </div>;
}
