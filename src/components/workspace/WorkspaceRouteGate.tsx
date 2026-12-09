"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import DashboardLayout from "@/app/dashboard/layout";
import { isUserAdmin } from "@/lib/admin/access";
import { supabase } from "@/lib/supabase";
import { RoutePageSkeleton } from "@/components/ui/route-page-skeleton";

export default function WorkspaceRouteGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    let validationId = 0;

    const resolveAccess = async () => {
      const currentValidationId = ++validationId;
      setReady(false);
      try {
        const { data: { user }, error } = await supabase.auth.getUser();
        if (!active || currentValidationId !== validationId) return;
        if (error || !user) {
          router.replace("/login");
          return;
        }
        if (isUserAdmin(user)) {
          router.replace("/admin");
          return;
        }
        setReady(true);
      } catch {
        if (active && currentValidationId === validationId) router.replace("/login");
      }
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "SIGNED_OUT") return;
      validationId += 1;
      setReady(false);
      router.replace("/login");
    });

    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) void resolveAccess();
    };
    const handleHistoryNavigation = () => void resolveAccess();

    window.addEventListener("pageshow", handlePageShow);
    window.addEventListener("popstate", handleHistoryNavigation);
    void resolveAccess();
    return () => {
      active = false;
      subscription.unsubscribe();
      window.removeEventListener("pageshow", handlePageShow);
      window.removeEventListener("popstate", handleHistoryNavigation);
    };
  }, [router]);

  return (
    <DashboardLayout>
      {ready ? children : <RoutePageSkeleton scope="workspace" />}
    </DashboardLayout>
  );
}
