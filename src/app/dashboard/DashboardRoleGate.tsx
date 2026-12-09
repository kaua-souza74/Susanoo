"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import DeveloperDashboardPage from "@/components/dashboard/DeveloperDashboardPage";
import { getProfileWorkspaceRole } from "@/lib/commerce/account-role";
import { isUserAdmin } from "@/lib/admin/access";
import { supabase } from "@/lib/supabase";
import { RoutePageSkeleton } from "@/components/ui/route-page-skeleton";

export default function DashboardRoleGate() {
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
          router.replace("/login");
          return;
        }

        if (isUserAdmin(user)) {
          router.replace("/admin");
          return;
        }

        const role = await getProfileWorkspaceRole(user.id);
        if (!active || currentValidationId !== validationId) return;

        if (role !== "developer") {
          router.replace("/marketplace");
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

  if (!ready) return <RoutePageSkeleton scope="dashboard" />;

  return <DeveloperDashboardPage />;
}
