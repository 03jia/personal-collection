"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  GridIcon,
  InboxIcon,
  ListIcon,
  PlusIcon,
} from "@/components/icons";
import { cn } from "@/lib/utils";
import { readPreference, writePreference } from "@/lib/preferences";
import { Confirm } from "@/components/confirm";
import { useHotkey } from "@/components/use-hotkey";
import type { CollectionKind } from "@/lib/kinds";
import { UNFILED, collectSubtreeIds } from "@/features/collection/folders";
import {
  toCollectionQuery,
  type CollectionUrlState,
} from "@/features/collection/url-state";
import { useCollectionUrlState } from "@/features/collection/use-url-state";
import type { PublicSettings } from "@/features/settings/types";
import type { Bookmark, Folder, SortKey } from "@/server/db/bookmarks";
import {
  BookmarkCard,
  BookmarkCompactCard,
  BookmarkCompactRow,
  BookmarkRow,
} from "./bookmark-card";
import { BookmarkDialog } from "./bookmark-dialog";
import { BookmarkImportDialog } from "./bookmark-import-dialog";
import { BookmarkletDialog } from "./bookmarklet-dialog";
import { CommandSearch } from "@/features/collection/components/command-search";
import { CollectionFolderTree } from "@/features/collection/components/collection-folder-tree";
import { TagManagerDialog } from "@/features/collection/components/tag-manager-dialog";
import {
  CollectionLoadError,
  CollectionMasthead,
  EmptyState,
  FolderBand,
  SelectionBar,
} from "@/features/collection/components/collection-parts";
import { CollectionShell } from "@/features/collection/components/collection-shell";
import { useBookmarkSelection, useFolderNavigation } from "@/features/collection/components/use-collection";
import { usePagedBookmarks } from "@/features/collection/components/use-paged-bookmarks";

type Props = {
  userId: string;
  kind: CollectionKind;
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
};

const SITE_URL_FALLBACK: CollectionUrlState = {
  folder: null,
  tag: null,
  q: "",
  sort: "recent",
};

export function CollectionView(props: Props) {
  const {
    userId,
    kind,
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
  } = props;

  const { state, update } = useCollectionUrlState(kind, SITE_URL_FALLBACK, initialUrlState);
  const [query, setQuery] = useState(state.q);
  const [view, setView] = useState<"grid" | "list">("grid");
  const [dialog, setDialog] = useState<{ mode: "create" } | { mode: "edit"; item: Bookmark } | null>(
    null,
  );
  const [importOpen, setImportOpen] = useState(false);
  const [bookmarkletOpen, setBookmarkletOpen] = useState(false);
  const [tagManagerOpen, setTagManagerOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const [visibleFolders, setVisibleFolders] = useState(folders);

  useEffect(() => {
    setVisibleFolders(folders);
  }, [folders]);

  useHotkey("/", () => {
    const input = searchRef.current;
    if (!input) return;
    input.focus();
    input.select();
  });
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
    setQuery(state.q);
  }, [state.q]);

  useEffect(() => {
    if (rawFolder && rawFolder !== UNFILED && folder === null) {
      update({ folder: null }, "replace");
    }
  }, [rawFolder, folder, update]);

  useEffect(() => {
    setView(readPreference("pc.view.site", ["grid", "list"] as const, "grid"));
  }, []);

  const pageState = useMemo(
    () => (folder === state.folder ? state : { ...state, folder }),
    [state, folder],
  );
  const pagedQuery = useMemo(
    () => toCollectionQuery(pageState, visibleFolders, kind),
    [pageState, visibleFolders, kind],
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
  } = useBookmarkSelection({ kind, folders: visibleFolders, onChanged: reload });

  const rootFolders = useMemo(
    () => visibleFolders.filter((item) => item.parentId === null),
    [visibleFolders],
  );

  useEffect(() => {
    setSelected(new Set());
    setSelecting(false);
  }, [folder, appliedQuery, tag, setSelected, setSelecting]);

  const rootMode = folder === null && !appliedQuery.trim() && !tag;
  const showFolders =
    !appliedQuery.trim() && !tag && (folder === null || childFolders.length > 0);
  const foldersHere = folder === null ? rootFolders : folder === UNFILED ? [] : childFolders;
  const mixedLevel = !rootMode && showFolders && foldersHere.length > 0;
  const allSelected = items.length > 0 && items.every((item) => selected.has(item.id));
  const heading = folder === UNFILED
    ? "未分类"
    : folder
      ? path[path.length - 1]?.name ?? "收藏"
      : "全部收藏";
  const headingCount = rootMode
    ? visibleFolders.length + (unfiledCount > 0 ? 1 : 0)
    : total;
  const headingUnit = rootMode ? "个文件夹" : "条";

  async function selectAllResults() {
    const result = await loadAllIds();
    if (!result) return;
    setSelected(new Set(result.ids));
    if (result.truncated) toast.warning("结果超过 5000 条，已选择前 5000 条");
  }

  function goToRoot() {
    update({ folder: null, tag: null, q: "" }, "push");
    setQuery("");
    setSelected(new Set());
    setSelecting(false);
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
        kind,
        email,
        settings,
        folders: visibleFolders,
        tags,
        folder,
        tag,
        stats,
        unfiledCount,
        memosInbox: props.memosInbox,
        onCreate: () => setDialog({ mode: "create" }),
        onImport: kind === "site" ? () => setImportOpen(true) : undefined,
        onBookmarklet: kind === "site" ? () => setBookmarkletOpen(true) : undefined,
        onManageTags: () => setTagManagerOpen(true),
        onFolder: (id) => update({ folder: id }, "push"),
        onFolderCreated: addVisibleFolder,
        onFolderDeleted: removeVisibleFolder,
        onTag: (name) => update({ tag: name }, "push"),
      }}
      path={path}
      onRoot={goToRoot}
      onPathFolder={(id) => update({ folder: id }, "push")}
      actions={
        <>
          <button
            type="button"
            onClick={() => setDialog({ mode: "create" })}
            aria-label="新增收藏"
            className="icon-button bg-ink text-bg sm:hidden"
          >
            <PlusIcon size={15} />
          </button>
          <button
            type="button"
            onClick={() => setDialog({ mode: "create" })}
            className="btn btn-primary hidden sm:inline-flex"
          >
            <PlusIcon size={14} />
            新增收藏
          </button>
        </>
      }
      overlay={
        <>
          {dialog && (
            <BookmarkDialog
              kind={kind}
              folders={visibleFolders}
              tagSuggestions={tags.map((item) => item.name)}
              editing={dialog.mode === "edit" ? dialog.item : null}
              onClose={() => setDialog(null)}
            />
          )}

          {importOpen && <BookmarkImportDialog onClose={() => setImportOpen(false)} />}

          {bookmarkletOpen && <BookmarkletDialog onClose={() => setBookmarkletOpen(false)} />}

          {tagManagerOpen && (
            <TagManagerDialog
              kind={kind}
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
              title={confirmDelete.ids.length > 1 ? "批量删除收藏" : "删除收藏"}
              message={
                confirmDelete.ids.length > 1
                  ? `将永久删除 ${confirmDelete.ids.length} 条收藏，无法恢复。`
                  : `「${confirmDelete.title}」将被永久删除，无法恢复。`
              }
              onCancel={() => setConfirmDelete(null)}
              onConfirm={() => handleDelete(confirmDelete.ids)}
            />
          )}
        </>
      }
    >
      <CollectionMasthead
        label={folder ? "Collection" : "Library"}
        title={heading}
        description={
          folder
            ? "这个文件夹里的收藏，按你的节奏整理。"
            : "值得回看的网页，收在一处。"
        }
        count={headingCount}
        unit={headingUnit}
        note={stats.thisWeek > 0 ? `本周 +${stats.thisWeek}` : null}
      />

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
          placeholder="搜索标题、网址、标签或备注"
          ariaLabel="搜索收藏"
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
            <option value="recent">最新在前</option>
            <option value="oldest">最早在前</option>
            <option value="title">按标题</option>
          </select>
          <div className="segmented">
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
          </div>
          {!rootMode && (items.length > 0 || total > 0) && (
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

      {!rootMode && selecting && (
        <SelectionBar
          selected={selected}
          allSelected={allSelected}
          onToggleAll={() => toggleAll(items)}
          folders={visibleFolders}
          moving={moving}
          onMove={(id) => void handleMove(id)}
          onDelete={() =>
            setConfirmDelete({
              ids: [...selected],
              title: `${selected.size} 条收藏`,
            })
          }
          selectAllLabel="全选本页"
          total={total}
          selectingAll={selectingAll}
          onSelectAllResults={() => void selectAllResults()}
        />
      )}

      {loading ? (
        <div className="mt-10 flex items-center justify-center py-16 text-[13px] text-muted">
          加载中…
        </div>
      ) : error ? (
        <CollectionLoadError message={error} code={errorCode} onRetry={() => void retry()} />
      ) : rootMode ? (
        view === "grid" ? (
          <>
            <FolderBand
              title="文件夹索引"
              folders={foldersHere}
              unfiledCount={unfiledCount}
              onSelect={(id) => update({ folder: id }, "push")}
            />
            {foldersHere.length === 0 && unfiledCount === 0 && (
              <EmptyState
                icon={<InboxIcon size={22} />}
                title="还没有收藏"
                description="粘贴一个网址，自动读取标题、摘要与封面。"
                actions={
                  <>
                    <button
                      type="button"
                      onClick={() => setDialog({ mode: "create" })}
                      className="btn btn-primary w-full sm:w-auto"
                    >
                      <PlusIcon size={14} />
                      新增收藏
                    </button>
                    <button
                      type="button"
                      onClick={() => setImportOpen(true)}
                      className="btn btn-secondary w-full sm:w-auto"
                    >
                      导入浏览器书签
                    </button>
                    <button
                      type="button"
                      onClick={() => setBookmarkletOpen(true)}
                      className="btn btn-secondary w-full sm:w-auto"
                    >
                      设置一键保存
                    </button>
                  </>
                }
              />
            )}
          </>
        ) : (
          <div className="list-panel enter enter-2 mt-9">
            <CollectionFolderTree
              userId={userId}
              kind={kind}
              folders={visibleFolders}
              parentId={null}
              state={state}
              onOpen={(id) => update({ folder: id }, "push")}
              onEditBookmark={(item) => setDialog({ mode: "edit", item })}
              onDeleteBookmark={(item) =>
                setConfirmDelete({ ids: [item.id], title: item.title })
              }
            />
            <div className="folder-tree-row border-t border-border pr-3">
              <span className="ml-2 size-5 shrink-0" aria-hidden />
              <button
                type="button"
                onClick={() => update({ folder: UNFILED }, "push")}
                className="flex min-w-0 flex-1 items-center gap-2 py-2 text-left"
              >
                <InboxIcon size={13} className="shrink-0 text-muted" />
                <span className="text-[13.5px] text-muted">未分类</span>
              </button>
              <span className="shrink-0 font-mono text-[11px] text-muted/70">
                {unfiledCount} 条
              </span>
            </div>
            {foldersHere.length === 0 && unfiledCount === 0 && (
              <p className="px-3 py-10 text-center text-[13px] text-muted">
                还没有文件夹，可在左侧新建。
              </p>
            )}
          </div>
        )
      ) : (
        <>
          {showFolders && foldersHere.length > 0 && view === "grid" && (
            <FolderBand
              title="子文件夹"
              folders={foldersHere}
              onSelect={(id) => update({ folder: id }, "push")}
            />
          )}

          {mixedLevel && view === "list" && (
            <div className="list-panel enter enter-2 mt-8">
              <div className="border-b border-border px-3">
                <div className="folder-band-head">
                  <h2 className="section-label">子文件夹</h2>
                  <span className="folder-band-count">{foldersHere.length}</span>
                </div>
              </div>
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
              {items.length > 0 && (
                <>
                  <div className="border-b border-border px-3">
                    <div className="folder-band-head">
                      <h2 className="section-label">收藏</h2>
                      <span className="folder-band-count">{total}</span>
                    </div>
                  </div>
                  {items.map((item) => (
                    <BookmarkCompactRow
                      key={item.id}
                      item={item}
                      selecting={selecting}
                      selected={selected.has(item.id)}
                      onToggleSelect={toggleSelect}
                      onEdit={() => setDialog({ mode: "edit", item })}
                      onDelete={() => setConfirmDelete({ ids: [item.id], title: item.title })}
                    />
                  ))}
                </>
              )}
            </div>
          )}

          {items.length === 0 ? (
            mixedLevel ? null : (
              <EmptyState
                icon={<InboxIcon size={22} />}
                title={
                  query || tag || folder ? "没有匹配的收藏" : "还没有收藏"
                }
                description={
                  query || tag || folder
                    ? "换个关键词，或清除文件夹与标签筛选。"
                    : "粘贴一个网址，自动读取标题、摘要与封面。"
                }
                actions={
                  <button
                    type="button"
                    onClick={goToRoot}
                    className="text-[12.5px] text-muted underline decoration-border underline-offset-4 hover:text-ink"
                  >
                    清除筛选
                  </button>
                }
              />
            )
          ) : view === "grid" ? (
            mixedLevel ? (
              <div className="folder-band">
                <div className="folder-band-head">
                  <h2 className="section-label">收藏</h2>
                  <span className="folder-band-count">{total}</span>
                </div>
                <div className="folder-grid stagger">
                  {items.map((item) => (
                    <BookmarkCompactCard
                      key={item.id}
                      item={item}
                      selecting={selecting}
                      selected={selected.has(item.id)}
                      onToggleSelect={toggleSelect}
                      onEdit={() => setDialog({ mode: "edit", item })}
                      onDelete={() => setConfirmDelete({ ids: [item.id], title: item.title })}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <div className="card-grid stagger mt-8">
                {items.map((item) => (
                  <BookmarkCard
                    key={item.id}
                    item={item}
                    selecting={selecting}
                    selected={selected.has(item.id)}
                    onToggleSelect={toggleSelect}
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
