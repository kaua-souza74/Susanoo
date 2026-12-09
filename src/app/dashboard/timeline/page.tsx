import { redirect } from "next/navigation";
import { appendRouteSearchParams, type RouteSearchParams } from "@/lib/commerce/legacy-route";

export default async function LegacyTimelinePage({ searchParams }: { searchParams: Promise<RouteSearchParams> }) {
  redirect(appendRouteSearchParams("/timeline", await searchParams));
}
