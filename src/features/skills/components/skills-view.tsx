"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { InboxIcon, ToolCaseIcon } from "@/components/icons";
import type { PublicSettings } from "@/features/settings/types";
import type { Bookmark, Folder } from "@/server/db/bookmarks";
import { Confirm } from "@/components/confirm";
import { lazyDialog } from "@/components/lazy-dialog";
import { UNFILED, collectSubtreeIds } from "@/features/collection/folders";
import {
  toCollectionQuery,
  type CollectionUrlState,
} from "@/features/collection/url-state";
import { useCollectionUrlState } from "@/features/collection/use-url-state";
import { CollectionMasthead } from "@/features/collection/components/collection-parts";
import { CollectionShell } from "@/features/collection/components/collection-shell";
import {
  useBookmarkSelection,
  useFolderNavigation,
} from "@/features/collection/components/use-collection";
import { usePagedBookmarks } from "@/features/collection/components/use-paged-bookmarks";
import { SkillDiscovery } from "./skill-discovery";
import { SkillDrawer, type SkillDrawerState } from "./skill-drawer";
import { SkillsLibraryTab } from "./skills-library-tab";

const TagManagerDialog = lazyDialog(() =>
  import("@/features/collection/components/tag-manager-dialog").then((m) => m.TagManagerDialog),
);

type Props = {
  userId: string;
  email: string;
  settings: PublicSettings;
  initialItems: Bookmark[];
  initialTotal: number;
  initialKey: string;
  initialUrlState: CollectionUrlState;
  folders: Folder[];
  tags: { name: string; count: number }[];
  unfiledCount: number;
  memosInbox?: number;
  stats: { total: number; thisWeek: number };
  savedExternalIds: string[];
  partialCount: number;
};

type TabKey = "discover" | "library";

export function SkillsView(props: Props) {
  const {
    userId,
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
  const [drawer, setDrawer] = useState<SkillDrawerState | null>(null);
  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  const [batchRefreshing, setBatchRefreshing] = useState(false);
  const [tagManagerOpen, setTagManagerOpen] = useState(false);
  const [visibleFolders, setVisibleFolders] = useState(folders);

  useEffect(() => {
    setVisibleFolders(folders);
  }, [folders]);

  const tab: TabKey = state.tab ?? "library";
  const appliedQuery = state.q;
  const tag = state.tag;
  const sort = state.sort;
  const onlyPartial = state.partialOnly ?? false;
  const rawFolder = state.folder;
  const folder =
    rawFolder &&
    rawFolder !== UNFILED &&
    !visibleFolders.some((item) => item.id === rawFolder)
      ? null
      : rawFolder;

  const { path } = useFolderNavigation(visibleFolders, folder);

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
    () => toCollectionQuery(pageState, visibleFolders, "skill"),
    [pageState, visibleFolders],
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
    userId,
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
    folders: visibleFolders,
    clearSelectingOnDelete: true,
    onChanged: reload,
  });

  useEffect(() => {
    setSelected(new Set());
    setSelecting(false);
  }, [folder, appliedQuery, tag, tab, setSelected, setSelecting]);

  const heading = folder === UNFILED
    ? "未分类"
    : folder
      ? (path[path.length - 1]?.name ?? "Skills")
      : "全部 Skills";

  function goToRoot() {
    update({ tab: "library", folder: null, tag: null, q: "", partialOnly: false }, "push");
    setQuery("");
    setSelected(new Set());
    setSelecting(false);
  }

  function openDiscover() {
    update({ tab: "discover" }, "push");
  }

  function addVisibleFolder(folder: {
    id: string;
    name: string;
    parentId: string | null;
  }) {
    setVisibleFolders((prev) => {
      const position =
        prev
          .filter((item) => item.parentId === folder.parentId)
          .reduce((max, item) => Math.max(max, item.position), -1) + 1;
      return [...prev, { ...folder, position, count: 0 }];
    });
  }

  function removeVisibleFolder(id: string) {
    setVisibleFolders((prev) => {
      const ids = collectSubtreeIds(prev, id);
      return prev.filter((item) => !ids.has(item.id));
    });
  }

  return (
    <CollectionShell
      sidebar={{
        kind: "skill",
        email,
        settings,
        folders: visibleFolders,
        tags,
        folder,
        tag,
        stats,
        unfiledCount,
        memosInbox: props.memosInbox,
        actionLabel: "搜索 Skills",
        onManageTags: () => setTagManagerOpen(true),
        onCreate: openDiscover,
        onFolder: (id) => update({ folder: id, tab: "library" }, "push"),
        onFolderCreated: addVisibleFolder,
        onFolderDeleted: removeVisibleFolder,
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
          <ToolCaseIcon size={14} />
          搜索 Skills
        </button>
      }
      overlay={
        <>
          {drawer && (
            <SkillDrawer
              detail={drawer.detail}
              folders={visibleFolders}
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
            <ToolCaseIcon size={14} />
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
          {tab === "discover" ? "skills.sh" : `${visibleFolders.length} folders`}
        </p>
      </div>

      {tab === "discover" ? (
        <SkillDiscovery
          savedExternalIds={savedExternalIds}
          onOpenDetail={setDrawer}
        />
      ) : (
        <SkillsLibraryTab
          query={query}
          setQuery={setQuery}
          searchRef={searchRef}
          appliedQuery={appliedQuery}
          folder={folder}
          tag={tag}
          sort={sort}
          onlyPartial={onlyPartial}
          folders={visibleFolders}
          tags={tags}
          stats={stats}
          partialCount={partialCount}
          items={items}
          total={total}
          loading={loading}
          loadingMore={loadingMore}
          loadMoreError={loadMoreError}
          selectingAll={selectingAll}
          error={error}
          errorCode={errorCode}
          retry={retry}
          hasMore={hasMore}
          loadMore={loadMore}
          loadAllIds={loadAllIds}
          reload={reload}
          selecting={selecting}
          selected={selected}
          moving={moving}
          toggleSelect={toggleSelect}
          toggleAll={toggleAll}
          toggleSelecting={toggleSelecting}
          setSelected={setSelected}
          setConfirmDelete={setConfirmDelete}
          handleMove={handleMove}
          refreshingId={refreshingId}
          setRefreshingId={setRefreshingId}
          batchRefreshing={batchRefreshing}
          setBatchRefreshing={setBatchRefreshing}
          update={update}
          openDiscover={openDiscover}
          onOpenDetail={setDrawer}
        />
      )}
    </CollectionShell>
  );
}
