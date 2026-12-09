import { Suspense } from "react";
import OrdersPage from "@/components/workspace/OrdersPage";
import { PageSkeleton } from "@/components/ui/skeleton";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <OrdersPage />
    </Suspense>
  );
}
