"use client";

import { useState } from "react";
import {
  BookmarkIcon,
  CalendarIcon,
  CircleCheckBigIcon,
  FolderIcon,
  InboxIcon,
  ListIcon,
  ListTodoIcon,
  NotebookPenIcon,
  UploadIcon,
} from "@/components/icons";
import { UNFILED } from "@/features/collection/folders";
import { MemoSidebarTags } from "@/features/memos/components/memo-sidebar-tags";
import { cn } from "@/lib/utils";
import type { SidebarConfig } from "./collection-sidebar";
import { FolderRail } from "./folder-rail";
import { SidebarTagsDialog } from "./sidebar-tags-dialog";

export function CollectionDirectory({
  config,
  collapsed = false,
  onNavigate,
  mobile = false,
}: {
  config: SidebarConfig;
  collapsed?: boolean;
  onNavigate?: () => void;
  mobile?: boolean;
}) {
  const props = { ...config, onNavigate };
  const { tags, tag } = config;
  const [tagsOpen, setTagsOpen] = useState(false);

  function selectFolder(id: string | null) {
    if (props.kind !== "memos") props.onFolder(id);
    onNavigate?.();
  }

  return (
    <>
      <div
        className={cn(
          "scroll-area flex min-h-0 flex-1 flex-col overflow-y-auto",
          !mobile && "mt-3 border-t border-border pt-2",
        )}
      >
        {mobile && (props.onImport || props.onBookmarklet) && (
          <div className="mb-3 grid grid-cols-2 gap-2 border-b border-border pb-3 md:hidden">
            {props.onImport && (
              <button
                type="button"
                className="side-action-secondary"
                onClick={() => {
                  props.onImport?.();
                  onNavigate?.();
                }}
              >
                <UploadIcon size={16} />导入书签
              </button>
            )}
            {props.onBookmarklet && (
              <button
                type="button"
                className="side-action-secondary"
                onClick={() => {
                  props.onBookmarklet?.();
                  onNavigate?.();
                }}
              >
                <BookmarkIcon size={16} />一键保存
              </button>
            )}
          </div>
        )}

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
                      <ListTodoIcon size={16} />待办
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
              <MemoSidebarTags
                tags={props.memoTags}
                view={props.memoView}
                tag={tag ?? undefined}
                tagType={props.memoTagType}
                onSelect={props.onMemoTag}
                onManage={props.onManageMemoTags}
                onNavigate={props.onNavigate}
              />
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
              <nav aria-label="收藏目录" className="space-y-1">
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
                <div className={mobile ? "shrink-0" : "min-h-0 flex-1"}>
                  <FolderRail
                    kind={props.kind}
                    folders={props.folders}
                    selected={props.folder}
                    onFolderCreated={props.onFolderCreated}
                    onFolderDeleted={props.onFolderDeleted}
                    onSelect={selectFolder}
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
                <div
                  className={
                    mobile
                      ? "mobile-directory-tags"
                      : "flex max-h-[3.9rem] flex-wrap gap-1.5 overflow-hidden px-1"
                  }
                >
                  {(mobile ? tags : tags.slice(0, 10)).map((item) => (
                    <button
                      key={item.name}
                      type="button"
                      onClick={() => {
                        props.onTag(tag === item.name ? null : item.name);
                        props.onNavigate?.();
                      }}
                      aria-pressed={tag === item.name}
                      title={item.name}
                      className={cn(
                        mobile
                          ? "nav-row"
                          : "chip h-7 max-w-[calc(50%-0.375rem)] gap-1.5 px-2.5 text-[12px]",
                        tag === item.name && (mobile ? "is-active" : "chip-active"),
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
                {!mobile && tags.length > 0 && (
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
    </>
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
      className={cn("nav-row", collapsed && "is-compact", active && "is-active")}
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
