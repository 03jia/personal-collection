export function CollectionSkeleton({ variant = "collection" }: { variant?: "collection" | "memos" }) {
  return (
    <div className="app-bg app-shell min-h-screen animate-pulse" aria-busy="true" aria-label={variant === "memos" ? "正在加载随记" : "正在加载收藏"}>
      <header className="topbar border-b border-border/80">
        <div className="topbar-inner app-topbar">
          <div className="hidden items-center gap-2.5 md:flex">
            <span className="size-[34px] rounded-[10px] bg-subtle" />
            <span className="space-y-1.5">
              <span className="block h-3 w-16 rounded bg-subtle" />
              <span className="block h-2 w-32 rounded bg-subtle/70" />
            </span>
          </div>
          <div className="h-[44px] w-full rounded-[14px] bg-subtle/60 md:w-[min(26rem,40vw)]" />
          <div aria-hidden />
        </div>
      </header>

      {variant === "memos" ? <MemosSkeletonContent /> : <div className="page-content">
        <div className="mb-4 h-8 w-40 rounded bg-subtle/70" />
        <div className="flex gap-2.5">
          <div className="h-[38px] w-28 rounded-[10px] bg-subtle/55" />
          <div className="h-[38px] w-[74px] rounded-[11px] bg-subtle/55" />
          <div className="ml-auto h-[38px] w-20 rounded-[10px] bg-subtle/55" />
        </div>

        <div className="mt-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="space-y-2.5 rounded-[14px] border border-border bg-surface/70 p-5">
              <div className="flex items-center gap-2.5">
                <div className="size-[30px] rounded-[8px] bg-subtle/80" />
                <div className="h-2.5 w-28 rounded bg-subtle/55" />
              </div>
              <div className="h-4 w-4/5 rounded bg-subtle/85" />
              <div className="h-3 w-full rounded bg-subtle/45" />
              <div className="h-3 w-2/3 rounded bg-subtle/40" />
            </div>
          ))}
        </div>
      </div>}

      <div className="app-dock-wrap" aria-hidden>
        <div className="app-dock w-[min(40rem,100%)]" />
      </div>
    </div>
  );
}

function MemosSkeletonContent() {
  return (
    <div className="memo-page">
      <div className="mb-4 h-8 w-32 rounded bg-subtle/70" />
      <div className="flex gap-2">
        <div className="h-9 w-24 rounded-control bg-subtle/60" />
        <div className="h-9 w-24 rounded-control bg-subtle/45" />
      </div>
      <div className="memo-capture">
        <div className="h-3 w-16 rounded bg-subtle/70" />
        <div className="mt-4 h-20 rounded bg-subtle/40" />
      </div>
      <div className="memo-toolbar items-center pb-3">
        <div className="h-3 w-20 rounded bg-subtle/60" />
        <div className="ml-auto h-9 w-28 rounded-control bg-subtle/50" />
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
