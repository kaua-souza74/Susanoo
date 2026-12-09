"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { isUserAdmin } from "@/lib/admin/access";
import { supabase } from "@/lib/supabase";
import { getProfileWorkspaceRole } from "@/lib/commerce/account-role";
import { RoutePageSkeleton } from "@/components/ui/route-page-skeleton";

export default function ClientDevelopersGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;

    const resolveAccess = async () => {
      const { data: { user }, error } = await supabase.auth.getUser();
      if (!active) return;
      if (error || !user) {
        router.replace("/login");
        return;
      }
      if (isUserAdmin(user)) {
        router.replace("/admin");
        return;
      }

      const role = await getProfileWorkspaceRole(user.id);
      if (!active) return;
      if (role !== "client") {
        router.replace(role === "developer" ? "/dashboard" : "/marketplace");
        return;
      }
      setReady(true);
    };

    void resolveAccess();
    return () => {
      active = false;
    };
  }, [router]);

  if (!ready) return <RoutePageSkeleton scope="workspace" />;

  return <>{children}</>;
}
