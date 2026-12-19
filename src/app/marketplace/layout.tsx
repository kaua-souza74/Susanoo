import type { ReactNode } from "react";
import { BackButton } from "@/components/BackButton";
import DashboardLayout from "@/app/dashboard/layout";

export default function MarketplaceLayout({ children }: { children: ReactNode }) {
  return (
    <DashboardLayout>
      <div className="shrink-0 px-4 pt-3 md:px-6"><BackButton /></div>
      {children}
    </DashboardLayout>
  );
}
