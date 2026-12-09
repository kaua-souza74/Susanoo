import { redirect } from "next/navigation";
import { appendRouteSearchParams, type RouteSearchParams } from "@/lib/commerce/legacy-route";

export default async function LegacySettingsPage({ searchParams }: { searchParams: Promise<RouteSearchParams> }) {
  redirect(appendRouteSearchParams("/settings", await searchParams));
}
