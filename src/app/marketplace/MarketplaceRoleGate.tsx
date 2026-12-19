"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { MarketplacePage } from "@/components/marketplace/MarketplacePage";
import { isUserAdmin } from "@/lib/admin/access";
import { rememberPostAuthPath } from "@/lib/post-auth";
import { supabase } from "@/lib/supabase";
import { getMarketplaceRoleDestination } from "@/lib/commerce/marketplace-route";
import { MarketplacePageSkeleton } from "@/components/marketplace/MarketplaceLoadingSkeleton";

export default function MarketplaceRoleGate() {
  const router = useRouter();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    let validationId = 0;

    const resolveRoute = async () => {
      const currentValidationId = ++validationId;
      setReady(false);
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!active || currentValidationId !== validationId) return;

        if (!user) {
          const { data: { session } } = await supabase.auth.getSession();
          if (!active || currentValidationId !== validationId) return;
          // Sessão guardada que o servidor recusou: precisa entrar de novo.
          if (session) {
            router.replace("/login");
            return;
          }
          // Pedido sob medida precisa de conta; a vitrine é aberta.
          if (new URLSearchParams(window.location.search).get("customRequest") === "1") {
            rememberPostAuthPath("/marketplace?customRequest=1");
            router.replace("/login");
            return;
          }
          setReady(true);
          return;
        }

        if (isUserAdmin(user)) {
          router.replace(getMarketplaceRoleDestination("admin"));
          return;
        }

        setReady(true);
      } catch {
        if (active && currentValidationId === validationId) {
          router.replace("/login");
        }
      }
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "SIGNED_OUT") return;
      validationId += 1;
      setReady(false);
      router.replace("/login");
    });

    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) void resolveRoute();
    };
    const handleHistoryNavigation = () => void resolveRoute();

    window.addEventListener("pageshow", handlePageShow);
    window.addEventListener("popstate", handleHistoryNavigation);
    void resolveRoute();
    return () => {
      active = false;
      subscription.unsubscribe();
      window.removeEventListener("pageshow", handlePageShow);
      window.removeEventListener("popstate", handleHistoryNavigation);
    };
  }, [router]);

  if (!ready) {
    return <MarketplacePageSkeleton />;
  }

  return <MarketplacePage />;
}
