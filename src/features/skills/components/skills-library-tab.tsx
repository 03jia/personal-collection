"use client";

import { toast } from "sonner";
import { RefreshIcon } from "@/components/icons";
import { copyText } from "@/lib/clipboard";
import { notifyFailure } from "@/lib/action-feedback";
import { actionFailure } from "@/lib/action-failure";
import { parseSkillMeta } from "@/lib/skill-meta";
import { cn } from "@/lib/utils";
import type { Bookmark, Folder, SortKey } from "@/server/db/bookmarks";
import type { CollectionUrlState } from "@/features/collection/url-state";
import { SelectionBar } from "@/features/collection/components/collection-parts";
import { clearCollectionCache } from "@/features/collection/components/collection-cache";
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
    skillMd: null,
    detailUrl: meta.detailUrl,
    partial: meta.partial ?? false,
  };
}

type Props = {
  userId: string;
  query: string;
  setQuery: (value: string) => void;
  folder: string | null;
  tag: string | null;
  sort: SortKey;
  onlyPartial: boolean;
  folders: Folder[];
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
  onSaved?: (bookmark: Bookmark) => void;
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
  userId,
  query,
  setQuery,
  folder,
  tag,
  sort,
  onlyPartial,
  folders,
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
  onSaved,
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
  // 只要库里还有 Skill 就保留这个入口，条数为 0 时也能看出当前没有信息不完整的条目
  const showPartialFilter = stats.total > 0;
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
      library: { userId, id: item.id, updatedAt: item.updatedAt },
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
    if (batchRefreshing || refreshingId) return;
    setRefreshingId(item.id);
    const result = await refreshSkillAction(userId, item.id).catch(() => ({ ok: false as const, message: "刷新失败，请重试" }));
    setRefreshingId(null);
    if (!result.ok) {
      notifyFailure(result);
      return;
    }
    toast.success("元数据已刷新");
    if (onSaved) return onSaved(result.bookmark);
    clearCollectionCache();
    void reload();
  }

  async function handleRefreshAll() {
    if (batchRefreshing || refreshingId) return;
    setBatchRefreshing(true);
    try {
      const all = await loadAllIds();
      if (!all?.ids.length) return;
      const ids = all.ids.slice(0, 200);
      const result = await refreshSkillsAction(userId, ids);
      if (!result.ok) return notifyFailure(result);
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
    } catch {
      notifyFailure(actionFailure());
    } finally {
      setBatchRefreshing(false);
    }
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
            disabled={batchRefreshing || Boolean(refreshingId) || total === 0}
            title={batchRefreshing ? "刷新中…" : "刷新全部（最多 200 条）"}
            className="icon-button disabled:opacity-50"
          >
            <RefreshIcon size={15} className={batchRefreshing ? "animate-spin" : undefined} />
            <span className="sr-only">{batchRefreshing ? "刷新中…" : "刷新全部"}</span>
          </button>

          {/* 信息完整性是状态筛选，不是标签；标签筛选在顶部「标签 ▾」浮层。 */}
          {showPartialFilter && (
            <button
              type="button"
              aria-pressed={onlyPartial}
              onClick={() => update({ partialOnly: !onlyPartial }, "replace")}
              className={cn("skill-partial-toggle", onlyPartial && "is-on")}
            >
              只看信息不完整
              <span className="font-mono text-[10px] tabular-nums opacity-70">{partialCount}</span>
            </button>
          )}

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

      <SkillsLibraryList
        items={items}
        filtered={Boolean(query || folder || tag || onlyPartial)}
        folders={folders}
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
        batchRefreshing={batchRefreshing}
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
