"use client";
import { useEffect } from "react";
import { supabase } from "@/lib/supabase";

export default function AdminSessionSync() {
  useEffect(() => {
    let updates = Promise.resolve();
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      // Server authorization already rejects tokens above this bound. Do not
      // repeatedly send oversized Authorization headers to the HTTP parser.
      if (session && session.access_token.length > 8192) return;
      // Queue outside the auth callback; serialize refresh/logout requests.
      updates = updates.then(async () => {
        const response = await fetch("/api/admin/session", {
          method: session ? "POST" : "DELETE",
          headers: session ? { Authorization: `Bearer ${session.access_token}` } : {},
        });
        if ((!session || !response.ok) && window.location.pathname.startsWith("/admin")
            && window.location.pathname !== "/admin/login") window.location.replace("/admin/login");
      }).catch(() => {
        if (window.location.pathname.startsWith("/admin") && window.location.pathname !== "/admin/login") {
          window.location.replace("/admin/login");
        }
      });
    });
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    const handleHistoryNavigation = () => {
      const pathname = window.location.pathname;
      if ((pathname === "/admin" || pathname.startsWith("/admin/")) && pathname !== "/admin/login") {
        window.location.reload();
      }
    };
    window.addEventListener("pageshow", handlePageShow);
    window.addEventListener("popstate", handleHistoryNavigation);
    return () => {
      data.subscription.unsubscribe();
      window.removeEventListener("pageshow", handlePageShow);
      window.removeEventListener("popstate", handleHistoryNavigation);
    };
  }, []);
  return null;
}
