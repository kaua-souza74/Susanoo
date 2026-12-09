"use client";

import { usePathname } from "next/navigation";
import { PageSkeleton, type PageSkeletonVariant } from "@/components/ui/skeleton";

type RouteScope = "workspace" | "dashboard" | "admin";

function resolveVariant(pathname: string, scope: RouteScope): PageSkeletonVariant {
  const path = pathname.replace(/\/$/, "") || "/";

  if (scope === "admin") {
    if (path === "/admin") return "admin-dashboard";
    if (path.startsWith("/admin/clients")) return "admin-clients";
    if (path.startsWith("/admin/marketplace")) return "admin-marketplace";
    if (path.startsWith("/admin/requests")) return "admin-requests";
    if (path.startsWith("/admin/tasks")) return "admin-tasks";
    if (path.startsWith("/admin/add-site")) return "admin-add-site";
    if (path.startsWith("/admin/deploy")) return "admin-deploy";
    if (path.startsWith("/admin/chat")) return "admin-chat";
    if (path.startsWith("/admin/timeline")) return "timeline";
    if (path.startsWith("/admin/notifications")) return "admin-notifications";
    return "admin-dashboard";
  }

  const base = scope === "dashboard" ? "/dashboard" : "";
  const route = base ? path.slice(base.length) || "/" : path;

  if (route === "/" || route === "") return scope === "dashboard" ? "developer-dashboard" : "cards";
  if (route.startsWith("/developers/") || route === "/profile") return "profile";
  if (route === "/developers") return "developers";
  if (route === "/projects") return "projects";
  if (route === "/requests") return "requests";
  if (route === "/chat") return "chat";
  if (route.startsWith("/kanban/")) return "board";
  if (route === "/timeline") return "timeline";
  if (route === "/settings") return "settings";
  if (route === "/add-site") return "form";
  if (route === "/checkout") return "checkout";
  return "cards";
}

export function RoutePageSkeleton({ scope }: { scope: RouteScope }) {
  const pathname = usePathname();
  return <PageSkeleton variant={resolveVariant(pathname, scope)} />;
}
