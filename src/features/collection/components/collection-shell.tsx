"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { ChevronIcon, MenuIcon } from "@/components/icons";
import { PrimaryAction, type PrimaryActionConfig } from "@/components/primary-action";
import { Topbar } from "@/components/topbar";
import { useSidebarCollapsed } from "@/components/use-sidebar-collapsed";
import { cn } from "@/lib/utils";
import { CollectionSidebar, type SidebarConfig } from "./collection-sidebar";
import { MobileBottomNav } from "./mobile-bottom-nav";
import { MobileDirectorySheet } from "./mobile-directory-sheet";

const ROOT_LABELS = { site: "全部收藏", skill: "全部 Skills", memos: "随记" } as const;

type Crumb = { id: string; name: string };

/**
 * 页面骨架：侧栏 + 64px 顶栏（位置·条数 ｜ 唯一搜索 ｜ 唯一主操作）+ 正文。
 * 见 docs/design.md §5.0。
 */
export function CollectionShell({
  sidebar, path, onRoot, onPathFolder, count, search, primary, overlay, children,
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
  overlay?: React.ReactNode;
  children: React.ReactNode;
  rootLabel?: string;
  contentClassName?: string;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useSidebarCollapsed();
  const menuOpenRef = useRef(false);

  useEffect(() => {
    menuOpenRef.current = menuOpen;
  }, [menuOpen]);

  useEffect(() => {
    const media = window.matchMedia?.("(min-width: 768px)");
    const closeOnDesktop = () => {
      if (!media?.matches || !menuOpenRef.current) return;
      setMenuOpen(false);
      // The mobile trigger is hidden at >=768px, so focus a visible region instead.
      window.setTimeout(() => document.getElementById("main")?.focus({ preventScroll: true }), 0);
    };
    closeOnDesktop();
    media?.addEventListener("change", closeOnDesktop);
    return () => media?.removeEventListener("change", closeOnDesktop);
  }, []);

  function toggleSidebar() {
    setSidebarCollapsed(!sidebarCollapsed);
  }

  const root = rootLabel ?? ROOT_LABELS[sidebar.kind];
  const current = path.at(-1);
  const ancestors = path.slice(0, -1);

  return (
    <div className="app-bg mobile-app-shell flex min-h-screen" data-sidebar={sidebarCollapsed ? "collapsed" : "open"}>
      <a href="#main" className="skip-link">跳到主要内容</a>
      <aside className={cn("app-sidebar sticky top-0 hidden h-dvh shrink-0 flex-col md:flex", sidebarCollapsed && "is-collapsed")}>
        <CollectionSidebar {...sidebar} collapsed={sidebarCollapsed} onToggleCollapsed={toggleSidebar} />
      </aside>
      {menuOpen && <MobileDirectorySheet sidebar={sidebar} onClose={() => setMenuOpen(false)} />}
      <main id="main" tabIndex={-1} className="min-w-0 flex-1">
        <Topbar>
          <div className="topbar-inner">
            <button type="button" onClick={() => setMenuOpen(true)} aria-label="打开目录" aria-haspopup="dialog" aria-expanded={menuOpen} className="mobile-directory-trigger md:hidden">
              <MenuIcon size={18} /><span>目录</span>
            </button>
            <div className="topbar-trail" data-kind={sidebar.kind}>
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
              <h1 className="topbar-title" title={current?.name ?? root}>
                {current ? current.name : <button type="button" onClick={onRoot}>{root}</button>}
              </h1>
              {count !== undefined && (
                <span className="topbar-count">
                  <span className="sr-only">共 </span>{count ?? "—"}<span className="sr-only"> 条</span>
                </span>
              )}
            </div>
            <div className="topbar-search-slot">{search}</div>
            <PrimaryAction {...primary} />
          </div>
        </Topbar>
        <div className={contentClassName}>{children}</div>
      </main>
      <MobileBottomNav active={sidebar.kind} memosInbox={sidebar.memosInbox} />
      {overlay}
    </div>
  );
}
