"use client";

import type { RefObject } from "react";
import { toast } from "sonner";
import { RefreshIcon } from "@/components/icons";
import { copyText } from "@/lib/clipboard";
import { notifyFailure } from "@/lib/action-feedback";
import { parseSkillMeta } from "@/lib/kinds";
import { cn } from "@/lib/utils";
import type { Bookmark, Folder, SortKey } from "@/server/db/bookmarks";
import type { CollectionUrlState } from "@/features/collection/url-state";
import { CommandSearch } from "@/features/collection/components/command-search";
import { SelectionBar } from "@/features/collection/components/collection-parts";
import { CollectionFolderTree } from "@/features/collection/components/collection-folder-tree";
import { clearCollectionCache } from "@/features/collection/components/collection-cache";
import { useHotkey } from "@/components/use-hotkey";
import { refreshSkillAction, refreshSkillsAction } from "../actions";
import type { SkillDetailData, SkillDrawerState } from "./skill-drawer";
import { SkillsLibraryList } from "./skills-library-list";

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

type Props = {
  query: string;
  setQuery: (value: string) => void;
  searchRef: RefObject<HTMLInputElement | null>;
  appliedQuery: string;
  folder: string | null;
  tag: string | null;
  sort: SortKey;
  onlyPartial: boolean;
  folders: Folder[];
  childFolders: Folder[];
  tags: { name: string; count: number }[];
  stats: { total: number; thisWeek: number };
  partialCount: number;
  items: Bookmark[];
  total: number;
  loading: boolean;
  loadingMore: boolean;
  loadMoreError: boolean;
  selectingAll: boolean;
  error: string | null;
  errorCode: string | null;
  retry: () => Promise<void>;
  hasMore: boolean;
  loadMore: () => Promise<void>;
  loadAllIds: () => Promise<{ ids: string[]; truncated: boolean } | null>;
  reload: () => Promise<void>;
  selecting: boolean;
  selected: Set<string>;
  moving: boolean;
  toggleSelect: (id: string) => void;
  toggleAll: (visible: Bookmark[]) => void;
  toggleSelecting: () => void;
  setSelected: (selected: Set<string>) => void;
  setConfirmDelete: (target: { ids: string[]; title: string } | null) => void;
  handleMove: (folderId: string | null) => Promise<void>;
  refreshingId: string | null;
  setRefreshingId: (id: string | null) => void;
  batchRefreshing: boolean;
  setBatchRefreshing: (value: boolean) => void;
  update: (patch: Partial<CollectionUrlState>, mode: "push" | "replace") => void;
  openDiscover: () => void;
  onOpenDetail: (drawer: SkillDrawerState) => void;
};

export function SkillsLibraryTab({
  query,
  setQuery,
  searchRef,
  appliedQuery,
  folder,
  tag,
  sort,
  onlyPartial,
  folders,
  childFolders,
  tags,
  stats,
  partialCount,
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
  selecting,
  selected,
  moving,
  toggleSelect,
  toggleAll,
  toggleSelecting,
  setSelected,
  setConfirmDelete,
  handleMove,
  refreshingId,
  setRefreshingId,
  batchRefreshing,
  setBatchRefreshing,
  update,
  openDiscover,
  onOpenDetail,
}: Props) {
  useHotkey("/", () => {
    const input = searchRef.current;
    if (!input) return;
    input.focus();
    input.select();
  });

  // 只要库里还有 Skill 就保留这个入口，条数为 0 时也能看出当前没有信息不完整的条目
  const showPartialFilter = stats.total > 0;
  const showFolders = !appliedQuery.trim() && !tag && childFolders.length > 0;
  const rootFolders = folders.filter((item) => item.parentId === null);
  const showRootTree =
    folder === null && !appliedQuery.trim() && !tag && rootFolders.length > 0;
  const allSelected = items.length > 0 && items.every((item) => selected.has(item.id));

  function resetFilters() {
    update({ folder: null, tag: null, q: "", partialOnly: false }, "push");
    setQuery("");
  }

  function folderNameOf(item: Bookmark): string {
    return folders.find((entry) => entry.id === item.folderId)?.name ?? "未分类";
  }

  function handleOpenItem(item: Bookmark) {
    const detail = detailFromItem(item);
    if (!detail) {
      toast.error("该条目缺少技能信息，请刷新元数据");
      return;
    }
    onOpenDetail({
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
    clearCollectionCache();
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
    clearCollectionCache();
    void reload();
  }

  async function selectAllResults() {
    const result = await loadAllIds();
    if (!result) return;
    setSelected(new Set(result.ids));
    if (result.truncated) toast.warning("结果超过 5000 条，已选择前 5000 条");
  }

  return (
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

      {showRootTree && (
        <div className="list-panel enter enter-2 mt-7">
          <CollectionFolderTree
            kind="skill"
            folders={folders}
            parentId={null}
            state={{ folder, tag, q: appliedQuery, sort, partialOnly: onlyPartial }}
            onOpen={(id) => update({ folder: id, tab: "library" }, "push")}
            onEditBookmark={handleOpenItem}
            onDeleteBookmark={(item) =>
              setConfirmDelete({ ids: [item.id], title: item.title })
            }
          />
        </div>
      )}

      {showFolders && folder !== null && (
        <div className="list-panel enter enter-2 mt-7">
          <CollectionFolderTree
            kind="skill"
            folders={folders}
            parentId={folder}
            state={{ folder, tag, q: appliedQuery, sort, partialOnly: onlyPartial }}
            onOpen={(id) => update({ folder: id, tab: "library" }, "push")}
            onEditBookmark={handleOpenItem}
            onDeleteBookmark={(item) =>
              setConfirmDelete({ ids: [item.id], title: item.title })
            }
          />
        </div>
      )}

      <SkillsLibraryList
        items={items}
        total={total}
        loading={loading}
        loadingMore={loadingMore}
        loadMoreError={loadMoreError}
        error={error}
        errorCode={errorCode}
        retry={retry}
        hasMore={hasMore}
        loadMore={loadMore}
        selecting={selecting}
        selected={selected}
        toggleSelect={toggleSelect}
        refreshingId={refreshingId}
        showFolders={showFolders || showRootTree}
        folderNameOf={folderNameOf}
        detailFromItem={detailFromItem}
        handleOpenItem={handleOpenItem}
        handleCopy={handleCopy}
        handleRefresh={handleRefresh}
        openDiscover={openDiscover}
        resetFilters={resetFilters}
        onDelete={(item) => setConfirmDelete({ ids: [item.id], title: item.title })}
      />
    </>
  );
}
