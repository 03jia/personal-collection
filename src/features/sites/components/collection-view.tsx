"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  BookmarkIcon,
  CloseIcon,
  FolderIcon,
  GridIcon,
  InboxIcon,
  ListIcon,
  PlusIcon,
  UploadIcon,
} from "@/components/icons";
import { cn } from "@/lib/utils";
import { readPreference, writePreference } from "@/lib/preferences";
import { Confirm } from "@/components/confirm";
import { lazyDialog } from "@/components/lazy-dialog";
import { useHotkey } from "@/components/use-hotkey";
import type { CollectionKind } from "@/lib/kinds";
import { UNFILED, collectSubtreeIds } from "@/features/collection/folders";
import {
  toCollectionQuery,
  type CollectionUrlState,
} from "@/features/collection/url-state";
import { useCollectionUrlState } from "@/features/collection/use-url-state";
import type { PublicSettings } from "@/features/settings/types";
import type { Bookmark, Folder, SitePreview, SortKey } from "@/server/db/bookmarks";
import { createFolderAction } from "../actions";
import {
  BookmarkCard,
  BookmarkCompactCard,
  BookmarkCompactRow,
  BookmarkRow,
} from "./bookmark-card";
import { BookmarkDialog } from "./bookmark-dialog";
import { FolderWall } from "./folder-wall";
import { clearCollectionCache } from "@/features/collection/components/collection-cache";
import { CollectionFolderTree } from "@/features/collection/components/collection-folder-tree";
import { FolderDialog } from "@/features/collection/components/folder-dialog";
import { FolderPicker } from "@/features/collection/components/folder-picker";
import {
  CollectionLoadError,
  EmptyState,
  FolderBand,
  SelectionBar,
} from "@/features/collection/components/collection-parts";
import { CollectionShell } from "@/features/collection/components/collection-shell";
import { useBookmarkSelection, useFolderNavigation } from "@/features/collection/components/use-collection";
import { useCollectionDataset } from "@/features/collection/components/use-collection-dataset";
import { usePagedBookmarks } from "@/features/collection/components/use-paged-bookmarks";

const BookmarkImportDialog = lazyDialog(() => import("./bookmark-import-dialog").then((m) => m.BookmarkImportDialog));
const BookmarkletDialog = lazyDialog(() => import("./bookmarklet-dialog").then((m) => m.BookmarkletDialog));
const SiteDetailDialog = lazyDialog(() => import("./site-detail-dialog").then((m) => m.SiteDetailDialog), { preloadOnIdle: true });
const TagManagerDialog = lazyDialog(() =>
  import("@/features/collection/components/tag-manager-dialog").then((m) => m.TagManagerDialog),
);

type Props = {
  userId: string;
  kind: CollectionKind;
  email: string;
  settings: PublicSettings;
  initialDataset?: Bookmark[];
  initialPreviews?: SitePreview[];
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
  isDemo?: boolean;
};

const SITE_URL_FALLBACK: CollectionUrlState = {
  folder: null,
  tag: null,
  q: "",
  sort: "recent",
};

export function CollectionView(props: Props) {
  const { dataset, fresh, expired, refresh, patch, prefetch } = useCollectionDataset(props, "site");
  const {
    userId,
    kind,
    email,
    settings,
    initialItems,
    initialTotal,
    initialKey,
    initialUrlState,
  } = props;
  const { folders, tags, unfiledCount, stats } = fresh ?? props;

  const { state, update } = useCollectionUrlState(kind, SITE_URL_FALLBACK, initialUrlState);
  const [view, setView] = useState<"grid" | "list">("grid");
  const [dialog, setDialog] = useState<{ mode: "create" } | { mode: "edit"; item: Bookmark } | null>(
    null,
  );
  const [importOpen, setImportOpen] = useState(false);
  const [bookmarkletOpen, setBookmarkletOpen] = useState(false);
  const [tagManagerOpen, setTagManagerOpen] = useState(false);
  const [createFolderOpen, setCreateFolderOpen] = useState(false);
  const [creatingFolderParent, setCreatingFolderParent] = useState<string | null>(null);
  const [readingId, setReadingId] = useState<string | null>(null);
  const [visibleFolders, setVisibleFolders] = useState(folders);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setVisibleFolders(folders);
  }, [folders]);

  useHotkey("n", () => setDialog({ mode: "create" }));

  const appliedQuery = state.q;
  const tag = state.tag;
  const sort = state.sort;
  const rawFolder = state.folder;
  const folder =
    rawFolder &&
    rawFolder !== UNFILED &&
    !visibleFolders.some((item) => item.id === rawFolder)
      ? null
      : rawFolder;

  const { path, childFolders } = useFolderNavigation(visibleFolders, folder);

  useEffect(() => {
    if (rawFolder && rawFolder !== UNFILED && folder === null) {
      update({ folder: null }, "replace");
    }
  }, [rawFolder, folder, update]);

  useEffect(() => {
    setView(readPreference("pc.view.site", ["grid", "list"] as const, "grid"));
  }, []);

  // 根目录 = 文件夹墙；「全部」(all=1) 才是全部收藏列表。
  const wallMode = kind === "site" && folder === null && !appliedQuery.trim() && !tag && !state.all;
  const initialPreviews = wallMode && !fresh && initialUrlState.sort === sort
    ? props.initialPreviews : undefined;
  const pageState = useMemo(
    () => (folder === state.folder ? state : { ...state, folder }),
    [state, folder],
  );
  const pagedQuery = useMemo(
    () => toCollectionQuery(pageState, visibleFolders, kind),
    [pageState, visibleFolders, kind],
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
    initialKey: props.initialDataset || props.initialPreviews ? null : initialKey,
    previewOnly: Boolean(initialPreviews),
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
    kind,
    sort,
    userId,
    patch: dataset ? patch : undefined,
    folders: visibleFolders,
    clearSelectingOnDelete: true,
    onChanged: props.initialPreviews && !fresh ? refresh : reload,
  });

  const readingItem = useMemo(() => {
    if (!readingId) return null;
    const source = dataset ?? items;
    return source.find((entry) => entry.id === readingId) ?? null;
  }, [readingId, dataset, items]);

  const readingFolderName = useMemo(() => {
    if (!readingItem?.folderId) return undefined;
    return visibleFolders.find((entry) => entry.id === readingItem.folderId)?.name;
  }, [readingItem, visibleFolders]);

  useEffect(() => {
    if (readingId && !readingItem) {
      setReadingId(null);
    }
  }, [readingId, readingItem]);

  useEffect(() => {
    setSelected(new Set());
    setSelecting(false);
  }, [folder, appliedQuery, tag, setSelected, setSelecting]);

  // 进入文件夹后才显示子文件夹磁贴；根目录由文件夹墙承载（布局重构 1A）。
  const foldersHere = folder === null || folder === UNFILED ? [] : childFolders;
  const showFolders = !appliedQuery.trim() && !tag && foldersHere.length > 0;
  const mixedLevel = showFolders;
  const allSelected =
    total > 0
      ? selected.size >= total ||
        (items.length >= total && items.every((item) => selected.has(item.id)))
      : items.length > 0 && items.every((item) => selected.has(item.id));
  const allMode = Boolean(state.all) && folder === null;

  useEffect(() => {
    if (wallMode || loading || !hasMore || loadingMore || loadMoreError) return;
    if (typeof IntersectionObserver === "undefined") return;
    const target = loadMoreSentinelRef.current;
    if (!target) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void loadMore();
        }
      },
      { rootMargin: "240px 0px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [wallMode, loading, hasMore, loadingMore, loadMoreError, loadMore]);
  const trail = folder === UNFILED
    ? [{ id: UNFILED, name: "未分类" }]
    : allMode
      ? [{ id: "all", name: "全部收藏" }]
      : path;
  // 文件夹或条数变化时重建文件夹墙，重新取预览（增删改后缓存已清空）。
  const wallKey = `${sort}|${unfiledCount}|${visibleFolders.map((item) => `${item.id}:${item.count}`).join(",")}`;

  async function selectAllResults() {
    const result = await loadAllIds();
    if (!result) return;
    setSelected(new Set(result.ids));
    if (result.truncated) toast.warning("结果超过 5000 条，已选择前 5000 条");
  }

  async function handleToggleAll() {
    if (selectingAll) return;
    if (allSelected) {
      setSelected(new Set());
      return;
    }
    if (total > items.length) {
      await selectAllResults();
      return;
    }
    toggleAll(items);
  }

  function goToRoot() {
    update({ folder: null, tag: null, q: "", all: false }, "push");
    setSelected(new Set());
    setSelecting(false);
  }

  /** 「全部」列表（all=1）；步骤 4 起根目录为文件夹墙，两者由此区分。 */
  function showAll() {
    update({ folder: null, tag: null, q: "", all: true }, "push");
  }

  function openCreateFolder() {
    setCreatingFolderParent(folder && folder !== UNFILED ? folder : null);
    setCreateFolderOpen(true);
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

  function renderPager() {
    if (loading || items.length === 0) return null;
    return (
      <>
        {hasMore && <div ref={loadMoreSentinelRef} aria-hidden className="h-px w-full" />}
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
      </>
    );
  }

  if (expired) {
    return <CollectionLoadError message="登录状态已变更，请重新登录" code="UNAUTHENTICATED" onRetry={() => window.location.reload()} />;
  }

  return (
    <CollectionShell
      isDemo={props.isDemo}
      groups={groups}
      pending={loading}
      sidebar={{
        kind,
        userId,
        sort,
        onAll: showAll,
        allActive: allMode,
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
        onFolder: (id) => update({ folder: id }, "push"),
        onFoldersChanged: () => void saved(),
        onFolderCreated: addVisibleFolder,
        onFolderDeleted: removeVisibleFolder,
        onTag: (name) => update({ tag: name }, "push"),
      }}
      path={trail}
      count={wallMode ? stats.total : loading ? null : total}
      onSearchOpen={prefetch}
      onSearch={(q) => update({ q, all: true, tag: null, folder: null }, "push")}
      primary={{
        label: "新增收藏",
        icon: <PlusIcon size={14} />,
        onClick: () => setDialog({ mode: "create" }),
        menu:
          kind === "site"
            ? [
                { label: "导入书签", icon: <UploadIcon size={14} />, onSelect: () => setImportOpen(true) },
                { label: "一键保存", icon: <BookmarkIcon size={14} />, onSelect: () => setBookmarkletOpen(true) },
              ]
            : undefined,
      }}
      rootLabel={kind === "site" ? "收藏夹" : undefined}
      onRoot={goToRoot}
      onPathFolder={(id) => update({ folder: id }, "push")}
      overlay={
        <>
          {dialog && (
            <BookmarkDialog
              userId={userId}
              kind={kind}
              folders={visibleFolders}
              defaultFolder={folder === UNFILED ? null : folder}
              defaultTag={tag}
              tagSuggestions={tags.map((item) => item.name)}
              editing={dialog.mode === "edit" ? dialog.item : null}
              onClose={() => setDialog(null)}
              onSaved={saved}
              onFolderChanged={() => void saved()}
            />
          )}

          {importOpen && (
            <BookmarkImportDialog
              userId={userId}
              onClose={() => setImportOpen(false)}
              onImported={() => void saved()}
            />
          )}

          {bookmarkletOpen && <BookmarkletDialog onClose={() => setBookmarkletOpen(false)} />}

          {tagManagerOpen && (
            <TagManagerDialog
              userId={userId}
              kind={kind}
              tags={tags}
              onClose={() => setTagManagerOpen(false)}
              onChanged={() => {
                update({ tag: null }, "replace");
                void saved();
              }}
            />
          )}

          {createFolderOpen && (
            <FolderDialog
              mode="create"
              hint="选择上级目录后输入名称"
              parentPicker={
                <FolderPicker
                  folders={visibleFolders}
                  value={creatingFolderParent}
                  onChange={setCreatingFolderParent}
                  rootLabel="根目录"
                  placeholder="根目录"
                  ariaLabel="选择上级文件夹"
                />
              }
              onCancel={() => setCreateFolderOpen(false)}
              onSubmit={async (name) => {
                const result = await createFolderAction(userId, kind, name, creatingFolderParent);
                if (!result.ok) return result;
                addVisibleFolder({ id: result.id, name, parentId: creatingFolderParent });
                clearCollectionCache();
                void saved();
                setCreateFolderOpen(false);
                toast.success(`已创建文件夹「${name}」`);
                return { ok: true };
              }}
            />
          )}

          {readingItem && (
            <SiteDetailDialog
              item={readingItem}
              folderName={readingFolderName}
              onClose={() => setReadingId(null)}
              onEdit={() => {
                setReadingId(null);
                setDialog({ mode: "edit", item: readingItem });
              }}
              onDelete={() =>
                setConfirmDelete({ ids: [readingItem.id], title: readingItem.title })
              }
              onTag={(name) => {
                setReadingId(null);
                update({ tag: name }, "push");
              }}
            />
          )}

          {confirmDelete && (
            <Confirm
              title={confirmDelete.ids.length > 1 ? "批量删除收藏" : "删除收藏"}
              message={
                confirmDelete.ids.length > 1
                  ? `将永久删除 ${confirmDelete.ids.length} 条收藏，无法恢复。`
                  : `「${confirmDelete.title}」将被永久删除，无法恢复。`
              }
              onCancel={() => setConfirmDelete(null)}
              onConfirm={async () => {
                const deletingIds = confirmDelete.ids;
                await handleDelete(deletingIds);
                if (readingId && deletingIds.includes(readingId)) {
                  setReadingId(null);
                }
              }}
            />
          )}
        </>
      }
    >
      {appliedQuery && (
        <button type="button" className="chip chip-active mb-3 max-w-full" aria-label="清除搜索筛选" onClick={() => update({ q: "" }, "replace")}>
          <span className="truncate">搜索：{appliedQuery}</span><CloseIcon size={12} />
        </button>
      )}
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
            <option value="recent">最新在前</option>
            <option value="oldest">最早在前</option>
            <option value="title">按标题</option>
          </select>
          {!wallMode && <div className="segmented">
            {(
              [
                ["grid", GridIcon],
                ["list", ListIcon],
              ] as const
            ).map(([key, Icon]) => (
              <button
                key={key}
                type="button"
                aria-label={key === "grid" ? "网格视图" : "列表视图"}
                onClick={() => {
                  setView(key);
                  writePreference("pc.view.site", key);
                }}
                data-active={view === key}
              >
                <Icon size={15} />
              </button>
            ))}
          </div>}
          <div className="command-spacer flex items-center gap-2">
            {!wallMode && (items.length > 0 || total > 0) && (
              <button
                type="button"
                onClick={toggleSelecting}
                className={cn(
                  "btn btn-sm",
                  selecting ? "btn-primary" : "btn-secondary",
                )}
              >
                {selecting ? "取消选择" : "选择"}
              </button>
            )}
            <button
              type="button"
              onClick={openCreateFolder}
              className="btn btn-secondary btn-sm"
            >
              <FolderIcon size={13} />
              新建文件夹
            </button>
          </div>
        </div>
      </div>

      {!wallMode && selecting && (
        <SelectionBar
          selected={selected}
          allSelected={allSelected}
          onToggleAll={() => void handleToggleAll()}
          folders={visibleFolders}
          moving={moving}
          onMove={(id) => void handleMove(id)}
          onDelete={() =>
            setConfirmDelete({
              ids: [...selected],
              title: `${selected.size} 条收藏`,
            })
          }
          selectAllLabel="全选"
          total={total}
          selectingAll={selectingAll}
          onSelectAllResults={() => void selectAllResults()}
        />
      )}

      {wallMode ? (
        visibleFolders.length === 0 && unfiledCount === 0 ? (
          <EmptyState
            icon={<InboxIcon size={22} />}
            title="还没有收藏"
            description="粘贴一个网址，自动读取标题和摘要，也可以手动填写。"
            actions={
              <>
                <button type="button" onClick={() => setImportOpen(true)} className="btn btn-secondary w-full sm:w-auto">
                  导入浏览器书签
                </button>
                <button type="button" onClick={() => setBookmarkletOpen(true)} className="btn btn-secondary w-full sm:w-auto">
                  设置一键保存
                </button>
              </>
            }
          />
        ) : (
          <FolderWall
            key={wallKey}
            initialPreviews={initialPreviews}
            onBrowse={prefetch}
            userId={userId}
            folders={visibleFolders}
            unfiledCount={unfiledCount}
            sort={sort}
            onOpen={(id) => update({ folder: id }, "push")}
          />
        )
      ) : loading && !items.length ? (
        <div className="mt-10 flex items-center justify-center py-16 text-[13px] text-muted">
          加载中…
        </div>
      ) : error ? (
        <CollectionLoadError message={error} code={errorCode} onRetry={() => void retry()} />
      ) : (
        <>
          {showFolders && foldersHere.length > 0 && view === "grid" && (
            <FolderBand
              folders={foldersHere}
              onSelect={(id) => update({ folder: id }, "push")}
            >
              {items.map((item) => (
                <BookmarkCompactCard
                  key={item.id}
                  item={item}
                  selecting={selecting}
                  selected={selected.has(item.id)}
                  onToggleSelect={toggleSelect}
                  onOpen={() => setReadingId(item.id)}
                  onEdit={() => setDialog({ mode: "edit", item })}
                  onDelete={() => setConfirmDelete({ ids: [item.id], title: item.title })}
                />
              ))}
            </FolderBand>
          )}

          {mixedLevel && view === "list" && (
            <div className="list-panel enter enter-2 mt-8">
              <CollectionFolderTree
                userId={userId}
                kind={kind}
                folders={visibleFolders}
                parentId={folder}
                state={state}
                onOpen={(id) => update({ folder: id }, "push")}
                onEditBookmark={(item) => setDialog({ mode: "edit", item })}
                onDeleteBookmark={(item) =>
                  setConfirmDelete({ ids: [item.id], title: item.title })
                }
              />
              {items.map((item) => (
                <BookmarkCompactRow
                  key={item.id}
                  item={item}
                  selecting={selecting}
                  selected={selected.has(item.id)}
                  onToggleSelect={toggleSelect}
                  onOpen={() => setReadingId(item.id)}
                  onEdit={() => setDialog({ mode: "edit", item })}
                  onDelete={() => setConfirmDelete({ ids: [item.id], title: item.title })}
                />
              ))}
            </div>
          )}

          {items.length === 0 ? (
            mixedLevel ? null : (
              <EmptyState
                icon={<InboxIcon size={22} />}
                title={
                  appliedQuery || tag || folder ? "没有匹配的收藏" : "还没有收藏"
                }
                description={
                  appliedQuery || tag || folder
                    ? "换个关键词，或清除文件夹与标签筛选。"
                    : "粘贴一个网址，自动读取标题和摘要，也可以手动填写。"
                }
                actions={
                  appliedQuery || tag || folder || kind !== "site" ? (
                  <button
                    type="button"
                    onClick={goToRoot}
                    className="text-[12.5px] text-muted underline decoration-border underline-offset-4 hover:text-ink"
                  >
                    清除筛选
                  </button>
                  ) : (
                    <>
                      <button type="button" onClick={() => setImportOpen(true)} className="btn btn-secondary w-full sm:w-auto">
                        导入浏览器书签
                      </button>
                      <button type="button" onClick={() => setBookmarkletOpen(true)} className="btn btn-secondary w-full sm:w-auto">
                        设置一键保存
                      </button>
                    </>
                  )
                }
              />
            )
          ) : view === "grid" ? (
            mixedLevel ? null : (
              <div className="card-grid stagger mt-8">
                {items.map((item) => (
                  <BookmarkCard
                    key={item.id}
                    item={item}
                    selecting={selecting}
                    selected={selected.has(item.id)}
                    onToggleSelect={toggleSelect}
                    onOpen={() => setReadingId(item.id)}
                    onEdit={() => setDialog({ mode: "edit", item })}
                    onDelete={() => setConfirmDelete({ ids: [item.id], title: item.title })}
                  />
                ))}
              </div>
            )
          ) : mixedLevel ? null : (
            <div className="list-panel enter enter-2 mt-8">
              {items.map((item) => (
                <BookmarkRow
                  key={item.id}
                  item={item}
                  selecting={selecting}
                  selected={selected.has(item.id)}
                  onToggleSelect={toggleSelect}
                  onOpen={() => setReadingId(item.id)}
                  onEdit={() => setDialog({ mode: "edit", item })}
                  onDelete={() => setConfirmDelete({ ids: [item.id], title: item.title })}
                />
              ))}
            </div>
          )}

          {renderPager()}
        </>
      )}
    </CollectionShell>
  );
}
