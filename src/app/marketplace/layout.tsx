import type { ReactNode } from "react";
import { MarketplaceShell } from "./MarketplaceShell";

export default function MarketplaceLayout({ children }: { children: ReactNode }) {
  return <MarketplaceShell>{children}</MarketplaceShell>;
}
