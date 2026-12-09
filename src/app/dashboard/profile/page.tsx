import { redirect } from "next/navigation";
import { appendRouteSearchParams, type RouteSearchParams } from "@/lib/commerce/legacy-route";

export default async function LegacyProfilePage({ searchParams }: { searchParams: Promise<RouteSearchParams> }) {
  redirect(appendRouteSearchParams("/profile", await searchParams));
}
