import { redirect } from "next/navigation";
import { appendRouteSearchParams, type RouteSearchParams } from "@/lib/commerce/legacy-route";

export default async function LegacyChatPage({ searchParams }: { searchParams: Promise<RouteSearchParams> }) {
  redirect(appendRouteSearchParams("/chat", await searchParams));
}
