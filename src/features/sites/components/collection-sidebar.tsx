"use client";

import { useState } from "react";
import Link, { useLinkStatus } from "next/link";
import {
  ArchiveIcon,
  BookmarkIcon,
  FolderIcon,
  InboxIcon,
  LogoutIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  PlusIcon,
  SettingsIcon,
  SparklesIcon,
  UploadIcon,
} from "@/components/icons";
import { Brand } from "@/components/brand";
import { logoutAction } from "@/features/auth/actions";
import { SettingsDialog } from "@/features/settings/components/settings-dialog";
import { UserAvatar } from "@/features/settings/components/user-avatar";
import type { PublicSettings } from "@/features/settings/types";
import { cn } from "@/lib/utils";
import { collectionKindMeta, collectionKinds, type CollectionKind } from "@/lib/kinds";
import type { Folder } from "@/server/db/bookmarks";
import { FolderRail, UNFILED } from "./folder-rail";
import { SidebarTagsDialog } from "./sidebar-tags-dialog";

export type SidebarProps = {
  kind: CollectionKind;
  email: string;
  settings: PublicSettings;
  folders: Folder[];
  tags: { name: string; count: number }[];
  folder: string | null;
  showArchived: boolean;
  tag: string | null;
  stats: { total: number; thisWeek: number };
  unfiledCount: number;
  archivedCount: number;
  onCreate: () => void;
  onImport?: () => void;
  onBookmarklet?: () => void;
  onManageTags?: () => void;
  onFolder: (id: string | null) => void;
  onArchived: () => void;
  onTag: (name: string | null) => void;
  actionLabel?: string;
  onNavigate?: () => void;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
};

export function CollectionSidebar(props: SidebarProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tagsOpen, setTagsOpen] = useState(false);
  const {
    kind,
    email,
    settings,
    folders,
    tags,
    folder,
    showArchived,
    tag,
    stats,
    unfiledCount,
    archivedCount,
  } = props;
  const collapsed = props.collapsed ?? false;

  function selectFolder(id: string | null) {
    props.onFolder(id);
    props.onNavigate?.();
  }

  return (
    <div className={cn("flex h-full min-h-0 flex-col", collapsed && "items-stretch")}>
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
            {collapsed ? <PanelLeftOpenIcon size={15} /> : <PanelLeftCloseIcon size={15} />}
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={() => {
          props.onCreate();
          props.onNavigate?.();
        }}
        className={cn("side-action mt-4", collapsed && "is-compact")}
        aria-label={props.actionLabel ?? "新增收藏"}
        title={collapsed ? (props.actionLabel ?? "新增收藏") : undefined}
      >
        <PlusIcon size={15} />
        {!collapsed && (props.actionLabel ?? "新增收藏")}
      </button>

      {props.onImport && (
        <button
          type="button"
          onClick={() => {
            props.onImport?.();
            props.onNavigate?.();
          }}
          className={cn("side-action-secondary", collapsed && "is-compact")}
          aria-label="导入书签"
          title={collapsed ? "导入书签" : undefined}
        >
          <UploadIcon size={13} />
          {!collapsed && "导入书签"}
        </button>
      )}

      {props.onBookmarklet && (
        <button
          type="button"
          onClick={() => {
            props.onBookmarklet?.();
            props.onNavigate?.();
          }}
          className={cn("side-action-secondary", collapsed && "is-compact")}
          aria-label="一键保存"
          title={collapsed ? "一键保存" : undefined}
        >
          <BookmarkIcon size={13} />
          {!collapsed && "一键保存"}
        </button>
      )}

      <div className={cn("side-group mt-4", collapsed && "justify-center px-0")}>
        {!collapsed && <span className="section-label">分类</span>}
        {collapsed && <span className="rail-divider" aria-hidden />}
      </div>
      <nav aria-label="收藏分类" className="space-y-1">
        {collectionKinds.map((item) => (
          <Link
            key={item}
            href={collectionKindMeta[item].route}
            onClick={() => props.onNavigate?.()}
            prefetch
            aria-label={collectionKindMeta[item].label}
            title={collapsed ? collectionKindMeta[item].label : undefined}
            className={cn(
              "nav-row",
              collapsed && "is-compact",
              item === kind && "is-inverse",
            )}
          >
            <span className={cn("shrink-0", item === kind ? "opacity-85" : "opacity-65")}>
              {item === "site" ? <InboxIcon size={16} /> : <SparklesIcon size={16} />}
            </span>
            {!collapsed && (
              <>
                <span className="flex-1 truncate">{collectionKindMeta[item].label}</span>
                <LinkPending />
              </>
            )}
          </Link>
        ))}
      </nav>

      <div className="mt-4 border-t border-border pt-3">
        <div className={cn("side-group", collapsed && "justify-center px-0")}>
          {!collapsed ? (
            <>
              <span className="section-label">{collectionKindMeta[kind].label}</span>
              <span className="font-mono text-[10px] tabular-nums text-muted/60">
                {stats.total + archivedCount}
              </span>
            </>
          ) : (
            <span className="rail-divider" aria-hidden />
          )}
        </div>
        <nav className="space-y-1">
          <RailButton
            active={!folder && !showArchived}
            onClick={() => selectFolder(null)}
            icon={<InboxIcon size={16} />}
            label="全部收藏"
            count={stats.total}
            collapsed={collapsed}
          />
          <RailButton
            active={folder === UNFILED && !showArchived}
            onClick={() => selectFolder(UNFILED)}
            icon={<FolderIcon size={16} />}
            label="未归档"
            count={unfiledCount}
            collapsed={collapsed}
          />
          <RailButton
            active={showArchived}
            onClick={() => {
              props.onArchived();
              props.onNavigate?.();
            }}
            icon={<ArchiveIcon size={16} />}
            label="归档"
            count={archivedCount}
            collapsed={collapsed}
          />
        </nav>
      </div>

      {!collapsed && (
        <>
          <div className="side-group mt-4">
            <span className="section-label">文件夹</span>
            <span className="font-mono text-[10px] tabular-nums text-muted/60">
              {folders.length}
            </span>
          </div>
          <div className="min-h-0 flex-1">
            <FolderRail
              kind={kind}
              folders={folders}
              selected={folder}
              onSelect={(id) => {
                selectFolder(id);
              }}
            />
          </div>
        </>
      )}

      {!collapsed && tags.length > 0 && (
        <div className="mt-3 border-t border-border pt-3">
          <div className="side-group">
            <span className="section-label">标签</span>
            {props.onManageTags && (
              <button
                type="button"
                onClick={props.onManageTags}
                className="text-[10px] text-muted transition-colors hover:text-ink"
              >
                管理
              </button>
            )}
          </div>
          <div className="flex max-h-[4.4rem] flex-wrap gap-1.5 overflow-hidden px-1">
            {tags.slice(0, 10).map((item) => (
              <button
                key={item.name}
                type="button"
                onClick={() => {
                  props.onTag(tag === item.name ? null : item.name);
                  props.onNavigate?.();
                }}
                className={cn("chip max-w-full", tag === item.name && "chip-active")}
              >
                <span className="truncate">{item.name}</span>
                <span className="font-mono text-[10px] tabular-nums opacity-55">{item.count}</span>
              </button>
            ))}
          </div>
          {tags.length > 0 && (
            <button
              type="button"
              onClick={() => setTagsOpen(true)}
              className="mt-1.5 px-1 text-[10.5px] text-muted transition-colors hover:text-ink"
            >
              查看全部 {tags.length} 个标签
            </button>
          )}
        </div>
      )}

      <div
        className={cn(
          "flex items-center gap-2 border-t border-border",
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
              <span className="mt-0.5 block truncate text-[12px] text-muted" title={email}>
                {settings.displayName || email}
              </span>
            </span>
          </div>
        )}
        <div className={cn("flex shrink-0 items-center", collapsed ? "flex-col gap-1" : "gap-0.5")}>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="设置"
            title="设置"
            className="icon-button"
          >
            <SettingsIcon size={15} />
          </button>
          <form action={logoutAction}>
            <button
              type="submit"
              aria-label="退出登录"
              title={collapsed ? "退出登录" : undefined}
              className="icon-button"
            >
              <LogoutIcon size={15} />
            </button>
          </form>
        </div>
      </div>

      {settingsOpen && (
        <SettingsDialog
          email={email}
          settings={settings}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {tagsOpen && (
        <SidebarTagsDialog
          tags={tags}
          active={tag}
          onSelect={(name) => {
            props.onTag(name);
            props.onNavigate?.();
          }}
          onClose={() => setTagsOpen(false)}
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

function RailButton({
  active,
  onClick,
  icon,
  label,
  count,
  collapsed,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  count: number;
  collapsed?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={collapsed ? label : undefined}
      className={cn("nav-row", collapsed && "is-compact", active && "is-active")}
    >
      <span className="shrink-0 opacity-70">{icon}</span>
      {!collapsed && (
        <>
          <span className="flex-1 truncate">{label}</span>
          <span className="font-mono text-[11px] tabular-nums opacity-55">{count}</span>
        </>
      )}
    </button>
  );
}
