export default function MeLoading() {
  return (
    <div className="app-bg app-shell min-h-dvh animate-pulse" aria-busy="true" aria-label="正在加载我的账户">
      <header className="topbar border-b border-border/80">
        <div className="topbar-inner app-topbar">
          <span className="size-[34px] rounded-[10px] bg-subtle" />
          <span className="h-4 w-24 rounded bg-subtle/70" />
        </div>
      </header>
      <div className="page-content mx-auto max-w-3xl">
        <div className="mb-4 h-8 w-16 rounded bg-subtle/70" />
        <div className="rounded-card border border-border bg-surface/70 px-5">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="account-row last:border-0">
              <span className="h-4 w-24 rounded bg-subtle" />
              <span className="size-4 rounded bg-subtle/60" />
            </div>
          ))}
        </div>
      </div>
      <div className="app-dock-wrap" aria-hidden>
        <div className="app-dock w-[min(40rem,100%)]" />
      </div>
    </div>
  );
}
