export function CollectionSkeleton() {
  return (
    <div className="flex min-h-screen animate-pulse" aria-busy="true" aria-label="正在加载收藏">
      <aside className="sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col border-r border-border bg-surface/60 px-3 py-5 md:flex">
        <div className="flex items-center gap-2.5 px-2">
          <span className="size-7 rounded-[7px] bg-subtle" />
          <span className="h-3 w-16 rounded bg-subtle" />
        </div>
        <div className="mt-6 h-9 rounded-control bg-subtle" />
        <div className="mt-1.5 h-9 rounded-control bg-subtle/70" />
        <div className="mt-6 space-y-1.5">
          {Array.from({ length: 2 }, (_, index) => (
            <div key={index} className="h-8 rounded-[6px] bg-subtle/60" />
          ))}
        </div>
        <div className="mt-6 border-t border-border pt-4">
          <div className="h-2.5 w-14 rounded bg-subtle/70" />
        </div>
        <div className="mt-3 space-y-1.5">
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} className="h-7 rounded-[6px] bg-subtle/45" />
          ))}
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        <header className="border-b border-border">
          <div className="flex h-14 items-center gap-3 px-4 sm:px-6">
            <div className="h-3 w-24 rounded bg-subtle" />
            <div className="ml-auto h-8 w-[13rem] rounded-control bg-subtle/60" />
          </div>
        </header>

        <div className="px-4 py-7 sm:px-6 lg:px-9">
          <div className="flex items-end justify-between gap-4">
            <div>
              <div className="h-7 w-40 rounded bg-subtle" />
              <div className="mt-2.5 h-3 w-24 rounded bg-subtle/60" />
            </div>
            <div className="h-8 w-44 rounded-control bg-subtle/60" />
          </div>

          <div className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {Array.from({ length: 5 }, (_, index) => (
              <div
                key={index}
                className="h-[4.25rem] rounded-card border border-border bg-surface/70"
              />
            ))}
          </div>

          <div className="mt-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }, (_, index) => (
              <div
                key={index}
                className="h-40 rounded-card border border-border bg-surface/70"
              />
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
