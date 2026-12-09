import { redirect } from "next/navigation";
import { appendRouteSearchParams, type RouteSearchParams } from "@/lib/commerce/legacy-route";

export default async function LegacyRequestsPage({ searchParams }: { searchParams: Promise<RouteSearchParams> }) {
  redirect(appendRouteSearchParams("/requests", await searchParams));
}
