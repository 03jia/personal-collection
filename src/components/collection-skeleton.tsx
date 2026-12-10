"use client";

import { useSidebarCollapsed } from "@/components/use-sidebar-collapsed";
import { cn } from "@/lib/utils";

export function CollectionSkeleton({ variant = "collection" }: { variant?: "collection" | "memos" }) {
  const [collapsed] = useSidebarCollapsed();
  return (
    <div className="flex min-h-screen animate-pulse" aria-busy="true" aria-label={variant === "memos" ? "正在加载随记" : "正在加载收藏"}>
      <aside className={cn("app-sidebar sticky top-0 hidden h-screen shrink-0 flex-col md:flex", collapsed && "is-collapsed")}>
        <div className="flex items-center gap-2.5 px-1">
          <span className="size-[34px] rounded-[10px] bg-subtle" />
          <span className={cn("space-y-1.5", collapsed && "hidden")}>
            <span className="block h-3 w-16 rounded bg-subtle" />
            <span className="block h-2 w-24 rounded bg-subtle/70" />
          </span>
        </div>
        <div className="mt-8 h-[46px] rounded-[11px] bg-subtle" />
        <div className="mt-2 h-[38px] rounded-[10px] bg-subtle/70" />
        <div className="mt-8 space-y-1.5">
          {Array.from({ length: 2 }, (_, index) => (
            <div key={index} className="h-11 rounded-[10px] bg-subtle/60" />
          ))}
        </div>
        <div className="mt-7 border-t border-border pt-5">
          <div className="h-2.5 w-14 rounded bg-subtle/70" />
        </div>
        <div className="mt-3 space-y-1.5">
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} className="h-10 rounded-[10px] bg-subtle/45" />
          ))}
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        <header className="topbar border-b border-border/80">
          <div className="topbar-inner">
            <div className="h-3 w-28 rounded bg-subtle" />
            <div className="ml-auto h-10 w-[7.5rem] rounded-control bg-subtle/60" />
          </div>
        </header>

        {variant === "memos" ? <MemosSkeletonContent /> : <div className="page-content">
          <div className="masthead">
            <div>
              <div className="h-3 w-16 rounded bg-subtle/70" />
              <div className="mt-4 h-14 w-[min(22rem,60vw)] rounded bg-subtle" />
              <div className="mt-4 h-3.5 w-[min(26rem,72vw)] rounded bg-subtle/55" />
            </div>
            <div className="space-y-3 lg:border-l lg:border-border lg:pl-8">
              <div className="h-16 w-28 rounded bg-subtle" />
              <div className="h-3 w-20 rounded bg-subtle/60" />
            </div>
          </div>

          <div className="mt-7 space-y-3.5">
            <div className="h-[58px] border-b border-border bg-subtle/25" />
            <div className="flex gap-2.5">
              <div className="h-[38px] w-28 rounded-[10px] bg-subtle/55" />
              <div className="h-[38px] w-[74px] rounded-[11px] bg-subtle/55" />
              <div className="ml-auto h-[38px] w-20 rounded-[10px] bg-subtle/55" />
            </div>
          </div>

          <div className="mt-10">
            <div className="flex items-baseline justify-between border-t border-border py-3">
              <div className="h-2.5 w-20 rounded bg-subtle/70" />
              <div className="h-2.5 w-6 rounded bg-subtle/55" />
            </div>
            <div className="folder-grid">
              {Array.from({ length: 4 }, (_, index) => (
                <div key={index} className="flex items-center gap-3.5 bg-bg/70 px-4 py-[18px]">
                  <div className="size-[38px] rounded-[10px] bg-subtle" />
                  <div className="space-y-2">
                    <div className="h-3 w-24 rounded bg-subtle/80" />
                    <div className="h-2.5 w-12 rounded bg-subtle/50" />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 5 }, (_, index) => (
              <div
                key={index}
                className="overflow-hidden rounded-card border border-border bg-surface/70"
              >
                <div className="aspect-[16/8.8] max-h-[210px] bg-subtle/55" />
                <div className="space-y-2.5 p-5">
                  <div className="h-2.5 w-28 rounded bg-subtle/55" />
                  <div className="h-4 w-4/5 rounded bg-subtle/85" />
                  <div className="h-3 w-full rounded bg-subtle/45" />
                  <div className="h-3 w-2/3 rounded bg-subtle/40" />
                </div>
              </div>
            ))}
          </div>
        </div>}
      </main>
    </div>
  );
}

function MemosSkeletonContent() {
  return (
    <div className="memo-page">
      <div className="memo-heading">
        <div className="h-10 w-40 rounded bg-subtle" />
        <div className="mt-3 h-3.5 w-[min(22rem,70vw)] rounded bg-subtle/55" />
      </div>
      <div className="mt-5 flex gap-2">
        <div className="h-9 w-24 rounded-control bg-subtle/60" />
        <div className="h-9 w-24 rounded-control bg-subtle/45" />
      </div>
      <div className="memo-capture">
        <div className="h-3 w-16 rounded bg-subtle/70" />
        <div className="mt-4 h-20 rounded bg-subtle/40" />
      </div>
      <div className="memo-toolbar items-center pb-3">
        <div className="h-3 w-20 rounded bg-subtle/60" />
        <div className="ml-auto h-9 w-[min(16rem,50vw)] rounded-control bg-subtle/50" />
      </div>
      <div className="memo-days">
        <div className="memo-list">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="h-36 rounded-card border border-border bg-surface/70" />
          ))}
        </div>
      </div>
    </div>
  );
}
