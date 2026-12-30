"use client";

import { useMemo } from "react";
import * as m from "motion/react-m";
import {
  ArrowUpRightIcon,
  CopyIcon,
  RefreshIcon,
  ToolCaseIcon,
  TrashIcon,
} from "@/components/icons";
import { TagPill } from "@/components/tag-pill";
import { RelativeTime } from "@/components/relative-time";
import { formatCount } from "@/lib/format";
import { spring } from "@/lib/motion";
import { isSafeGithubRepository } from "@/lib/skill-url";
import { cn } from "@/lib/utils";
import { CollectionLoadError, EmptyState } from "@/features/collection/components/collection-parts";
import type { Bookmark, Folder } from "@/server/db/bookmarks";
import type { SkillDetailData } from "./skill-drawer";

const FOLDER_COLORS = 6;
const CARD_HOVER = { y: -3 };

/** 与网站文件夹墙一致：按一级文件夹顺序循环 6 色；子文件夹取其一级祖先的颜色，未分类为 muted。 */
export function folderColorResolver(folders: Folder[]) {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const roots = folders.filter((folder) => !folder.parentId || !byId.has(folder.parentId));
  const index = new Map(roots.map((folder, i) => [folder.id, i]));
  return (folderId: string | null): string => {
    let current = folderId ? byId.get(folderId) : undefined;
    const seen = new Set<string>();
    while (current?.parentId && byId.has(current.parentId) && !seen.has(current.id)) {
      seen.add(current.id);
      current = byId.get(current.parentId);
    }
    const i = current ? index.get(current.id) : undefined;
    return i === undefined ? "var(--muted)" : `var(--folder-${(i % FOLDER_COLORS) + 1})`;
  };
}

type Props = {
  items: Bookmark[];
  filtered?: boolean;
  total: number;
  folders: Folder[];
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
  batchRefreshing?: boolean;
  folderNameOf: (item: Bookmark) => string;
  detailFromItem: (item: Bookmark) => SkillDetailData | null;
  handleOpenItem: (item: Bookmark) => void;
  handleCopy: (item: Bookmark) => void;
  handleRefresh: (item: Bookmark) => void;
  openDiscover: () => void;
  resetFilters: () => void;
  onDelete: (item: Bookmark) => void;
};

/** 「我的 Skills」实体工具模组卡网格（design.md §5.6）。 */
export function SkillsLibraryList(props: Props) {
  const { items, total, loading, error, errorCode, retry, openDiscover, resetFilters } = props;
  const emptyLibrary = !props.filtered && total === 0;
  const colorOf = useMemo(() => folderColorResolver(props.folders), [props.folders]);

  return (
    <>
      {loading ? (
        <div className="mt-8 flex items-center justify-center py-16 text-[13px] text-muted">加载中…</div>
      ) : error ? (
        <CollectionLoadError className="mt-8" message={error} code={errorCode} onRetry={() => void retry()} />
      ) : items.length === 0 ? (
        <EmptyState
          className="mt-8"
          icon={<ToolCaseIcon size={22} />}
          title={emptyLibrary ? "我的 Skills 还是空的" : "没有匹配的 Skills"}
          description={
            emptyLibrary
              ? "打开「发现 Skills」，找到技能后打开详情保存，就能在这里按文件夹和标签管理。"
              : "换个关键词，或清除文件夹、标签与信息完整性筛选。"
          }
          actions={
            emptyLibrary ? (
              <button type="button" onClick={openDiscover} className="btn btn-primary w-full sm:w-auto">
                <ToolCaseIcon size={14} />
                去发现 Skills
              </button>
            ) : (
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
      ) : (
        <div className="skill-grid">
          {items.map((item) => (
            <SkillCard key={item.id} item={item} color={colorOf(item.folderId)} {...props} />
          ))}
        </div>
      )}

      {loading || items.length === 0 ? null : (
        <div className="mt-6 flex items-center justify-between gap-3">
          <span className="font-mono text-[11.5px] tabular-nums text-muted">
            已显示 {items.length} / {total} 条
          </span>
          {props.hasMore && (
            <button
              type="button"
              onClick={() => void props.loadMore()}
              disabled={props.loadingMore}
              className="btn btn-secondary btn-sm"
            >
              {props.loadMoreError ? "加载失败，点击重试" : props.loadingMore ? "加载中…" : "加载更多"}
            </button>
          )}
        </div>
      )}
    </>
  );
}

function SkillCard({ item, color, ...props }: Props & { item: Bookmark; color: string }) {
  const detail = props.detailFromItem(item);
  const selected = props.selected.has(item.id);
  const summary = detail?.summary || item.summary;
  const repository = detail?.repository && isSafeGithubRepository(detail.repository) ? detail.repository : null;

  return (
    <m.article
      className={cn("skill-card group", selected && "is-selected")}
      style={{ "--skill-color": color } as React.CSSProperties}
      data-skill-card
      whileHover={CARD_HOVER}
      transition={spring}
      onClick={(event) => {
        // 卡片空白处打开详情（选择模式下切换选中）；按钮、链接与输入框各自处理。
        if ((event.target as HTMLElement).closest("a, button, input")) return;
        if (props.selecting) props.toggleSelect(item.id);
        else props.handleOpenItem(item);
      }}
    >
      <header className="skill-card-head">
        {props.selecting && (
          <input
            type="checkbox"
            checked={selected}
            onChange={() => props.toggleSelect(item.id)}
            aria-label={`选择 ${item.title}`}
            className="mt-1 size-4 shrink-0 accent-[var(--ink)]"
          />
        )}
        <div className="min-w-0 flex-1">
          <h2 className="skill-card-title">
            <button type="button" onClick={() => props.handleOpenItem(item)} title={item.title}>
              {item.title}
            </button>
          </h2>
          <p className="skill-card-source">{detail?.source ?? "—"}</p>
        </div>
      </header>

      <div className="skill-card-badges">
        <span className="skill-badge is-folder" title={props.folderNameOf(item)}>
          <span className="truncate">{props.folderNameOf(item)}</span>
        </span>
        {detail?.partial && <span className="skill-badge is-partial">信息不完整</span>}
        {item.tags.slice(0, 2).map((tag) => (
          <TagPill key={tag} variant="meta" label={tag} />
        ))}
        {item.tags.length > 2 && (
          <span className="pc-tag-overflow">+{item.tags.length - 2}</span>
        )}
      </div>

      <p className={cn("skill-card-summary line-clamp-2", !summary && "is-empty")}>
        {summary || "暂无简介，可在详情里刷新元数据。"}
      </p>

      <footer className="skill-card-foot">
        <span className="skill-card-meta">
          {detail?.installs != null && `${formatCount(detail.installs)} 安装 · `}
          <RelativeTime value={item.updatedAt} />
        </span>
        <span className="skill-card-actions">
          <span className="skill-card-more">
            <button
              type="button"
              aria-label="刷新元数据"
              data-tip="刷新元数据"
              disabled={props.batchRefreshing || Boolean(props.refreshingId)}
              onClick={() => void props.handleRefresh(item)}
              className="tip-hint tip-top icon-button icon-button-sm disabled:opacity-50"
            >
              <RefreshIcon size={13} className={props.refreshingId === item.id ? "animate-spin" : undefined} />
            </button>
            {repository && (
              <a
                href={repository}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="打开仓库"
                data-tip="打开仓库"
                className="tip-hint tip-top icon-button icon-button-sm"
              >
                <ArrowUpRightIcon size={13} />
              </a>
            )}
            <button
              type="button"
              aria-label="删除"
              data-tip="删除"
              onClick={() => props.onDelete(item)}
              className="tip-hint tip-top icon-button icon-button-sm hover:text-accent"
            >
              <TrashIcon size={13} />
            </button>
          </span>
          <span className="skill-pill">
            <button type="button" aria-label="查看详情" onClick={() => props.handleOpenItem(item)}>
              详情
            </button>
            <button type="button" aria-label="复制安装命令" title="复制安装命令" onClick={() => void props.handleCopy(item)}>
              <CopyIcon size={12} />
            </button>
          </span>
        </span>
      </footer>
    </m.article>
  );
}
