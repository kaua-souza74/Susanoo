import { Skeleton } from "@/components/ui/skeleton";

export function MarketplaceCatalogSkeleton({ announce = true }: { announce?: boolean }) {
  return (
    <div
      {...(announce ? { role: "status", "aria-label": "Carregando catálogo", "aria-busy": true } : {})}
      className="grid grid-cols-1 gap-7 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 md:gap-8"
    >
      {Array.from({ length: 8 }, (_, index) => (
        <article key={index} className="overflow-hidden">
          <Skeleton className="aspect-[16/10] w-full rounded-2xl md:rounded-[1.25rem]" />
          <Skeleton className="mt-4 h-4 w-3/4" />
          <Skeleton className="mt-2 h-3 w-1/2" />
          <Skeleton className="mt-3 h-8 w-28 rounded-full" />
        </article>
      ))}
    </div>
  );
}

export function MarketplacePageSkeleton() {
  return (
    <div role="status" aria-label="Carregando Marketplace" aria-busy="true" className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background text-foreground">
      <header className="z-50 grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 bg-background/78 px-4 py-3 shadow-[0_10px_30px_rgba(15,23,42,0.035)] backdrop-blur-xl sm:px-6 sm:py-4 md:grid-cols-[auto_minmax(18rem,1fr)_auto] dark:shadow-black/10">
        <div className="min-w-0">
          <span className="block text-[10px] font-black uppercase leading-none tracking-[0.2em] text-accent">Descobrir</span>
          <h1 className="mt-1 text-xl font-black leading-none tracking-tight text-foreground">Marketplace</h1>
        </div>
        <Skeleton className="col-span-2 row-start-2 h-11 w-full rounded-2xl md:col-span-1 md:row-auto md:mx-auto md:max-w-2xl" />
        <div aria-hidden="true" className="relative flex items-center gap-1.5 rounded-2xl bg-surface/80 p-1.5 shadow-[0_10px_35px_rgba(15,23,42,0.08)] backdrop-blur-xl dark:shadow-black/20">
          <Skeleton className="h-10 w-10 rounded-xl" />
          <Skeleton className="h-10 w-10 rounded-xl" />
          <Skeleton className="h-10 w-[4.625rem] rounded-xl sm:w-[8.5rem]" />
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="mx-auto w-full max-w-[1600px] shrink-0 px-4 pt-6 sm:px-6 sm:pt-8">
          <div className="space-y-4 pt-2">
            <div aria-hidden="true" className="custom-scrollbar -mx-6 flex items-center gap-4 overflow-x-auto px-6 py-2 text-xs md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
              <div className="flex shrink-0 items-center gap-2.5">
                <Skeleton className="h-3 w-9" />
                <Skeleton className="h-9 w-56 rounded-full" />
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Skeleton className="h-3 w-12" />
                <Skeleton className="h-8 w-24 rounded-full" />
                <Skeleton className="h-8 w-40 rounded-full" />
                <Skeleton className="h-8 w-36 rounded-full" />
              </div>
              <Skeleton className="ml-auto h-7 w-28 shrink-0 rounded-full" />
            </div>
          </div>
        </div>

        <div className="custom-scrollbar min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
          <div className="mx-auto w-full max-w-[1600px] px-4 pb-24 pt-7 sm:px-6 sm:pt-8">
            <MarketplaceCatalogSkeleton announce={false} />
          </div>
        </div>
      </div>
      <span className="sr-only">Aguarde enquanto o catálogo do Marketplace é carregado.</span>
    </div>
  );
}
