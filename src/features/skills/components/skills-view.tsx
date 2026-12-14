"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ToolCaseIcon } from "@/components/icons";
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
import { TopbarSearch } from "@/components/topbar-search";
import { CollectionShell } from "@/features/collection/components/collection-shell";
import {
  useBookmarkSelection,
  useFolderNavigation,
} from "@/features/collection/components/use-collection";
import { useCollectionDataset } from "@/features/collection/components/use-collection-dataset";
import { usePagedBookmarks } from "@/features/collection/components/use-paged-bookmarks";
import { CollectionLoadError } from "@/features/collection/components/collection-parts";
import { SkillDrawer, type SkillDrawerState } from "./skill-drawer";
import { SkillsLibraryTab } from "./skills-library-tab";

const SkillDiscoverDialog = lazyDialog(() =>
  import("./skill-discover-dialog").then((m) => m.SkillDiscoverDialog),
);
const TagManagerDialog = lazyDialog(() =>
  import("@/features/collection/components/tag-manager-dialog").then((m) => m.TagManagerDialog),
);

type Props = {
  userId: string;
  email: string;
  settings: PublicSettings;
  initialDataset?: Bookmark[];
  initialFetchedAt?: number;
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
  const { dataset, fresh, expired, refresh, patch } = useCollectionDataset(props, "skill");
  const {
    userId,
    email,
    settings,
    initialItems,
    initialTotal,
    initialKey,
    initialUrlState,
  } = props;
  const { folders, tags, unfiledCount, stats } = fresh ?? props;

  const savedExternalIds = useMemo(() => dataset
    ? dataset.flatMap((item) => item.externalId ? [item.externalId] : [])
    : fresh?.savedExternalIds ?? props.savedExternalIds, [dataset, fresh, props.savedExternalIds]);
  const partialCount = dataset?.filter((item) => item.meta.partial === true).length ?? fresh?.partialCount ?? props.partialCount;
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
    groups,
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
    dataset,
    refreshDataset: refresh,
    userId,
    initialItems,
    initialTotal,
    initialKey: props.initialDataset ? null : initialKey,
    query: pagedQuery,
  });

  const {
    saved,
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
    userId, patch: dataset ? patch : undefined,
    onChanged: reload,
  });

  useEffect(() => {
    setSelected(new Set());
    setSelecting(false);
  }, [folder, appliedQuery, tag, tab, setSelected, setSelecting]);

  // 「发现」是叠在库列表上的模态框，路径与条数始终描述库列表。
  const trail = folder === UNFILED ? [{ id: UNFILED, name: "未分类" }] : path;

  // Dock 唯一的搜索框，恒为库内搜索；skills.sh 搜索在发现模态框内。
  const search = (
    <TopbarSearch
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
  );

  function goToRoot() {
    update({ tab: "library", folder: null, tag: null, q: "", partialOnly: false }, "push");
    setQuery("");
    setSelected(new Set());
    setSelecting(false);
  }

  // tab=discover 表示模态框打开：打开用 push（后退可关闭），关闭用 replace。
  function openDiscover() {
    update({ tab: "discover" }, "push");
  }

  function closeDiscover() {
    update({ tab: "library" }, "replace");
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

  if (expired) {
    return <CollectionLoadError message="登录状态已变更，请重新登录" code="UNAUTHENTICATED" onRetry={() => window.location.reload()} />;
  }

  return (
    <CollectionShell
      groups={groups}
      pending={loading}
      sidebar={{
        userId,
        sort,
        onDiscover: openDiscover,
        discoverActive: tab === "discover",
        allActive: tab === "library" && !folder && !tag,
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
        onManageTags: () => setTagManagerOpen(true),
        onFolder: (id) => update({ folder: id, tab: "library" }, "push"),
        onFoldersChanged: () => void saved(),
        onFolderCreated: addVisibleFolder,
        onFolderDeleted: removeVisibleFolder,
        onTag: (name) => update({ tag: name }, "push"),
      }}
      path={trail}
      count={loading ? null : total}
      search={search}
      primary={{
        label: "发现 Skill",
        icon: <ToolCaseIcon size={14} />,
        onClick: openDiscover,
      }}
      contentClassName="page-content pb-28"
      onRoot={goToRoot}
      onPathFolder={(id) => update({ folder: id }, "push")}
      overlay={
        <>
          {tab === "discover" && (
            <SkillDiscoverDialog
              userId={userId}
              library={dataset}
              savedExternalIds={savedExternalIds}
              onOpenDetail={setDrawer}
              onClose={closeDiscover}
            />
          )}

          {drawer && (
            <SkillDrawer
              key={drawer.library?.id ?? drawer.detail.detailUrl}
              library={drawer.library}
              detail={drawer.detail}
              folders={visibleFolders}
              suggestions={tags.map((item) => item.name)}
              existing={drawer.existing}
              onClose={() => setDrawer(null)}
              onSaved={saved}
              onFolderChanged={() => void saved()}
            />
          )}

          {tagManagerOpen && (
            <TagManagerDialog
              kind="skill"
              tags={tags}
              onClose={() => setTagManagerOpen(false)}
              onChanged={() => {
                update({ tag: null }, "replace");
                void saved();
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
        <SkillsLibraryTab
          userId={userId}
          query={query}
          setQuery={setQuery}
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
          loading={loading && !items.length}
          loadingMore={loadingMore}
          loadMoreError={loadMoreError}
          selectingAll={selectingAll}
          error={error}
          errorCode={errorCode}
          retry={retry}
          hasMore={hasMore}
          loadMore={loadMore}
          loadAllIds={loadAllIds}
          onSaved={saved}
          reload={async () => { await saved(); }}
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
    </CollectionShell>
  );
}
