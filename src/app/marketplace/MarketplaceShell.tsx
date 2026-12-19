"use client";

import { useEffect, useState, type ReactNode } from "react";
import DashboardLayout from "@/app/dashboard/layout";
import { BackButton } from "@/components/BackButton";
import { SiteNavbar } from "@/components/SiteNavbar";
import { MarketplacePageSkeleton } from "@/components/marketplace/MarketplaceLoadingSkeleton";
import { supabase } from "@/lib/supabase";

/** Quem tem conta vê o painel; visitante vê a vitrine com o menu público. */
export function MarketplaceShell({ children }: { children: ReactNode }) {
  const [access, setAccess] = useState<"checking" | "guest" | "member">("checking");

  useEffect(() => {
    let active = true;
    supabase.auth.getSession()
      .then(({ data }) => { if (active) setAccess(data.session ? "member" : "guest"); })
      .catch(() => { if (active) setAccess("guest"); });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setAccess(session ? "member" : "guest");
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  if (access === "checking") {
    return <div className="flex h-svh flex-col bg-background"><MarketplacePageSkeleton /></div>;
  }

  const content = (
    <>
      <div className="shrink-0 px-4 pb-2 pt-3 md:px-6"><BackButton /></div>
      {children}
    </>
  );

  if (access === "member") return <DashboardLayout>{content}</DashboardLayout>;
  return (
    <>
      <SiteNavbar always />
      <main className="flex h-svh flex-col bg-background pt-16 text-foreground">{content}</main>
    </>
  );
}
