"use client";

import { useState } from "react";
import Link, { useLinkStatus } from "next/link";
import {
  GlobeIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  NotebookPenIcon,
  SettingsIcon,
  ToolCaseIcon,
} from "@/components/icons";
import { Brand } from "@/components/brand";
import { lazyDialog } from "@/components/lazy-dialog";
import { ThemeToggle } from "@/components/theme-toggle";
import { UserAvatar } from "@/features/settings/components/user-avatar";
import type { PublicSettings } from "@/features/settings/types";
import type { MemoTotals, MemoViewFilter } from "@/features/memos/schema";
import type { MemoTag, MemoTagType } from "@/server/db/memos";
import { cn } from "@/lib/utils";
import {
  collectionKindMeta,
  collectionKinds,
  type CollectionKind,
} from "@/lib/kinds";
import type { Folder, SortKey } from "@/server/db/bookmarks";
import { LogoutButton } from "./logout-button";
import { CollectionDirectory } from "./collection-directory";

const SettingsDialog = lazyDialog(() =>
  import("@/features/settings/components/settings-dialog").then((m) => m.SettingsDialog),
);

type SharedSidebarConfig = {
  email: string;
  settings: PublicSettings;
  tags: { name: string; count: number }[];
  tag: string | null;
  memosInbox?: number;
  onImport?: () => void;
  onBookmarklet?: () => void;
  onManageTags?: () => void;
  onTag: (name: string | null) => void;
};

export type SidebarConfig = SharedSidebarConfig &
  (
    | {
        kind: CollectionKind;
        /** 文件夹浮层预览直属收藏时使用；缺省时只列子文件夹。 */
        userId?: string;
        sort?: SortKey;
        /** 网站「全部」列表（all=1）。 */
        onAll?: () => void;
        /** 「全部」列表当前是否激活（网站 all=1）。 */
        allActive?: boolean;
        /** Skills「发现 Skills」入口（打开搜索模态框）。 */
        onDiscover?: () => void;
        discoverActive?: boolean;
        folders: Folder[];
        folder: string | null;
        stats: { total: number; thisWeek: number };
        unfiledCount: number;
        onFolder: (id: string | null) => void;
        onFolderCreated?: (folder: {
          id: string;
          name: string;
          parentId: string | null;
        }) => void;
        onFolderDeleted?: (id: string) => void;
      }
    | {
        kind: "memos";
        memoView: MemoViewFilter;
        memoTotals: MemoTotals;
        onMemoView: (view: MemoViewFilter) => void;
        memoTags: MemoTag[];
        memoTagType?: MemoTagType;
        onMemoTag: (name: string | undefined, type: MemoTagType) => void;
        onManageMemoTags: (type: MemoTagType) => void;
      }
  );

export type SidebarProps = SidebarConfig & {
  onNavigate?: () => void;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
};

export function CollectionSidebar(props: SidebarProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { kind, email, settings } = props;
  const collapsed = props.collapsed ?? false;


  return (
    <div
      className={cn(
        "flex h-full min-h-0 flex-col",
        collapsed && "items-stretch",
      )}
    >
      <div
        className={cn(
          "flex items-center gap-2",
          collapsed ? "flex-col" : "justify-between",
        )}
      >
        <Brand
          href="/"
          subtitle="PRIVATE LIBRARY"
          onClick={props.onNavigate}
          compact={collapsed}
          className={cn("min-w-0", !collapsed && "px-1")}
        />
        {props.onToggleCollapsed && (
          <button
            type="button"
            onClick={props.onToggleCollapsed}
            aria-label={collapsed ? "展开侧栏" : "收起侧栏"}
            aria-expanded={!collapsed}
            title={collapsed ? "展开侧栏" : "收起侧栏"}
            className="icon-button shrink-0"
          >
            {collapsed ? (
              <PanelLeftOpenIcon size={15} />
            ) : (
              <PanelLeftCloseIcon size={15} />
            )}
          </button>
        )}
      </div>

      <nav
        aria-label="主要导航"
        className={cn("kind-switch mt-3", collapsed && "is-compact")}
      >
        {collectionKinds.map((item) => (
          <Link
            key={item}
            href={collectionKindMeta[item].route}
            onClick={() => props.onNavigate?.()}
            prefetch
            aria-label={collectionKindMeta[item].label}
            title={collapsed ? collectionKindMeta[item].label : undefined}
            aria-current={item === kind ? "page" : undefined}
            className={cn("kind-switch-item", item === kind && "is-active")}
          >
            {item === "site" ? (
              <GlobeIcon size={14} />
            ) : (
              <ToolCaseIcon size={14} />
            )}
            {!collapsed && (
              <span className="min-w-0 truncate">
                {collectionKindMeta[item].label}
              </span>
            )}
            {!collapsed && <LinkPending />}
          </Link>
        ))}
        <Link
          href="/memos"
          aria-label="随记"
          title={collapsed ? "随记" : undefined}
          onClick={() => props.onNavigate?.()}
          aria-current={kind === "memos" ? "page" : undefined}
          className={cn("kind-switch-item", kind === "memos" && "is-active")}
        >
          <NotebookPenIcon size={14} className="shrink-0" />
          {!collapsed && (
            <>
              <span className="min-w-0 truncate">随记</span>
              {(props.memosInbox ?? 0) > 0 && (
                <span className="font-mono text-[10px] tabular-nums opacity-55">
                  {props.memosInbox}
                </span>
              )}
            </>
          )}
        </Link>
      </nav>

      <CollectionDirectory config={props} collapsed={collapsed} onNavigate={props.onNavigate} />

      <div
        className={cn(
          "flex shrink-0 items-center gap-2 border-t border-border",
          collapsed
            ? "mt-auto flex-col px-0 pt-4"
            : "mt-3 justify-between px-1.5 pt-3",
        )}
      >
        {!collapsed && (
          <div className="flex min-w-0 flex-1 items-center gap-2 px-1 py-1">
            <UserAvatar
              name={settings.displayName}
              email={email}
              avatarUrl={settings.avatarUrl}
              size={28}
            />
            <span className="min-w-0 flex-1">
              <span className="section-label block">账号</span>
              <span
                className="mt-0.5 block truncate text-[12px] text-muted"
                title={email}
              >
                {settings.displayName || email}
              </span>
            </span>
          </div>
        )}
        <div
          className={cn(
            "flex shrink-0 items-center",
            collapsed ? "flex-col gap-1" : "gap-0.5",
          )}
        >
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="设置"
            title="设置"
            className="icon-button"
          >
            <SettingsIcon size={15} />
          </button>
          <LogoutButton collapsed={collapsed} />
        </div>
      </div>

      {settingsOpen && (
        <SettingsDialog
          email={email}
          settings={settings}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}

function LinkPending() {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden
      className={cn(
        "size-1.5 rounded-full bg-current transition-opacity duration-150",
        pending ? "animate-pulse opacity-70" : "opacity-0",
      )}
    />
  );
}
