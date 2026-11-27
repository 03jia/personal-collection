"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ArrowUpRightIcon,
  CopyIcon,
  InboxIcon,
  RefreshIcon,
  SparklesIcon,
  TrashIcon,
} from "@/components/icons";
import { copyText } from "@/lib/clipboard";
import { cn } from "@/lib/utils";
import { formatCount, formatRelativeTime } from "@/lib/format";
import { parseSkillMeta } from "@/lib/kinds";
import { notifyFailure } from "@/lib/action-feedback";
import { isSafeGithubRepository } from "@/lib/skill-url";
import type { PublicSettings } from "@/features/settings/types";
import type { Bookmark, Folder, SortKey } from "@/server/db/bookmarks";
import { Confirm } from "@/components/confirm";
import { useHotkey } from "@/components/use-hotkey";
import { UNFILED } from "@/features/collection/folders";
import {
  toCollectionQuery,
  type CollectionUrlState,
} from "@/features/collection/url-state";
import { useCollectionUrlState } from "@/features/collection/use-url-state";
import {
  CollectionMasthead,
  CollectionLoadError,
  EmptyState,
  FolderBand,
  SelectionBar,
} from "@/features/collection/components/collection-parts";
import { CollectionShell } from "@/features/collection/components/collection-shell";
import { CommandSearch } from "@/features/collection/components/command-search";
import { TagManagerDialog } from "@/features/collection/components/tag-manager-dialog";
import {
  useBookmarkSelection,
  useFolderNavigation,
} from "@/features/collection/components/use-collection";
import { usePagedBookmarks } from "@/features/collection/components/use-paged-bookmarks";
import {
  getSkillSaveStateAction,
  loadSkillDetailAction,
  refreshSkillAction,
  refreshSkillsAction,
} from "../actions";
import type { SkillSearchResult } from "../skills";
import { SkillDiscovery } from "./skill-discovery";
import { SkillDrawer, type SkillDetailData } from "./skill-drawer";

type Props = {
  email: string;
  settings: PublicSettings;
  initialItems: Bookmark[];
  initialTotal: number;
  initialKey: string;
  initialUrlState: CollectionUrlState;
  folders: Folder[];
  tags: { name: string; count: number }[];
  unfiledCount: number;
  stats: { total: number; thisWeek: number };
  savedExternalIds: string[];
  partialCount: number;
};

type TabKey = "discover" | "library";

type DrawerState = {
  detail: SkillDetailData;
  existing: { id: string; folderId: string | null; tags: string[]; note: string | null } | null;
};

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "updated", label: "最近更新" },
  { value: "recent", label: "最近添加" },
  { value: "installs", label: "安装量" },
  { value: "title", label: "名称" },
];

function detailFromItem(item: Bookmark): SkillDetailData | null {
  const meta = parseSkillMeta(item.meta);
  if (!meta) return null;
  return {
    source: meta.source,
    skillId: meta.skillId,
    name: item.title,
    summary: meta.summary ?? item.summary,
    installCommand: meta.installCommand ?? null,
    installs: meta.installs ?? null,
    stars: meta.stars ?? null,
    firstSeen: meta.firstSeen ?? null,
    repository: meta.repository ?? null,
    skillMd: meta.skillMd ?? null,
    detailUrl: meta.detailUrl,
    partial: meta.partial ?? false,
  };
}

export function SkillsView(props: Props) {
  const {
    email,
    settings,
    initialItems,
    initialTotal,
    initialKey,
    initialUrlState,
    folders,
    tags,
    unfiledCount,
    stats,
    savedExternalIds,
    partialCount,
  } = props;

  const fallback = useMemo<CollectionUrlState>(
    () => ({
      folder: null,
      tag: null,
      q: "",
      sort: "updated",
      tab: stats.total > 0 ? "library" : "discover",
    }),
    [stats.total],
  );
  const { state, update } = useCollectionUrlState("skill", fallback, initialUrlState);

  const [query, setQuery] = useState(state.q);
  const searchRef = useRef<HTMLInputElement>(null);
  const [drawer, setDrawer] = useState<DrawerState | null>(null);
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  const [batchRefreshing, setBatchRefreshing] = useState(false);
  const [tagManagerOpen, setTagManagerOpen] = useState(false);

  useHotkey("/", () => {
    const input = searchRef.current;
    if (!input) return;
    input.focus();
    input.select();
  });

  const tab: TabKey = state.tab ?? "library";
  const appliedQuery = state.q;
  const tag = state.tag;
  const sort = state.sort;
  const onlyPartial = state.partialOnly ?? false;
  const rawFolder = state.folder;
  const folder =
    rawFolder && rawFolder !== UNFILED && !folders.some((item) => item.id === rawFolder)
      ? null
      : rawFolder;

  const { path, childFolders } = useFolderNavigation(folders, folder);

  useEffect(() => {
    setQuery(state.q);
  }, [state.q]);

  useEffect(() => {
    if (rawFolder && rawFolder !== UNFILED && folder === null) {
      update({ folder: null }, "replace");
    }
  }, [rawFolder, folder, update]);

  const pageState = useMemo(
    () => (folder === state.folder ? state : { ...state, folder }),
    [state, folder],
  );
  const pagedQuery = useMemo(
    () => toCollectionQuery(pageState, folders, "skill"),
    [pageState, folders],
  );

  const {
    items,
    total,
    loading,
    loadingMore,
    loadMoreError,
    selectingAll,
    error,
    errorCode,
    retry,
    hasMore,
    loadMore,
    loadAllIds,
    reload,
  } = usePagedBookmarks({
    initialItems,
    initialTotal,
    initialKey,
    query: pagedQuery,
  });

  const {
    selecting,
    setSelecting,
    selected,
    setSelected,
    confirmDelete,
    setConfirmDelete,
    moving,
    toggleSelect,
    toggleAll,
    toggleSelecting,
    handleDelete,
    handleMove,
  } = useBookmarkSelection({
    kind: "skill",
    folders,
    clearSelectingOnDelete: true,
    onChanged: reload,
  });

  const savedIds = useMemo(
    () => new Set(savedExternalIds),
    [savedExternalIds],
  );

  useEffect(() => {
    setSelected(new Set());
    setSelecting(false);
  }, [folder, appliedQuery, tag, tab, setSelected, setSelecting]);

  // 只要库里还有 Skill 就保留这个入口，条数为 0 时也能看出当前没有信息不完整的条目
  const showPartialFilter = stats.total > 0;
  const showFolders = !appliedQuery.trim() && !tag && childFolders.length > 0;
  const allSelected = items.length > 0 && items.every((item) => selected.has(item.id));
  const heading = folder === UNFILED
    ? "未分类"
    : folder
      ? (path[path.length - 1]?.name ?? "Skills")
      : "全部 Skills";

  function resetFilters() {
    update({ folder: null, tag: null, q: "", partialOnly: false }, "push");
    setQuery("");
  }

  function goToRoot() {
    update({ tab: "library", folder: null, tag: null, q: "", partialOnly: false }, "push");
    setQuery("");
    setSelected(new Set());
    setSelecting(false);
  }

  function folderNameOf(item: Bookmark): string {
    return folders.find((entry) => entry.id === item.folderId)?.name ?? "未分类";
  }

  async function handleOpenSearch(result: SkillSearchResult) {
    const key = `${result.source}/${result.skillId}`;
    setLoadingKey(key);
    const [response, state] = await Promise.all([
      loadSkillDetailAction(result.source, result.skillId),
      getSkillSaveStateAction(result.source, result.skillId),
    ]);
    setLoadingKey(null);
    const existing = state.ok ? state.existing : null;

    if (!response.ok) {
      notifyFailure(response);
      if (response.code === "UNAUTHENTICATED") return;
      setDrawer({
        detail: {
          source: result.source,
          skillId: result.skillId,
          name: result.name,
          summary: null,
          installCommand: null,
          installs: result.installs,
          stars: null,
          firstSeen: null,
          repository: null,
          skillMd: null,
          detailUrl: `https://www.skills.sh/${key}`,
          partial: true,
        },
        existing,
      });
      return;
    }

    setDrawer({ detail: response.detail, existing });
  }

  function handleOpenItem(item: Bookmark) {
    const detail = detailFromItem(item);
    if (!detail) {
      toast.error("该条目缺少技能信息，请刷新元数据");
      return;
    }
    setDrawer({
      detail,
      existing: { id: item.id, folderId: item.folderId, tags: item.tags, note: item.note },
    });
  }

  async function handleCopy(item: Bookmark) {
    const command = detailFromItem(item)?.installCommand;
    if (!command) {
      toast.error("没有可复制的安装命令");
      return;
    }
    const copied = await copyText(command);
    if (copied) toast.success("安装命令已复制");
    else toast.error("复制失败，请打开详情手动选择命令");
  }

  async function handleRefresh(item: Bookmark) {
    setRefreshingId(item.id);
    const result = await refreshSkillAction(item.id);
    setRefreshingId(null);
    if (!result.ok) {
      notifyFailure(result);
      return;
    }
    toast.success("元数据已刷新");
    void reload();
  }

  async function handleRefreshAll() {
    if (batchRefreshing) return;
    const all = await loadAllIds();
    if (!all) return;
    const ids = all.ids.slice(0, 200);
    if (ids.length === 0) return;

    setBatchRefreshing(true);
    const result = await refreshSkillsAction(ids);
    setBatchRefreshing(false);
    if (!result.ok) {
      notifyFailure(result);
      return;
    }
    if (result.updated === 0) {
      toast.error(`刷新失败，${result.failed} 个条目未更新`);
      return;
    }
    toast.success(
      result.failed > 0
        ? `已刷新 ${result.updated} 个，${result.failed} 个失败`
        : all.truncated || all.ids.length > 200
          ? `已刷新前 ${ids.length} 个 Skills`
          : `已刷新 ${result.updated} 个 Skills`,
    );
    void reload();
  }

  async function selectAllResults() {
    const result = await loadAllIds();
    if (!result) return;
    setSelected(new Set(result.ids));
    if (result.truncated) toast.warning("结果超过 5000 条，已选择前 5000 条");
  }

  function openDiscover() {
    update({ tab: "discover" }, "push");
  }

  function renderPager() {
    if (loading || items.length === 0) return null;
    return (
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
    );
  }

  return (
    <CollectionShell
      sidebar={{
        kind: "skill",
        email,
        settings,
        folders,
        tags,
        folder,
        tag,
        stats,
        unfiledCount,
        actionLabel: "搜索 Skills",
        onManageTags: () => setTagManagerOpen(true),
        onCreate: openDiscover,
        onFolder: (id) => update({ folder: id, tab: "library" }, "push"),
        onTag: (name) => update({ tag: name }, "push"),
      }}
      path={path}
      onRoot={goToRoot}
      onPathFolder={(id) => update({ folder: id }, "push")}
      actions={
        <button
          type="button"
          onClick={openDiscover}
          className="btn btn-primary btn-sm sm:h-10 sm:px-4 sm:text-[13.5px]"
        >
          <SparklesIcon size={14} />
          搜索 Skills
        </button>
      }
      overlay={
        <>
          {drawer && (
            <SkillDrawer
              detail={drawer.detail}
              folders={folders}
              suggestions={tags.map((item) => item.name)}
              existing={drawer.existing}
              onClose={() => setDrawer(null)}
              onSaved={() => void reload()}
            />
          )}

          {tagManagerOpen && (
            <TagManagerDialog
              kind="skill"
              tags={tags}
              onClose={() => setTagManagerOpen(false)}
              onChanged={() => {
                update({ tag: null }, "replace");
                void reload();
              }}
            />
          )}

          {confirmDelete && (
            <Confirm
              title="删除 Skills"
              message={`「${confirmDelete.title}」将从收藏中永久删除，无法恢复。`}
              onCancel={() => setConfirmDelete(null)}
              onConfirm={() => handleDelete(confirmDelete.ids)}
            />
          )}
        </>
      }
    >
      <CollectionMasthead
        label={tab === "discover" ? "Discover" : "Skills"}
        title={tab === "discover" ? "发现 Skills" : heading}
        description={
          tab === "discover"
            ? "搜索 skills.sh，把安装命令、仓库和 SKILL.md 快照收进自己的库。"
            : "按文件夹、标签和更新时间整理你的技能库。"
        }
        count={tab === "discover" ? "100" : total}
        unit={tab === "discover" ? "条上限" : "条"}
        note={
          tab === "library" && stats.thisWeek > 0 ? `本周 +${stats.thisWeek}` : null
        }
      />

      <div className="skill-switcher">
        <div role="tablist" aria-label="Skills 视图" className="skill-tabs">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "discover"}
            onClick={openDiscover}
            data-active={tab === "discover"}
            className="skill-tab"
          >
            <SparklesIcon size={14} />
            搜索 Skills
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "library"}
            onClick={() => update({ tab: "library" }, "push")}
            data-active={tab === "library"}
            className="skill-tab"
          >
            <InboxIcon size={14} />
            我的 Skills
            <span className="skill-tab-count">{stats.total}</span>
          </button>
        </div>
        <p className="skill-switcher-meta">
          {tab === "discover" ? "skills.sh" : `${folders.length} folders`}
        </p>
      </div>

      {tab === "discover" ? (
        <SkillDiscovery savedIds={savedIds} loadingKey={loadingKey} onOpen={handleOpenSearch} />
      ) : (
        <>
          <div className="command-deck">
            <CommandSearch
              ref={searchRef}
              value={query}
              appliedValue={appliedQuery}
              total={total}
              onChange={setQuery}
              onSearch={() => {
                const next = query.trim();
                update({ q: next }, "replace");
                setQuery(next);
              }}
              placeholder="搜索名称、来源、标签或备注"
              ariaLabel="搜索我的 Skills"
            />

            <div className="command-tools">
              <select
                value={sort}
                onChange={(event) =>
                  update({ sort: event.target.value as SortKey }, "replace")
                }
                aria-label="排序方式"
                className="select"
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => void handleRefreshAll()}
                disabled={batchRefreshing || total === 0}
                className="btn btn-secondary btn-sm"
              >
                <RefreshIcon size={13} />
                {batchRefreshing ? "刷新中…" : "刷新全部"}
              </button>

              {(query || folder || tag || onlyPartial) && (
                <button type="button" onClick={resetFilters} className="btn btn-ghost btn-sm">
                  清除筛选
                </button>
              )}

              {total > 0 && (
                <button
                  type="button"
                  onClick={toggleSelecting}
                  className={cn(
                    "btn btn-sm command-spacer",
                    selecting ? "btn-primary" : "btn-secondary",
                  )}
                >
                  {selecting ? "取消选择" : "选择"}
                </button>
              )}
            </div>
          </div>

          {(tags.length > 0 || showPartialFilter) && (
            <div className="enter enter-2 mt-4 flex flex-wrap items-center gap-2">
              {/* 信息完整性是状态筛选，不是分类，排在最前并用虚线边框区分于标签 */}
              {showPartialFilter && (
                <button
                  type="button"
                  aria-pressed={onlyPartial}
                  onClick={() => update({ partialOnly: !onlyPartial }, "replace")}
                  className={cn(
                    "chip border-dashed",
                    onlyPartial ? "border-accent bg-accent/10 text-accent" : "text-muted",
                  )}
                >
                  只看信息不完整
                  <span className="font-mono text-[10px] tabular-nums opacity-70">
                    {partialCount}
                  </span>
                </button>
              )}
              {tags.map((item) => (
                <button
                  key={item.name}
                  type="button"
                  onClick={() => update({ tag: tag === item.name ? null : item.name }, "push")}
                  className={cn("chip", tag === item.name && "chip-active")}
                >
                  #{item.name}
                  <span className="font-mono text-[10px] tabular-nums opacity-55">
                    {item.count}
                  </span>
                </button>
              ))}
            </div>
          )}

          {selecting && (
            <SelectionBar
              selected={selected}
              allSelected={allSelected}
              onToggleAll={() => toggleAll(items)}
              folders={folders}
              moving={moving}
              onMove={(id) => void handleMove(id)}
              onDelete={() =>
                setConfirmDelete({
                  ids: [...selected],
                  title: `${selected.size} 个 Skills`,
                })
              }
              selectAllLabel="全选本页"
              total={total}
              selectingAll={selectingAll}
              onSelectAllResults={() => void selectAllResults()}
            />
          )}

          {!appliedQuery.trim() && !tag && childFolders.length > 0 && (
            <FolderBand
              title="子文件夹"
              folders={childFolders}
              onSelect={(id) => update({ folder: id }, "push")}
            />
          )}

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
                        onClick={() => setConfirmDelete({ ids: [item.id], title: item.title })}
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

          {renderPager()}
        </>
      )}
    </CollectionShell>
  );
}
