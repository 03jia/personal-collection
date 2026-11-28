"use client";

import { useEffect, useRef, useState } from "react";
import { useDialogLayer } from "@/components/dialog-layer";
import { ChevronIcon, MenuIcon } from "@/components/icons";
import { Topbar } from "@/components/topbar";
import { cn } from "@/lib/utils";
import { readPreference, writePreference } from "@/lib/preferences";
import type { CollectionKind } from "@/lib/kinds";
import type { PublicSettings } from "@/features/settings/types";
import type { Folder } from "@/server/db/bookmarks";
import { CollectionSidebar } from "./collection-sidebar";

type SidebarConfig = {
  kind: CollectionKind;
  email: string;
  settings: PublicSettings;
  folders: Folder[];
  tags: { name: string; count: number }[];
  folder: string | null;
  tag: string | null;
  stats: { total: number; thisWeek: number };
  unfiledCount: number;
  memosInbox?: number;
  actionLabel?: string;
  onCreate: () => void;
  onImport?: () => void;
  onBookmarklet?: () => void;
  onManageTags?: () => void;
  onFolder: (id: string | null) => void;
  onFolderCreated?: (folder: { id: string; name: string; parentId: string | null }) => void;
  onFolderDeleted?: (id: string) => void;
  onTag: (name: string | null) => void;
};

export function CollectionShell({
  sidebar,
  path,
  onRoot,
  onPathFolder,
  actions,
  overlay,
  children,
}: {
  sidebar: SidebarConfig;
  path: { id: string; name: string }[];
  onRoot: () => void;
  onPathFolder: (id: string) => void;
  actions: React.ReactNode;
  overlay?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  useEffect(() => {
    setSidebarCollapsed(
      readPreference("pc.sidebar", ["open", "collapsed"] as const, "open") === "collapsed",
    );
  }, []);

  function toggleSidebar() {
    const next = !sidebarCollapsed;
    setSidebarCollapsed(next);
    writePreference("pc.sidebar", next ? "collapsed" : "open");
  }

  return (
    <div
      className="app-bg flex min-h-screen"
      data-sidebar={sidebarCollapsed ? "collapsed" : "open"}
    >
      <a href="#main" className="skip-link">
        跳到主要内容
      </a>

      <aside
        className={cn(
          "app-sidebar sticky top-0 hidden h-screen shrink-0 flex-col md:flex",
          sidebarCollapsed && "is-collapsed",
        )}
      >
        <CollectionSidebar
          {...sidebar}
          collapsed={sidebarCollapsed}
          onToggleCollapsed={toggleSidebar}
        />
      </aside>

      {menuOpen && <MobileMenu sidebar={sidebar} onClose={() => setMenuOpen(false)} />}

      <main id="main" tabIndex={-1} className="min-w-0 flex-1">
        <Topbar>
          <div className="topbar-inner">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="打开菜单"
              className="icon-button -ml-1.5 md:hidden"
            >
              <MenuIcon size={18} />
            </button>

            <div className="breadcrumb">
              <button
                type="button"
                onClick={onRoot}
                className="shrink-0"
              >
                全部收藏
              </button>
              {path.map((item) => (
                <span key={item.id} className="flex min-w-0 items-center gap-1.5">
                  <ChevronIcon size={11} className="shrink-0 opacity-45" />
                  <button
                    type="button"
                    onClick={() => onPathFolder(item.id)}
                    className="max-w-[10rem] truncate"
                  >
                    {item.name}
                  </button>
                </span>
              ))}
            </div>

            <div className="ml-auto flex items-center gap-2">{actions}</div>
          </div>
        </Topbar>

        <div className="page-content">{children}</div>
      </main>

      {overlay}
    </div>
  );
}

function MobileMenu({
  sidebar,
  onClose,
}: {
  sidebar: SidebarConfig;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogLayer(panelRef, { onEscape: onClose });

  return (
    <div className="fade-in fixed inset-0 z-50 md:hidden">
      <button
        type="button"
        aria-label="关闭菜单"
        onClick={onClose}
        className="absolute inset-0 bg-ink/35 backdrop-blur-sm"
      />
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="导航菜单"
        className="menu-in absolute inset-y-0 left-0 flex w-[min(20rem,88vw)] flex-col border-r border-border bg-surface px-5 py-6 shadow-float"
      >
        <CollectionSidebar {...sidebar} onNavigate={onClose} />
      </div>
    </div>
  );
}
