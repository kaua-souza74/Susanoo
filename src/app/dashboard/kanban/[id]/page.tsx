import { redirect } from "next/navigation";
import { appendRouteSearchParams, type RouteSearchParams } from "@/lib/commerce/legacy-route";

export default async function LegacyKanbanPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<RouteSearchParams> }) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  redirect(appendRouteSearchParams(`/kanban/${encodeURIComponent(id)}`, query));
}
