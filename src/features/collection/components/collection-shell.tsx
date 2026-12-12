"use client";

import { Fragment, useState } from "react";
import * as m from "motion/react-m";
import { Brand } from "@/components/brand";
import { ChevronDownIcon, ChevronIcon } from "@/components/icons";
import type { PrimaryActionConfig } from "@/components/primary-action";
import { Topbar } from "@/components/topbar";
import type { MemoViewFilter } from "@/features/memos/schema";
import { springSnappy } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { AppDock } from "./app-dock";
import { FolderNavMenu } from "./folder-nav-menu";
import { TagNavMenu } from "./tag-nav-menu";
import type { SidebarConfig } from "./collection-sidebar";
import { MobileDirectorySheet } from "./mobile-directory-sheet";

const ROOT_LABELS = { site: "全部收藏", skill: "全部 Skills", memos: "随记" } as const;

type Crumb = { id: string; name: string };

/**
 * 页面骨架（布局重构步骤 1）：顶部栏（品牌 ｜ 类型导航 ｜ 视图工具）+ 正文 + 底部 Dock。
 * 侧栏已退役；文件夹、标签与管理入口暂由「打开目录」面板承载，步骤 2–3 改为悬浮浮层。
 */
export function CollectionShell({
  sidebar, path, onRoot, onPathFolder, count, search, primary, tools, overlay, children,
  rootLabel, contentClassName = "page-content",
}: {
  sidebar: SidebarConfig;
  path: Crumb[];
  onRoot: () => void;
  onPathFolder?: (id: string) => void;
  /** 当前视图条数；null 表示加载中（显示 —），undefined 表示不显示。 */
  count?: number | null;
  search: React.ReactNode;
  primary: PrimaryActionConfig;
  /** 顶部栏右侧的视图工具（排序、视图、日期）。 */
  tools?: React.ReactNode;
  overlay?: React.ReactNode;
  children: React.ReactNode;
  rootLabel?: string;
  contentClassName?: string;
}) {
  const [directoryOpen, setDirectoryOpen] = useState(false);

  const root = rootLabel ?? ROOT_LABELS[sidebar.kind];
  const current = path.at(-1);
  const ancestors = path.slice(0, -1);
  const total = sidebar.kind === "memos"
    ? sidebar.memoTotals.note + sidebar.memoTotals.inbox + sidebar.memoTotals.done
    : sidebar.stats.total;
  const meta = `PRIVATE LIBRARY · ${total} ${sidebar.kind === "memos" ? "条随记" : "项收录"}`;

  return (
    <div className="app-bg app-shell min-h-screen">
      <a href="#main" className="skip-link">跳到主要内容</a>
      <Topbar>
        <div className="topbar-inner app-topbar">
          <Brand href="/" subtitle={meta} className="app-brand min-w-0" />
          <ShellNav
            sidebar={sidebar}
            onRoot={onRoot}
            directoryOpen={directoryOpen}
            onOpenDirectory={() => setDirectoryOpen(true)}
          />
          <div className="app-topbar-tools">{tools}</div>
        </div>
      </Topbar>
      {directoryOpen && <MobileDirectorySheet sidebar={sidebar} onClose={() => setDirectoryOpen(false)} />}
      <main id="main" tabIndex={-1} className="min-w-0">
        <div className={contentClassName}>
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
          </div>
          {children}
        </div>
      </main>
      <AppDock active={sidebar.kind} memosInbox={sidebar.memosInbox} search={search} primary={primary} />
      {overlay}
    </div>
  );
}

/** 顶部类型导航：网站 / Skills 为「全部 ｜ 文件夹 ▾ ｜ 标签 ▾」；随记标签暂由目录面板承载（步骤 6 改浮层）。 */
function ShellNav({ sidebar, onRoot, directoryOpen, onOpenDirectory }: {
  sidebar: SidebarConfig;
  onRoot: () => void;
  directoryOpen: boolean;
  onOpenDirectory: () => void;
}) {
  const directory = (label: string) => (
    <button
      type="button"
      onClick={onOpenDirectory}
      aria-label="打开目录"
      aria-haspopup="dialog"
      aria-expanded={directoryOpen}
      className="top-nav-item"
    >
      <span>{label}</span>
      <ChevronDownIcon size={12} className="opacity-60" />
    </button>
  );

  if (sidebar.kind === "memos") {
    const totals = sidebar.memoTotals;
    const chip = (view: MemoViewFilter, label: string, count: number | undefined) => (
      <NavChip
        key={view}
        label={label}
        count={count}
        active={sidebar.memoView === view}
        onClick={() => sidebar.onMemoView(view)}
      />
    );
    return (
      <nav aria-label="随记导航" className="top-nav">
        {chip("all", "全部随记", totals.note + totals.inbox + totals.done)}
        {chip("note", "笔记", totals.note)}
        <div role="group" aria-label="待办" className="top-nav-group">
          <span className="top-nav-group-label" aria-hidden>待办<span className="top-nav-count">{totals.inbox + totals.done}</span></span>
          {chip("inbox", "待处理", totals.inbox)}
          {chip("done", "已完成", totals.done)}
        </div>
        {chip("today", "今日记录", totals.today)}
        {directory("标签")}
      </nav>
    );
  }

  return (
    <nav aria-label="收藏导航" className="top-nav">
      <NavChip label="全部" count={sidebar.stats.total} active={sidebar.allActive ?? (!sidebar.folder && !sidebar.tag)} onClick={sidebar.onAll ?? onRoot} />
      {sidebar.onDiscover && (
        <NavChip label="发现 Skills" active={Boolean(sidebar.discoverActive)} onClick={sidebar.onDiscover} />
      )}
      <FolderNavMenu
        kind={sidebar.kind}
        userId={sidebar.userId}
        folders={sidebar.folders}
        current={sidebar.folder}
        unfiledCount={sidebar.unfiledCount}
        sort={sidebar.sort ?? (sidebar.kind === "site" ? "recent" : "updated")}
        onFolder={sidebar.onFolder}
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
