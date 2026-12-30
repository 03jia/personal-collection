"use client";

import { startNavigationProgress } from "@/components/navigation-progress";
import { RelativeTimeProvider } from "@/components/relative-time";

import Link from "next/link";
import { collectionKindMeta } from "@/lib/kinds";
import { Fragment, useState, useLayoutEffect, useRef } from "react";
import type { Bookmark } from "@/server/db/bookmarks";
import { FolderGroups } from "./use-collection-dataset";
import * as m from "motion/react-m";
import { useMediaQuery } from "@/components/use-media-query";
import { Brand } from "@/components/brand";
import { lazyDialog } from "@/components/lazy-dialog";
import { useHotkey } from "@/components/use-hotkey";
import { ChevronIcon, SearchIcon } from "@/components/icons";
import { PrimaryAction, type PrimaryActionConfig } from "@/components/primary-action";
import { ThemeToggle } from "@/components/theme-toggle";
import { Topbar } from "@/components/topbar";
import type { MemoViewFilter } from "@/features/memos/schema";
import { springSnappy } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { AppDock } from "./app-dock";
import { DemoBanner } from "@/features/auth/components/demo-banner";
import { SessionBoundary } from "@/features/auth/components/session-boundary";
import { UserAvatar } from "@/features/settings/components/user-avatar";
import { FolderNavMenu } from "./folder-nav-menu";
import { MobileTagBar } from "./mobile-tag-bar";
import { TagNavMenu } from "./tag-nav-menu";
import { MemoTagNavMenu } from "@/features/memos/components/memo-tag-nav-menu";
import type { ShellNavConfig } from "./shell-config";

const GlobalSearchModal = lazyDialog(() => import("./global-search-modal").then(m => m.GlobalSearchModal), { preloadOnIdle: true });

function GlobalSearchTrigger({ onOpen }: { onOpen: () => void }) {
  useHotkey("/", onOpen);
  useHotkey("Mod+k", onOpen);
  return (
    <button type="button" className="global-search-trigger" aria-label="全局搜索" title="全局搜索"
      aria-haspopup="dialog" aria-keyshortcuts="Meta+K Control+K /" onClick={onOpen}>
      <SearchIcon size={17} /><span>搜索</span><kbd className="topbar-kbd">⌘K</kbd>
    </button>
  );
}

const ROOT_LABELS = { site: "全部收藏", skill: "全部 Skills", prompt: "全部 Prompts", term: "全部术语", memos: "随记" } as const;

type ShellNavigation = ShellNavConfig & { userId: string; onFoldersChanged?: () => void };
type Crumb = { id: string; name: string };

/**
 * 页面骨架（布局重构步骤 1）：顶部栏（品牌 ｜ 类型导航 ｜ 视图工具）+ 正文 + 底部 Dock。
 * 侧栏已退役；文件夹、标签与管理入口都在顶部悬浮浮层里（手机为底部面板）。
 */
export function CollectionShell({
  sidebar, path, onRoot, onPathFolder, count, onSearch, onSearchOpen, primary, tools, overlay, children,
  groups, pending, rootLabel, pathTools, contentClassName = "page-content", isDemo = false, initialFetchedAt,
}: {
  initialFetchedAt?: number;
  groups?: ReadonlyMap<string, Bookmark[]>;
  pending?: boolean;
  sidebar: ShellNavigation;
  path: Crumb[];
  onRoot: () => void;
  onPathFolder?: (id: string) => void;
  /** 当前视图条数；null 表示加载中（显示 —），undefined 表示不显示。 */
  count?: number | null;
  onSearch: (q: string) => void;
  onSearchOpen?: () => void;
  primary: PrimaryActionConfig;
  /** 顶部栏右侧的视图工具（排序、视图、日期）。 */
  tools?: React.ReactNode;
  overlay?: React.ReactNode;
  children: React.ReactNode;
  rootLabel?: string;
  pathTools?: React.ReactNode;
  contentClassName?: string;
  isDemo?: boolean;
}) {
  const mobile = useMediaQuery("(max-width: 767px)");
  const [searchOpen, setSearchOpen] = useState(false);
  // 分页回退时保留上次提交的正文，禁止对旧筛选结果执行操作。
  const previous = useRef(children);
  useLayoutEffect(() => {
    if (!pending) previous.current = children;
  }, [children, pending]);
  const dockKind = sidebar.kind === "skill" || sidebar.kind === "prompt" || sidebar.kind === "term" ? "ai" : sidebar.kind;
  const root = rootLabel ?? ROOT_LABELS[sidebar.kind];
  const current = path.at(-1);
  const ancestors = path.slice(0, -1);
  const total = sidebar.kind === "memos"
    ? sidebar.memoTotals.note + sidebar.memoTotals.inbox + sidebar.memoTotals.done
    : sidebar.stats.total;
  const meta = `${total} ${sidebar.kind === "memos" ? "条随记" : "项收录"}`;
  const kindLabel = sidebar.kind === "memos" ? "随记" : collectionKindMeta[sidebar.kind].label;

  const shell = (
    <div className="app-bg app-shell min-h-dvh">
      <a href="#main" className="skip-link">跳到主要内容</a>
      <Topbar>
        <div className="topbar-inner app-topbar">
          <Brand href="/" title={kindLabel} subtitle={meta} className="app-brand min-w-0" />
          {mobile ? (
            <div className="mobile-page-head">
              <span className="mobile-page-name">
                <span className="kind-dot" data-kind={sidebar.kind} aria-hidden />
                <span className="truncate">{kindLabel}</span>
              </span>
              <span className="mobile-page-meta">{meta}</span>
            </div>
          ) : (
            <ShellNav sidebar={sidebar} onRoot={onRoot} />
          )}
          <div className="app-topbar-tools">
            {tools}
            <GlobalSearchTrigger onOpen={() => { setSearchOpen(true); onSearchOpen?.(); }} />
            <ThemeToggle />
            <Link
              href="/me"
              prefetch={false}
              onNavigate={startNavigationProgress}
              aria-label={sidebar.settings.displayName ? `个人中心：${sidebar.settings.displayName}` : "个人中心"}
              title={sidebar.settings.displayName || sidebar.email}
              className="topbar-avatar-link"
            >
              <UserAvatar
                userId={sidebar.userId}
                name={sidebar.settings.displayName}
                email={sidebar.email}
                avatarUrl={sidebar.settings.avatarUrl}
                size={28}
              />
            </Link>
          </div>
        </div>
      </Topbar>
      <main id="main" tabIndex={-1} className="min-w-0">
        {mobile && (
          <MobileTagBar>
            <ShellNav sidebar={sidebar} onRoot={onRoot} />
          </MobileTagBar>
        )}
        <div className={contentClassName} aria-busy={pending || undefined} inert={pending || undefined}>
          {isDemo && <DemoBanner userId={sidebar.userId} />}
          <div className="path-bar" data-kind={sidebar.kind}>
            <span className="kind-dot" aria-hidden />
            {current && (
              <nav aria-label="上级位置" className="topbar-crumbs">
                <button type="button" onClick={onRoot}>{root}</button>
                {ancestors.map((item) => (
                  <Fragment key={item.id}>
                    <ChevronIcon size={11} className="shrink-0 opacity-45" />
                    {onPathFolder
                      ? <button type="button" onClick={() => onPathFolder(item.id)}>{item.name}</button>
                      : <span className="truncate">{item.name}</span>}
                  </Fragment>
                ))}
                <ChevronIcon size={11} className="shrink-0 opacity-45" />
              </nav>
            )}
            <h1 className="topbar-title" title={current?.name ?? root}>{current ? current.name : root}</h1>
            {count !== undefined && (
              <span className="topbar-count">
                <span className="sr-only">共 </span>{count ?? "—"}<span className="sr-only"> 条</span>
              </span>
            )}
            {pathTools}
          </div>
          {pending ? previous.current : children}
        </div>
      </main>
      <AppDock
        userId={sidebar.userId}
        active={dockKind}
        memosInbox={sidebar.memosInbox}
        avatar={{
          name: sidebar.settings.displayName,
          email: sidebar.email,
          avatarUrl: sidebar.settings.avatarUrl,
        }}
        primary={<PrimaryAction {...primary} placement="top" />}
      />
      {searchOpen && <GlobalSearchModal key={sidebar.userId} userId={sidebar.userId} current={sidebar.kind}
        tags={sidebar.tags} onSearch={onSearch} onClose={() => setSearchOpen(false)} />}
      {overlay}
    </div>
  );
  return (
    <SessionBoundary userId={sidebar.userId}>
      <FolderGroups value={groups}>
        {initialFetchedAt === undefined ? shell : (
          <RelativeTimeProvider initialTime={initialFetchedAt}>{shell}</RelativeTimeProvider>
        )}
      </FolderGroups>
    </SessionBoundary>
  );
}

function AiSwitcher({ active, onReset }: { active: "skill" | "prompt" | "term"; onReset: () => void }) {
  const [warmed, setWarmed] = useState<typeof active>();
  return (
    <nav className="top-nav-ai" aria-label="AI 子模块">
      {(["skill", "prompt", "term"] as const).map(kind => {
        const current = active === kind;
        const warm = current ? undefined : () => {
          if (navigator.onLine !== false) setWarmed(kind);
        };
        return (
          <Link key={kind} href={collectionKindMeta[kind].route}
            prefetch={!current && warmed === kind} onMouseEnter={warm} onPointerDown={warm} onFocus={warm}
            onClick={current ? (event) => { event.preventDefault(); onReset(); } : undefined}
            onNavigate={current ? undefined : startNavigationProgress}
            aria-current={current ? "page" : undefined} data-active={current}
            className={cn("top-nav-ai-link", current && "is-active")}>
            {collectionKindMeta[kind].label}
          </Link>
        );
      })}
    </nav>
  );
}

type NavProps = { sidebar: ShellNavigation; onRoot: () => void };

function memoViews(totals: Extract<ShellNavConfig, { kind: "memos" }>["memoTotals"]) {
  return [
    { view: "all", label: "全部", count: totals.note + totals.inbox + totals.done },
    { view: "note", label: "笔记", count: totals.note },
    { view: "inbox", label: "待办", count: totals.inbox },
  ] as const;
}

function activeView(view: MemoViewFilter) {
  return view === "done" ? "inbox" : view;
}

function ShellNav({ sidebar, onRoot }: NavProps) {
  if (sidebar.kind === "memos") {
    return (
      <nav aria-label="随记导航" className="top-nav">
        <div className="top-nav-group">
          {memoViews(sidebar.memoTotals).map(({ view, label, count }) => (
            <NavChip key={view} label={label} count={count} active={activeView(sidebar.memoView) === view}
              onClick={() => sidebar.onMemoView(view)} />
          ))}
        </div>
        <span className="top-nav-sep" aria-hidden />
        <MemoTagNavMenu
          tags={sidebar.memoTags}
          view={sidebar.memoView}
          tag={sidebar.tag}
          tagType={sidebar.memoTagType}
          onSelect={sidebar.onMemoTag}
          onManage={sidebar.onManageMemoTags}
        />
      </nav>
    );
  }

  const allChip = (
    <NavChip
      label="全部"
      count={sidebar.stats.total}
      active={sidebar.allActive ?? (!sidebar.folder && !sidebar.tag)}
      onClick={() => (sidebar.onAll ?? onRoot)()}
    />
  );

  return (
    <nav aria-label="收藏导航" className="top-nav">
      <div className="top-nav-group">
        {sidebar.kind === "skill" || sidebar.kind === "prompt" || sidebar.kind === "term" ? (
          <AiSwitcher
            key={sidebar.userId + sidebar.kind}
            active={sidebar.kind}
            onReset={() => (sidebar.onAll ?? onRoot)()}
          />
        ) : (
          allChip
        )}
      </div>
      <span className="top-nav-sep" aria-hidden />
      <div className="top-nav-links">
        <FolderNavMenu
          kind={sidebar.kind}
          userId={sidebar.userId}
          folders={sidebar.folders}
          current={sidebar.folder}
          unfiledCount={sidebar.unfiledCount}
          sort={sidebar.sort ?? (sidebar.kind === "site" ? "recent" : "updated")}
          onChanged={sidebar.onFoldersChanged}
          onFolder={sidebar.onFolder}
          onReadPrompt={sidebar.onReadPrompt}
          onFolderCreated={sidebar.onFolderCreated}
          onFolderDeleted={sidebar.onFolderDeleted}
        />
        <TagNavMenu
          tags={sidebar.tags}
          current={sidebar.tag}
          active={Boolean(sidebar.tag) && !sidebar.folder}
          onTag={sidebar.onTag}
          onManage={sidebar.onManageTags}
        />
      </div>
    </nav>
  );
}

function NavChip({ label, count, active, onClick }: {
  label: string;
  count?: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-current={active ? "page" : undefined}
      className={cn("top-nav-item", active && "is-active")}
    >
      {active && <m.span layoutId="top-nav-pill" className="top-nav-pill" transition={springSnappy} aria-hidden />}
      <span>{label}</span>
      {count !== undefined && <span className="top-nav-count">{count}</span>}
    </button>
  );
}
