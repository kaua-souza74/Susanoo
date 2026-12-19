"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { isUserAdmin } from "@/lib/admin/access";
import { supabase } from "@/lib/supabase";
import { RoutePageSkeleton } from "@/components/ui/route-page-skeleton";

/** Diretório de profissionais: qualquer conta logada pode ver. Admin segue para o painel próprio. */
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
