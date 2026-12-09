import type { HTMLAttributes } from "react";

type SkeletonProps = HTMLAttributes<HTMLDivElement>;

export function Skeleton({ className = "", ...props }: SkeletonProps) {
  const radius = /\brounded(?:-|\s|$)/.test(className) ? "" : "rounded-md";
  return <div aria-hidden="true" className={`skeleton-shimmer ${radius} ${className}`} {...props} />;
}

export type PageSkeletonVariant =
  | "cards"
  | "projects"
  | "developers"
  | "list"
  | "requests"
  | "profile"
  | "settings"
  | "board"
  | "chat"
  | "admin-chat"
  | "form"
  | "timeline"
  | "notifications"
  | "developer-dashboard"
  | "admin-dashboard"
  | "admin-clients"
  | "admin-marketplace"
  | "admin-requests"
  | "admin-tasks"
  | "admin-add-site"
  | "admin-deploy"
  | "admin-notifications"
  | "checkout";

function SkeletonCard() {
  return (
    <div className="overflow-hidden rounded-3xl border border-surface-border bg-surface p-5 sm:p-6">
      <Skeleton className="mb-5 h-36 w-full rounded-2xl" />
      <Skeleton className="h-5 w-2/3" />
      <Skeleton className="mt-3 h-3.5 w-1/3" />
      <Skeleton className="mt-6 h-3.5 w-full" />
      <Skeleton className="mt-2 h-3.5 w-5/6" />
      <div className="mt-6 flex gap-2">
        <Skeleton className="h-8 w-20 rounded-full" />
        <Skeleton className="h-8 w-24 rounded-full" />
      </div>
    </div>
  );
}

function PageHeader() {
  return (
    <header className="mb-8 border-b border-surface-border pb-6">
      <Skeleton className="h-3 w-32" />
      <Skeleton className="mt-3 h-8 w-64 max-w-full sm:h-10 sm:w-80" />
      <Skeleton className="mt-3 h-4 w-96 max-w-full" />
    </header>
  );
}

function StatCards({ count = 3 }: { count?: number }) {
  return (
    <div className={`mb-6 grid gap-4 ${count === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="rounded-2xl border border-surface-border bg-surface p-5">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="mt-4 h-8 w-20" />
        </div>
      ))}
    </div>
  );
}

function ListRows({ count = 6 }: { count?: number }) {
  return (
    <section className="overflow-hidden rounded-3xl border border-surface-border bg-surface px-5">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex items-center gap-4 border-b border-surface-border py-5 last:border-0">
          <Skeleton className="h-11 w-11 shrink-0 rounded-2xl" />
          <div className="min-w-0 flex-1"><Skeleton className="h-4 w-2/5" /><Skeleton className="mt-2 h-3 w-4/5" /></div>
          <Skeleton className="hidden h-8 w-24 rounded-full sm:block" />
        </div>
      ))}
    </section>
  );
}

function ChatSkeleton() {
  return (
    <div className="grid min-h-[65vh] gap-4 lg:grid-cols-[minmax(15rem,0.8fr)_2fr]">
      <section className="rounded-3xl border border-surface-border bg-surface p-5">
        <Skeleton className="mb-6 h-10 w-full rounded-xl" />
        {Array.from({ length: 5 }, (_, index) => (
          <div key={index} className="flex items-center gap-3 border-b border-surface-border py-4 last:border-0">
            <Skeleton className="h-11 w-11 shrink-0 rounded-full" />
            <div className="flex-1"><Skeleton className="h-3.5 w-2/3" /><Skeleton className="mt-2 h-3 w-5/6" /></div>
          </div>
        ))}
      </section>
      <section className="flex flex-col rounded-3xl border border-surface-border bg-surface p-5 sm:p-7">
        <div className="flex items-center gap-3 border-b border-surface-border pb-5">
          <Skeleton className="h-11 w-11 rounded-full" />
          <div className="flex-1"><Skeleton className="h-4 w-40" /><Skeleton className="mt-2 h-3 w-24" /></div>
        </div>
        <div className="flex flex-1 flex-col justify-end gap-5 py-6">
          <Skeleton className="h-14 w-3/5 rounded-2xl" />
          <Skeleton className="ml-auto h-14 w-2/3 rounded-2xl" />
          <Skeleton className="h-12 w-1/2 rounded-2xl" />
        </div>
        <Skeleton className="h-12 w-full rounded-2xl" />
      </section>
    </div>
  );
}

function BoardSkeleton() {
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {Array.from({ length: 3 }, (_, column) => (
        <section key={column} className="rounded-3xl border border-surface-border bg-surface p-4">
          <Skeleton className="mb-5 h-5 w-2/3" />
          {Array.from({ length: 2 }, (_, card) => (
            <div key={card} className="mb-3 rounded-2xl border border-surface-border bg-background p-4 last:mb-0">
              <Skeleton className="h-24 w-full rounded-xl" /><Skeleton className="mt-4 h-4 w-4/5" /><Skeleton className="mt-3 h-3 w-1/2" />
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

function AdminTasksSkeleton() {
  return (
    <>
      <div className="mb-10 flex flex-col justify-between gap-6 md:flex-row md:items-end">
        <div><Skeleton className="mb-3 h-12 w-72 max-w-full" /><Skeleton className="h-5 w-96 max-w-full" /></div>
        <div className="flex gap-4"><Skeleton className="h-14 w-72 rounded-2xl" /><Skeleton className="h-14 w-40 rounded-2xl" /></div>
      </div>
      <div className="grid gap-5 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, column) => (
          <section key={column} className="rounded-[2rem] border border-surface-border bg-surface/60 p-5">
            <Skeleton className="mb-5 h-5 w-2/3" />
            {Array.from({ length: 2 }, (_, card) => <div key={card} className="mb-4 rounded-3xl border border-surface-border bg-background p-5 last:mb-0"><Skeleton className="h-3 w-1/2" /><Skeleton className="mt-3 h-4 w-4/5" /><Skeleton className="mt-5 h-24 w-full rounded-2xl" /><Skeleton className="mt-4 h-3 w-2/3" /></div>)}
          </section>
        ))}
      </div>
    </>
  );
}

function ProfileSkeleton() {
  return (
    <>
      <Skeleton className="h-40 w-full rounded-3xl sm:h-56" />
      <div className="-mt-10 flex items-end gap-4 px-5 sm:px-8">
        <Skeleton className="h-20 w-20 shrink-0 rounded-2xl ring-4 ring-background" />
        <div className="flex-1 pb-1"><Skeleton className="h-5 w-48 max-w-full" /><Skeleton className="mt-2 h-3.5 w-32" /></div>
      </div>
      <div className="mt-8 grid gap-4 md:grid-cols-2"><SkeletonCard /><SkeletonCard /></div>
    </>
  );
}

export function PageSkeleton({ variant = "cards" }: { variant?: PageSkeletonVariant }) {
  const isChat = variant === "chat" || variant === "admin-chat";
  const isAdminWide = variant === "admin-dashboard" || variant === "admin-clients" || variant === "admin-tasks" || variant === "admin-deploy";
  const maxWidth = isChat ? "max-w-7xl" : isAdminWide ? "max-w-none" : variant === "admin-marketplace" ? "max-w-5xl" : variant === "admin-requests" ? "max-w-7xl" : "max-w-6xl";
  const pagePadding = isAdminWide ? "px-4 py-6 sm:px-8 md:px-12 md:py-10 2xl:px-16" : "px-4 py-8 sm:px-7 md:py-10";

  return (
    <div role="status" aria-label="Carregando conteúdo" aria-busy="true" className={`min-h-[70vh] w-full flex-1 overflow-y-auto bg-background text-foreground ${pagePadding}`}>
      <div className={`mx-auto w-full ${maxWidth}`}>
        {isChat ? <ChatSkeleton /> : variant === "developers" ? <>
          <header className="sticky top-0 z-30 -mx-4 mb-8 flex h-[4.25rem] items-center justify-between border-b border-surface-border bg-background/90 px-5 backdrop-blur-xl sm:-mx-7 sm:px-8">
            <div className="flex items-center gap-3"><Skeleton className="h-9 w-9 rounded-xl" /><div><Skeleton className="h-3.5 w-28" /><Skeleton className="mt-1.5 h-2.5 w-20" /></div></div>
            <Skeleton className="hidden h-7 w-28 rounded-full sm:block" />
          </header>
          <div className="mx-auto w-full max-w-6xl px-1 pb-16 pt-2 sm:px-1 sm:pt-6">
            <section className="mb-10 grid gap-6 border-b border-surface-border pb-9 md:grid-cols-[minmax(0,1fr)_minmax(16rem,0.65fr)] md:items-end md:gap-12">
              <div><Skeleton className="mb-4 h-3 w-40" /><Skeleton className="h-10 w-full max-w-2xl" /></div>
              <Skeleton className="h-12 w-full" />
            </section>
            <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"><div><Skeleton className="h-4 w-48" /><Skeleton className="mt-2 h-3 w-32" /></div><Skeleton className="h-12 w-full rounded-xl sm:max-w-[25rem]" /></div>
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">{Array.from({ length: 4 }, (_, i) => <div key={i} className="overflow-hidden rounded-[1.75rem] border border-surface-border bg-surface"><Skeleton className="h-40 w-full rounded-none sm:h-44" /><div className="space-y-4 px-7 pb-7 pt-5"><Skeleton className="h-6 w-2/5" /><Skeleton className="h-4 w-1/4" /><Skeleton className="h-12 w-full" /><Skeleton className="h-9 w-full rounded-xl" /></div></div>)}</div>
          </div>
        </> : variant === "requests" ? <>
          <header className="-mx-4 mb-8 flex items-center justify-between gap-4 border-b border-surface-border bg-background/80 px-4 py-4 shadow-sm sm:-mx-7 sm:px-7">
            <div className="flex items-center gap-3"><Skeleton className="h-10 w-10 rounded-xl" /><div><Skeleton className="h-3 w-20" /><Skeleton className="mt-2 h-6 w-56 max-w-full" /></div></div>
            <Skeleton className="h-10 w-32 rounded-full" />
          </header>
          <div className="grid gap-4 md:grid-cols-2">{Array.from({ length: 4 }, (_, i) => <article key={i} className="rounded-[1.75rem] border border-surface-border bg-surface p-5 sm:p-6"><div className="flex items-start justify-between gap-4"><div><Skeleton className="h-3 w-24" /><Skeleton className="mt-2 h-5 w-44 max-w-full" /></div><Skeleton className="h-7 w-24 rounded-full" /></div><Skeleton className="mt-4 h-3 w-full" /><Skeleton className="mt-2 h-3 w-4/5" /><div className="mt-5 flex gap-2"><Skeleton className="h-7 w-32 rounded-full" /><Skeleton className="h-7 w-24 rounded-full" /></div><Skeleton className="mt-5 h-8 w-full" /></article>)}</div>
        </> : variant === "admin-tasks" ? <AdminTasksSkeleton /> : variant === "admin-add-site" ? <>
          <section className="mx-auto w-full max-w-3xl rounded-3xl border border-surface-border bg-surface p-6 shadow-sm md:p-8">
            <Skeleton className="h-3 w-32" /><Skeleton className="mt-3 h-9 w-80 max-w-full" /><Skeleton className="mt-3 h-4 w-full" />
            {Array.from({ length: 4 }, (_, index) => <div key={index} className="mt-5"><Skeleton className="mb-2 h-3 w-28" /><Skeleton className="h-12 w-full rounded-xl" /></div>)}
            <Skeleton className="mt-7 h-12 w-40 rounded-xl" />
          </section>
          <section className="mt-10 rounded-3xl border border-surface-border bg-surface p-6 shadow-sm md:p-8"><Skeleton className="h-3 w-36" /><Skeleton className="mt-2 h-7 w-64 max-w-full" /><Skeleton className="mt-2 h-4 w-full max-w-3xl" />{Array.from({ length: 4 }, (_, i) => <div key={i} className="flex items-center gap-4 border-b border-surface-border py-5 last:border-0"><div className="min-w-0 flex-1"><Skeleton className="h-4 w-52 max-w-full" /><Skeleton className="mt-2 h-3 w-72 max-w-full" /></div><Skeleton className="hidden h-8 w-36 sm:block" /></div>)}</section>
        </> : <>
          <PageHeader />

          {variant === "form" ? (
            <section className="mx-auto max-w-2xl rounded-3xl border border-surface-border bg-surface p-5 sm:p-8">
              <Skeleton className="mb-6 h-3 w-28" />
              {Array.from({ length: 5 }, (_, index) => <div key={index} className="mb-5 last:mb-0"><Skeleton className="mb-2 h-3 w-28" /><Skeleton className="h-12 w-full rounded-xl" /></div>)}
              <Skeleton className="mt-7 h-12 w-full rounded-xl sm:w-40" />
            </section>
          ) : variant === "profile" ? <ProfileSkeleton />
          : variant === "board" ? <BoardSkeleton />
          : variant === "settings" ? (
            <div className="grid gap-5 lg:grid-cols-[15rem_minmax(0,1fr)]">
              <aside className="rounded-3xl border border-surface-border bg-surface p-5"><Skeleton className="h-4 w-2/3" />{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="mt-5 h-9 w-full rounded-xl" />)}</aside>
              <section className="rounded-3xl border border-surface-border bg-surface p-6 sm:p-8"><Skeleton className="h-5 w-48" /><Skeleton className="mt-3 h-3 w-72 max-w-full" />{Array.from({ length: 4 }, (_, i) => <div key={i} className="mt-7"><Skeleton className="mb-2 h-3 w-28" /><Skeleton className="h-11 w-full rounded-xl" /></div>)}<Skeleton className="mt-8 h-11 w-36 rounded-xl" /></section>
            </div>
          ) : variant === "admin-clients" ? (
            <div className="grid min-h-[55vh] gap-5 lg:grid-cols-[minmax(17rem,0.8fr)_2fr]"><section className="rounded-3xl border border-surface-border bg-surface p-5"><Skeleton className="mb-5 h-11 w-full rounded-xl" />{Array.from({ length: 7 }, (_, i) => <div key={i} className="flex items-center gap-3 border-b border-surface-border py-4"><Skeleton className="h-11 w-11 rounded-full" /><div className="flex-1"><Skeleton className="h-4 w-2/3" /><Skeleton className="mt-2 h-3 w-4/5" /></div></div>)}</section><section className="rounded-3xl border border-surface-border bg-surface p-6"><Skeleton className="h-16 w-full rounded-2xl" /><Skeleton className="mt-7 h-40 w-full rounded-2xl" />{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="mt-4 h-16 w-full rounded-2xl" />)}</section></div>
          ) : variant === "admin-marketplace" ? (
            <>
              <section className="mb-5 rounded-2xl border border-surface-border bg-surface p-5"><div className="flex items-center justify-between gap-4"><Skeleton className="h-4 w-64 max-w-full" /><Skeleton className="h-4 w-24" /></div><Skeleton className="mt-4 h-3 w-2/3" /></section>
              <div className="space-y-4">{Array.from({ length: 3 }, (_, i) => <article key={i} className="rounded-2xl border border-surface-border bg-surface p-5"><Skeleton className="h-5 w-2/5" /><Skeleton className="mt-3 h-3 w-1/3" /><Skeleton className="mt-5 h-3 w-full" /><Skeleton className="mt-2 h-3 w-4/5" /><div className="mt-5 flex gap-2"><Skeleton className="h-9 w-24 rounded-xl" /><Skeleton className="h-9 w-24 rounded-xl" /></div></article>)}</div>
            </>
          ) : variant === "admin-requests" ? (
            <div className="grid gap-5 xl:grid-cols-2">{Array.from({ length: 4 }, (_, i) => <article key={i} className="rounded-[1.75rem] border border-surface-border bg-surface p-5 sm:p-6"><div className="flex items-start justify-between gap-4"><div><Skeleton className="h-3 w-24" /><Skeleton className="mt-2 h-6 w-48 max-w-full" /><Skeleton className="mt-2 h-3 w-36" /></div><Skeleton className="h-10 w-28 rounded-full" /></div><Skeleton className="mt-5 h-3 w-full" /><Skeleton className="mt-2 h-3 w-5/6" /><Skeleton className="mt-4 h-16 w-full rounded-2xl" /><div className="mt-5 flex gap-2"><Skeleton className="h-8 w-32 rounded-full" /><Skeleton className="h-8 w-24 rounded-full" /></div></article>)}</div>
          ) : variant === "admin-deploy" ? (
            <>
              <section className="mb-10 flex flex-col items-center justify-between gap-5 rounded-[2rem] border border-surface-border bg-surface p-6 lg:flex-row"><Skeleton className="h-12 w-full rounded-2xl lg:max-w-md" /><div className="flex w-full gap-2 lg:w-auto">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-12 flex-1 rounded-xl lg:w-32" />)}</div></section>
              <div className="grid gap-8 md:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <SkeletonCard key={i} />)}</div>
            </>
          ) : variant === "checkout" ? (
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(18rem,0.8fr)]"><section className="rounded-3xl border border-surface-border bg-surface p-6"><Skeleton className="h-5 w-48" />{Array.from({ length: 3 }, (_, i) => <div key={i} className="mt-6 flex gap-4"><Skeleton className="h-24 w-32 rounded-2xl" /><div className="flex-1"><Skeleton className="h-4 w-2/3" /><Skeleton className="mt-3 h-3 w-1/3" /></div></div>)}</section><section className="h-fit rounded-3xl border border-surface-border bg-surface p-6"><Skeleton className="h-5 w-36" />{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="mt-5 h-4 w-full" />)}<Skeleton className="mt-8 h-12 w-full rounded-xl" /></section></div>
          ) : variant === "admin-notifications" ? (
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-12"><section className="space-y-6 lg:col-span-8"><div className="rounded-2xl border border-surface-border bg-surface p-5"><Skeleton className="h-4 w-56" /><Skeleton className="mt-3 h-3 w-2/3" /></div><div className="flex items-center justify-between"><div><Skeleton className="h-8 w-72 max-w-full" /><Skeleton className="mt-2 h-4 w-80 max-w-full" /></div><Skeleton className="h-10 w-24 rounded-xl" /></div>{Array.from({ length: 4 }, (_, i) => <div key={i} className="rounded-2xl border border-surface-border bg-surface p-5"><Skeleton className="h-4 w-1/3" /><Skeleton className="mt-3 h-3 w-full" /><Skeleton className="mt-2 h-3 w-4/5" /></div>)}</section><section className="h-fit rounded-3xl border border-surface-border bg-surface p-6 lg:col-span-4"><Skeleton className="h-5 w-48" />{Array.from({ length: 3 }, (_, i) => <div key={i} className="mt-5"><Skeleton className="mb-2 h-3 w-24" /><Skeleton className="h-11 w-full rounded-xl" /></div>)}<Skeleton className="mt-7 h-11 w-full rounded-xl" /></section></div>
          ) : variant === "timeline" || variant === "notifications" ? (
            <section className="rounded-3xl border border-surface-border bg-surface p-6"><div className="ml-4 border-l border-surface-border pl-8">{Array.from({ length: 6 }, (_, i) => <div key={i} className="relative pb-8 last:pb-0"><Skeleton className="absolute -left-[2.65rem] top-1 h-4 w-4 rounded-full" /><Skeleton className="h-4 w-2/5" /><Skeleton className="mt-2 h-3 w-4/5" /><Skeleton className="mt-3 h-3 w-1/4" /></div>)}</div></section>
          ) : variant === "developer-dashboard" ? (
            <><div className="mb-6 grid gap-4 sm:grid-cols-3">{Array.from({ length: 3 }, (_, i) => <div key={i} className="rounded-2xl border border-surface-border bg-surface p-5"><Skeleton className="h-3 w-24" /><Skeleton className="mt-4 h-8 w-20" /></div>)}</div><div className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]"><SkeletonCard /><section className="rounded-3xl border border-surface-border bg-surface p-6"><Skeleton className="h-5 w-40" />{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="mt-5 h-10 w-full rounded-xl" />)}</section></div></>
          ) : variant === "admin-dashboard" ? (
            <><StatCards /><div className="mb-7"><Skeleton className="h-5 w-72 max-w-full" /><Skeleton className="mt-3 h-3 w-96 max-w-full" /><div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}</div></div><div className="grid gap-4 md:grid-cols-2">{Array.from({ length: 4 }, (_, i) => <SkeletonCard key={i} />)}</div></>
          ) : variant === "projects" ? (
            <><StatCards /><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <SkeletonCard key={i} />)}</div></>
          ) : (
            <>
              <StatCards />
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }, (_, index) => <SkeletonCard key={index} />)}</div>
            </>
          )}
        </>}
      </div>
      <span className="sr-only">Aguarde enquanto o conteúdo é carregado.</span>
    </div>
  );
}
