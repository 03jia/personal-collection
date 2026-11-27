"use client";

import {
  ArrowUpRightIcon,
  CopyIcon,
  RefreshIcon,
  SparklesIcon,
  TrashIcon,
} from "@/components/icons";
import { formatCount, formatRelativeTime } from "@/lib/format";
import { isSafeGithubRepository } from "@/lib/skill-url";
import { CollectionLoadError, EmptyState } from "@/features/collection/components/collection-parts";
import type { Bookmark } from "@/server/db/bookmarks";
import type { SkillDetailData } from "./skill-drawer";

type Props = {
  items: Bookmark[];
  total: number;
  loading: boolean;
  loadingMore: boolean;
  loadMoreError: boolean;
  error: string | null;
  errorCode: string | null;
  retry: () => Promise<void>;
  hasMore: boolean;
  loadMore: () => Promise<void>;
  selecting: boolean;
  selected: Set<string>;
  toggleSelect: (id: string) => void;
  refreshingId: string | null;
  showFolders: boolean;
  folderNameOf: (item: Bookmark) => string;
  detailFromItem: (item: Bookmark) => SkillDetailData | null;
  handleOpenItem: (item: Bookmark) => void;
  handleCopy: (item: Bookmark) => void;
  handleRefresh: (item: Bookmark) => void;
  openDiscover: () => void;
  resetFilters: () => void;
  onDelete: (item: Bookmark) => void;
};

export function SkillsLibraryList({
  items,
  total,
  loading,
  loadingMore,
  loadMoreError,
  error,
  errorCode,
  retry,
  hasMore,
  loadMore,
  selecting,
  selected,
  toggleSelect,
  refreshingId,
  showFolders,
  folderNameOf,
  detailFromItem,
  handleOpenItem,
  handleCopy,
  handleRefresh,
  openDiscover,
  resetFilters,
  onDelete,
}: Props) {
  return (
    <>
      {loading ? (
        <div className="mt-8 flex items-center justify-center py-16 text-[13px] text-muted">
          加载中…
        </div>
      ) : error ? (
        <CollectionLoadError
          className="mt-8"
          message={error}
          code={errorCode}
          onRetry={() => void retry()}
        />
      ) : items.length === 0 && !showFolders ? (
        <EmptyState
          className="mt-8"
          icon={<SparklesIcon size={22} />}
          title={total === 0 ? "我的 Skills 还是空的" : "没有匹配的 Skills"}
          description={
            total === 0
              ? "切换到「搜索 Skills」，找到技能后打开详情保存，就能在这里按文件夹和标签管理。"
              : "换个关键词，或清除文件夹、标签与信息完整性筛选。"
          }
          actions={
            total === 0
              ? (
                  <button
                    type="button"
                    onClick={openDiscover}
                    className="btn btn-primary w-full sm:w-auto"
                  >
                    <SparklesIcon size={14} />
                    去搜索 Skills
                  </button>
                )
              : (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="text-[12.5px] text-muted underline decoration-border underline-offset-4 hover:text-ink"
                  >
                    清除筛选
                  </button>
                )
          }
        />
      ) : items.length > 0 ? (
        <div className="skill-table enter enter-2 mt-7">
          <div className="skill-head">
            <span>Skill</span>
            <span>Installs</span>
            <span className="skill-col-folder">文件夹</span>
            <span>更新</span>
            <span className="text-right">操作</span>
          </div>

          {items.map((item) => {
            const detail = detailFromItem(item);
            return (
              <div key={item.id} className="skill-row group">
                <div className="flex min-w-0 items-center gap-3">
                  {selecting && (
                    <input
                      type="checkbox"
                      checked={selected.has(item.id)}
                      onChange={() => toggleSelect(item.id)}
                      aria-label={`选择 ${item.title}`}
                      className="size-4 shrink-0 accent-[var(--ink)]"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => handleOpenItem(item)}
                    className="min-w-0 text-left"
                  >
                    <span className="flex items-center gap-2">
                      <span className="truncate text-[15px] font-medium tracking-[-0.01em]">
                        {item.title}
                      </span>
                      {detail?.partial && (
                        <span className="shrink-0 rounded-full border border-accent/30 bg-accent/10 px-2 py-0.5 text-[10px] text-accent">
                          信息不完整
                        </span>
                      )}
                    </span>
                    <span className="mt-1 block truncate font-mono text-[11px] text-muted">
                      {detail?.source ?? "—"}
                      {item.tags.length > 0 ? ` · ${item.tags.join(" / ")}` : ""}
                    </span>
                  </button>
                </div>

                <span className="hidden font-mono text-[11.5px] tabular-nums text-muted md:block">
                  {detail?.installs != null ? formatCount(detail.installs) : "—"}
                  {detail?.stars ? ` · ${detail.stars}` : ""}
                </span>

                <span className="skill-col-folder truncate text-[12.5px] text-muted">
                  {folderNameOf(item)}
                </span>

                <span className="hidden text-[12px] text-muted/80 md:block">
                  {formatRelativeTime(item.updatedAt)}
                </span>

                <div className="flex items-center justify-end gap-0.5">
                  <button
                    type="button"
                    aria-label="复制安装命令"
                    data-tip="复制安装命令"
                    onClick={() => void handleCopy(item)}
                    className="tip-hint tip-top icon-button icon-button-sm"
                  >
                    <CopyIcon size={14} />
                  </button>
                  {detail?.repository && isSafeGithubRepository(detail.repository) && (
                    <a
                      href={detail.repository}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="打开仓库"
                      data-tip="打开仓库"
                      className="tip-hint tip-top icon-button icon-button-sm"
                    >
                      <ArrowUpRightIcon size={14} />
                    </a>
                  )}
                  <button
                    type="button"
                    aria-label="刷新元数据"
                    data-tip="刷新元数据"
                    disabled={refreshingId === item.id}
                    onClick={() => void handleRefresh(item)}
                    className="tip-hint tip-top icon-button icon-button-sm disabled:opacity-50"
                  >
                    <RefreshIcon size={14} />
                  </button>
                  <button
                    type="button"
                    aria-label="查看详情"
                    data-tip="查看详情"
                    onClick={() => handleOpenItem(item)}
                    className="tip-hint tip-top btn btn-ghost btn-sm ml-1"
                  >
                    详情
                  </button>
                  <button
                    type="button"
                    aria-label="删除"
                    data-tip="删除"
                    onClick={() => onDelete(item)}
                    className="tip-hint tip-top icon-button icon-button-sm hover:text-accent"
                  >
                    <TrashIcon size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {loading || items.length === 0 ? null : (
        <div className="mt-6 flex items-center justify-between gap-3">
          <span className="font-mono text-[11.5px] tabular-nums text-muted">
            已显示 {items.length} / {total} 条
          </span>
          {hasMore && (
            <button
              type="button"
              onClick={() => void loadMore()}
              disabled={loadingMore}
              className="btn btn-secondary btn-sm"
            >
              {loadMoreError ? "加载失败，点击重试" : loadingMore ? "加载中…" : "加载更多"}
            </button>
          )}
        </div>
      )}
    </>
  );
}
