"use client";

import { useState } from "react";
import Link, { useLinkStatus } from "next/link";
import {
  BookmarkIcon,
  CalendarIcon,
  CheckIcon,
  CircleCheckBigIcon,
  ChevronIcon,
  FolderIcon,
  InboxIcon,
  ListIcon,
  ListTodoIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  PenIcon,
  NotebookPenIcon,
  PlusIcon,
  SettingsIcon,
  SparklesIcon,
  UploadIcon,
  TagsIcon,
  HashIcon,
  ToolCaseIcon,
} from "@/components/icons";
import { Brand } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { UNFILED } from "@/features/collection/folders";
import { SettingsDialog } from "@/features/settings/components/settings-dialog";
import { UserAvatar } from "@/features/settings/components/user-avatar";
import type { PublicSettings } from "@/features/settings/types";
import type { MemoTotals, MemoViewFilter } from "@/features/memos/schema";
import { cn } from "@/lib/utils";
import {
  collectionKindMeta,
  collectionKinds,
  type CollectionKind,
} from "@/lib/kinds";
import type { Folder } from "@/server/db/bookmarks";
import { FolderRail } from "./folder-rail";
import { LogoutButton } from "./logout-button";
import { SidebarTagsDialog } from "./sidebar-tags-dialog";
import { GlobeIcon } from "lucide-react";

type SharedSidebarConfig = {
  email: string;
  settings: PublicSettings;
  tags: { name: string; count: number }[];
  tag: string | null;
  memosInbox?: number;
  onCreate: () => void;
  onImport?: () => void;
  onBookmarklet?: () => void;
  onManageTags?: () => void;
  onTag: (name: string | null) => void;
  actionLabel?: string;
};

export type SidebarConfig = SharedSidebarConfig &
  (
    | {
        kind: CollectionKind;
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
      }
  );

export type SidebarProps = SidebarConfig & {
  onNavigate?: () => void;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
};

export function CollectionSidebar(props: SidebarProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [tagsExpanded, setTagsExpanded] = useState(true);
  const { kind, email, settings, tags, tag } = props;
  const collapsed = props.collapsed ?? false;
  const memoTags = tags.slice(0, 8);
  if (tag && !memoTags.some((item) => item.name === tag)) {
    memoTags.splice(
      7,
      1,
      tags.find((item) => item.name === tag) ?? { name: tag, count: 0 },
    );
  }

  function selectFolder(id: string | null) {
    if (props.kind !== "memos") props.onFolder(id);
    props.onNavigate?.();
  }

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

      {(props.onImport || props.onBookmarklet) && (
        <div
          className={cn(
            "mt-2 grid gap-1.5",
            collapsed ? "grid-cols-1" : "grid-cols-2",
          )}
        >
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
        </div>
      )}

      <div className="scroll-area mt-3 flex min-h-0 flex-1 flex-col overflow-y-auto border-t border-border pt-2">
        {props.kind === "memos" ? (
          !collapsed && (
            <>
              <nav aria-label="随记视图" className="space-y-1">
                {(
                  [
                    [
                      "all",
                      "全部随记",
                      props.memoTotals.note +
                        props.memoTotals.inbox +
                        props.memoTotals.done,
                      <ListIcon key="all" size={16} />,
                    ],
                    [
                      "note",
                      "笔记",
                      props.memoTotals.note,
                      <NotebookPenIcon key="note" size={16} />,
                    ],
                  ] as const
                ).map(([view, label, count, icon]) => (
                  <RailButton
                    key={view}
                    active={props.memoView === view}
                    label={label}
                    count={count}
                    icon={icon}
                    onClick={() => {
                      props.onMemoView(view);
                      props.onNavigate?.();
                    }}
                  />
                ))}
                <div role="group" aria-label="待办" className="space-y-1">
                  <div className="side-group mb-0 min-h-9 text-[13px] text-muted">
                    <span className="flex items-center gap-2">
                      <ListTodoIcon size={16} />
                      待办
                    </span>
                    <span className="font-mono text-[11px] tabular-nums opacity-55">
                      {props.memoTotals.inbox + props.memoTotals.done}
                    </span>
                  </div>
                  <div className="ml-4 space-y-1 border-l border-border pl-2">
                    {(
                      [
                        [
                          "inbox",
                          "待处理",
                          props.memoTotals.inbox,
                          <InboxIcon key="inbox" size={16} />,
                        ],
                        [
                          "done",
                          "已完成",
                          props.memoTotals.done,
                          <CircleCheckBigIcon key="done" size={16} />,
                        ],
                      ] as const
                    ).map(([view, label, count, icon]) => (
                      <RailButton
                        key={view}
                        active={props.memoView === view}
                        label={label}
                        count={count}
                        icon={icon}
                        onClick={() => {
                          props.onMemoView(view);
                          props.onNavigate?.();
                        }}
                      />
                    ))}
                  </div>
                </div>
                <RailButton
                  active={props.memoView === "today"}
                  label="今日记录"
                  count={props.memoTotals.today}
                  icon={<CalendarIcon size={16} />}
                  onClick={() => {
                    props.onMemoView("today");
                    props.onNavigate?.();
                  }}
                />
              </nav>
              <div className="mt-4 border-t border-border pt-3">
                <button
                  type="button"
                  className="side-group min-h-9 w-full"
                  aria-expanded={tagsExpanded}
                  aria-label={tagsExpanded ? "收起随记标签" : "展开随记标签"}
                  onClick={() => setTagsExpanded((value) => !value)}
                >
                  
                  <span className="section-label flex items-center gap-2">
                    <TagsIcon size={16}/>
                    标签
                    <span className="memo-tag-count bg-subtle/70 inline-flex h-4 min-w-4 items-center justify-center rounded-full border border-border px-1 py-0.5 leading-none tracking-normal">{tags.length}</span>
                  </span>
          
                  
                  <ChevronIcon
                    size={12}
                    className={cn(
                      "transition-transform",
                      tagsExpanded && "rotate-90",
                    )}
                  />
                </button>
                <div
                  role="group"
                  aria-label="按标签筛选"
                  className="memo-tag-index"
                >
                  {(tagsExpanded
                    ? memoTags
                    : memoTags.filter((item) => item.name === tag)
                  ).map((item) => (
                    <button
                      key={item.name}
                      type="button"
                      className={cn(
                        "memo-index-tag",
                        tag === item.name && "is-selected",
                      )}
                      aria-label={`筛选随记标签 ${item.name}`}
                      aria-pressed={tag === item.name}
                      title={item.name}
                      onClick={() => {
                        props.onTag(tag === item.name ? null : item.name);
                        props.onNavigate?.();
                      }}
                    >
                      <HashIcon size={14}/>
                      <span className="memo-tag-name">{item.name}</span>
                      <span className="memo-tag-count">{item.count}</span>
                    </button>
                  ))}
                </div>
                {tagsExpanded &&
                  (tags.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => setTagsOpen(true)}
                      className="mt-2 min-h-9 px-2 text-left text-[12px] text-muted transition-colors hover:text-ink"
                    >
                      查看全部 {tags.length} 个标签
                    </button>
                  ) : (
                    <p className="px-2 text-[12px] leading-relaxed text-muted">
                      记录时添加标签，方便以后查找。
                    </p>
                  ))}
              </div>
            </>
          )
        ) : (
          <>
            <div>
              {collapsed && (
                <div className="mb-2 flex justify-center">
                  <span className="rail-divider" aria-hidden />
                </div>
              )}
              <nav className="space-y-1">
                <RailButton
                  active={!props.folder}
                  onClick={() => selectFolder(null)}
                  icon={<InboxIcon size={16} />}
                  label="全部收藏"
                  count={props.stats.total}
                  collapsed={collapsed}
                />
                <RailButton
                  active={props.folder === UNFILED}
                  onClick={() => selectFolder(UNFILED)}
                  icon={<FolderIcon size={16} />}
                  label="未分类"
                  count={props.unfiledCount}
                  collapsed={collapsed}
                />
              </nav>
            </div>

            {!collapsed && (
              <>
                <div className="side-group mt-3">
                  <span className="section-label">文件夹</span>
                  <span className="font-mono text-[10px] tabular-nums text-muted/60">
                    {props.folders.length}
                  </span>
                </div>
                <div className="min-h-0 flex-1">
                  <FolderRail
                    kind={props.kind}
                    folders={props.folders}
                    selected={props.folder}
                    onFolderCreated={props.onFolderCreated}
                    onFolderDeleted={props.onFolderDeleted}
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
                <div className="flex max-h-[3.9rem] flex-wrap gap-1.5 overflow-hidden px-1">
                  {tags.slice(0, 10).map((item) => (
                    <button
                      key={item.name}
                      type="button"
                      onClick={() => {
                        props.onTag(tag === item.name ? null : item.name);
                        props.onNavigate?.();
                      }}
                      title={item.name}
                      className={cn(
                        "chip h-7 max-w-[calc(50%-0.375rem)] gap-1.5 px-2.5 text-[12px]",
                        tag === item.name && "chip-active",
                      )}
                    >
                      <span className="min-w-0 flex-1 truncate text-left">
                        {item.name}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] tabular-nums opacity-55">
                        {item.count}
                      </span>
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
          </>
        )}
      </div>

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
  count?: number;
  collapsed?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-current={active ? "page" : undefined}
      title={collapsed ? label : undefined}
      className={cn(
        "nav-row",
        collapsed && "is-compact",
        active && "is-active",
      )}
    >
      <span className="shrink-0 opacity-70">{icon}</span>
      {!collapsed && (
        <>
          <span className="flex-1 truncate">{label}</span>
          <span className="font-mono text-[11px] tabular-nums opacity-55">
            {count}
          </span>
        </>
      )}
    </button>
  );
}
