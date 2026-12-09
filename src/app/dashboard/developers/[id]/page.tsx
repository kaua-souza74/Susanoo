import { redirect } from "next/navigation";
import { appendRouteSearchParams, type RouteSearchParams } from "@/lib/commerce/legacy-route";

export default async function LegacyDeveloperDetailsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<RouteSearchParams>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  redirect(appendRouteSearchParams(`/developers/${encodeURIComponent(id)}`, query));
}
