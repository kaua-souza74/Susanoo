import type { ReactNode } from "react";
import WorkspaceRouteGate from "@/components/workspace/WorkspaceRouteGate";

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return <WorkspaceRouteGate>{children}</WorkspaceRouteGate>;
}
