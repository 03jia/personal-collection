"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronIcon, MenuIcon, NotebookPenIcon, PlusIcon, SearchIcon } from "@/components/icons";
import { Topbar } from "@/components/topbar";
import { cn } from "@/lib/utils";
import { readPreference, writePreference } from "@/lib/preferences";
import { CollectionSidebar, type SidebarConfig } from "./collection-sidebar";
import { MobileBottomNav } from "./mobile-bottom-nav";
import { MobileDirectorySheet } from "./mobile-directory-sheet";

export function CollectionShell({
  sidebar, path, onRoot, onPathFolder, actions, overlay, children,
  rootLabel = "全部收藏", contentClassName = "page-content",
}: {
  sidebar: SidebarConfig;
  path: { id: string; name: string }[];
  onRoot: () => void;
  onPathFolder?: (id: string) => void;
  actions: React.ReactNode;
  overlay?: React.ReactNode;
  children: React.ReactNode;
  rootLabel?: string;
  contentClassName?: string;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const menuOpenRef = useRef(false);

  useEffect(() => {
    menuOpenRef.current = menuOpen;
  }, [menuOpen]);

  useEffect(() => {
    setSidebarCollapsed(readPreference("pc.sidebar", ["open", "collapsed"] as const, "open") === "collapsed");
  }, []);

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
    const next = !sidebarCollapsed;
    setSidebarCollapsed(next);
    writePreference("pc.sidebar", next ? "collapsed" : "open");
  }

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
            <span className="min-w-0 flex-1 truncate text-center text-base font-medium md:hidden">{path.at(-1)?.name ?? (sidebar.kind === "site" ? "网站" : sidebar.kind === "skill" ? "Skill" : "随记")}</span>
            <div className="breadcrumb hidden md:flex">
              <button type="button" onClick={onRoot} className="shrink-0">{rootLabel}</button>
              {path.map((item) => (
                <span key={item.id} className="flex min-w-0 items-center gap-1.5">
                  <ChevronIcon size={11} className="shrink-0 opacity-45" />
                  {onPathFolder ? <button type="button" onClick={() => onPathFolder(item.id)} className="max-w-[10rem] truncate">{item.name}</button> : <span className="max-w-[10rem] truncate">{item.name}</span>}
                </span>
              ))}
            </div>
            <button type="button" onClick={sidebar.onCreate} aria-label={sidebar.actionLabel ?? "新增收藏"} className="icon-button mobile-primary-action md:hidden">{sidebar.kind === "skill" ? <SearchIcon size={20} /> : sidebar.kind === "memos" ? <NotebookPenIcon size={20} /> : <PlusIcon size={20} />}</button>
            <div className="ml-auto hidden items-center gap-2 md:flex">{actions}</div>
          </div>
        </Topbar>
        <div className={contentClassName}>{children}</div>
      </main>
      <MobileBottomNav active={sidebar.kind} memosInbox={sidebar.memosInbox} />
      {overlay}
    </div>
  );
}
