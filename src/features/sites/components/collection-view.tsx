"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ChevronIcon,
  FolderIcon,
  GridIcon,
  InboxIcon,
  ListIcon,
  PlusIcon,
  SearchIcon,
} from "@/components/icons";
import { cn } from "@/lib/utils";
import { Confirm } from "@/components/confirm";
import type { CollectionKind } from "@/lib/kinds";
import type { Bookmark, Folder, SortKey } from "@/server/db/bookmarks";
import { BookmarkCard, BookmarkRow } from "./bookmark-card";
import { BookmarkDialog } from "./bookmark-dialog";
import { BookmarkImportDialog } from "./bookmark-import-dialog";
import { BookmarkletDialog } from "./bookmarklet-dialog";
import { CollectionMasthead, EmptyState, FolderBand, SelectionBar } from "./collection-parts";
import { CollectionShell } from "./collection-shell";
import { UNFILED } from "./folder-rail";
import { useBookmarkSelection, useFolderNavigation } from "./use-collection";

type Props = {
  kind: CollectionKind;
  email: string;
  bookmarks: Bookmark[];
  archived: Bookmark[];
  folders: Folder[];
  tags: { name: string; count: number }[];
  unfiledCount: number;
  archivedCount: number;
  stats: { total: number; thisWeek: number };
};

export function CollectionView(props: Props) {
  const { kind, email, bookmarks, archived, folders, tags, unfiledCount, archivedCount, stats } =
    props;

  const [query, setQuery] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const [sort, setSort] = useState<SortKey>("recent");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [showArchived, setShowArchived] = useState(false);
  const [dialog, setDialog] = useState<{ mode: "create" } | { mode: "edit"; item: Bookmark } | null>(
    null,
  );
  const [importOpen, setImportOpen] = useState(false);
  const [bookmarkletOpen, setBookmarkletOpen] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [unfiledExpanded, setUnfiledExpanded] = useState(false);

  const { folder, setFolder, folderIds, path, childFolders } = useFolderNavigation(folders);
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
    handleArchive,
    handleDelete,
    handleMove,
  } = useBookmarkSelection({ kind, showArchived, folders });

  const source = showArchived ? archived : bookmarks;
  const rootFolders = useMemo(() => folders.filter((item) => item.parentId === null), [folders]);

  useEffect(() => {
    setSelected(new Set());
    setSelecting(false);
  }, [folder, showArchived, query, tag, setSelected, setSelecting]);

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    const rows = source.filter((item) => {
      if (folder === UNFILED) {
        if (item.folderId) return false;
      } else if (folderIds && !(item.folderId && folderIds.has(item.folderId))) {
        return false;
      }
      if (tag && !item.tags.includes(tag)) return false;
      if (keyword) {
        const haystack = [item.title, item.summary, item.note, item.url, item.siteName, ...item.tags]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(keyword)) return false;
      }
      return true;
    });

    return rows.sort((a, b) => {
      if (sort === "title") return a.title.localeCompare(b.title, "zh-Hans-CN");
      if (sort === "oldest") return a.createdAt.localeCompare(b.createdAt);
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [source, folder, folderIds, tag, query, sort]);

  const rootMode = !showArchived && folder === null && !query.trim() && !tag;
  const showFolders = !showArchived && !query.trim() && !tag && (folder === null || childFolders.length > 0);
  const foldersHere = folder === null ? rootFolders : folder === UNFILED ? [] : childFolders;
  const itemsByFolder = useMemo(() => {
    const map = new Map<string | null, Bookmark[]>();
    for (const item of filtered) {
      const list = map.get(item.folderId) ?? [];
      list.push(item);
      map.set(item.folderId, list);
    }
    return map;
  }, [filtered]);
  const unfiledItems = useMemo(() => itemsByFolder.get(null) ?? [], [itemsByFolder]);
  const foldersByParent = useMemo(() => {
    const map = new Map<string | null, Folder[]>();
    for (const item of folders) {
      const list = map.get(item.parentId) ?? [];
      list.push(item);
      map.set(item.parentId, list);
    }
    return map;
  }, [folders]);
  const rootVisible = useMemo(() => {
    const result: Bookmark[] = [];
    if (unfiledExpanded) result.push(...unfiledItems);
    function visit(parentId: string | null) {
      for (const item of foldersByParent.get(parentId) ?? []) {
        if (!expanded.has(item.id)) continue;
        result.push(...(itemsByFolder.get(item.id) ?? []));
        visit(item.id);
      }
    }
    visit(null);
    return result;
  }, [foldersByParent, itemsByFolder, expanded, unfiledExpanded, unfiledItems]);
  const visible = rootMode
    ? view === "list"
      ? rootVisible
      : []
    : showFolders && foldersHere.length > 0
      ? folder === null
        ? filtered
        : filtered.filter((item) => item.folderId === folder)
      : filtered;
  const allSelected = visible.length > 0 && visible.every((item) => selected.has(item.id));
  const heading = showArchived
    ? "归档"
    : folder === UNFILED
      ? "未归档"
      : folder
        ? path[path.length - 1]?.name ?? "收藏"
        : "全部收藏";
  const headingCount =
    rootMode && view === "grid"
      ? foldersHere.length + (unfiledItems.length > 0 ? 1 : 0)
      : filtered.length;
  const headingUnit = rootMode && view === "grid" ? "个文件夹" : "条";

  function toggleExpanded(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function startSelecting() {
    if (rootMode && view === "grid") {
      setView("list");
      setExpanded(new Set(folders.map((item) => item.id)));
      setUnfiledExpanded(true);
    }
    toggleSelecting();
  }

  function goToRoot() {
    setFolder(null);
    setShowArchived(false);
    setTag(null);
    setQuery("");
    setSelected(new Set());
    setSelecting(false);
  }

  function renderTreeRows(parentId: string | null, depth: number): React.ReactNode {
    return (foldersByParent.get(parentId) ?? []).map((item) => {
      const kids = foldersByParent.get(item.id) ?? [];
      const items = itemsByFolder.get(item.id) ?? [];
      const open = expanded.has(item.id);
      const canExpand = kids.length > 0 || items.length > 0;

      return (
        <div key={item.id}>
          <div className="flex h-10 items-center gap-1 border-b border-border/70 pr-3 transition-colors hover:bg-subtle/35">
            <button
              type="button"
              aria-label={open ? `收起 ${item.name}` : `展开 ${item.name}`}
              disabled={!canExpand}
              onClick={() => toggleExpanded(item.id)}
              style={{ marginLeft: 8 + depth * 18 }}
              className={cn(
                "grid size-5 shrink-0 place-items-center rounded-[4px] text-muted transition-transform",
                !canExpand && "invisible",
                open && "rotate-90",
              )}
            >
              <ChevronIcon size={10} />
            </button>
            <button
              type="button"
              onClick={() => setFolder(item.id)}
              className="flex min-w-0 flex-1 items-center gap-2 py-2 text-left"
            >
              <FolderIcon size={14} className="shrink-0 text-muted" />
              <span className="truncate text-[12.5px] font-medium">{item.name}</span>
            </button>
            <span className="shrink-0 font-mono text-[10.5px] text-muted/70">{item.count} 条</span>
          </div>

          {open && (
            <>
              {renderTreeRows(item.id, depth + 1)}
              {items.map((bookmark) => (
                <div key={bookmark.id} style={{ paddingLeft: (depth + 1) * 18 }}>
                  <BookmarkRow
                    item={bookmark}
                    archivedView={showArchived}
                    selecting={selecting}
                    selected={selected.has(bookmark.id)}
                    onToggleSelect={toggleSelect}
                    onEdit={() => setDialog({ mode: "edit", item: bookmark })}
                    onArchive={() => handleArchive(bookmark)}
                    onDelete={() => setConfirmDelete({ ids: [bookmark.id], title: bookmark.title })}
                  />
                </div>
              ))}
            </>
          )}
        </div>
      );
    });
  }

  return (
    <CollectionShell
      sidebar={{
        kind,
        email,
        folders,
        tags,
        folder,
        showArchived,
        tag,
        stats,
        unfiledCount,
        archivedCount,
        onCreate: () => setDialog({ mode: "create" }),
        onImport: kind === "site" ? () => setImportOpen(true) : undefined,
        onBookmarklet: kind === "site" ? () => setBookmarkletOpen(true) : undefined,
        onFolder: (id) => {
          setFolder(id);
          setShowArchived(false);
        },
        onArchived: () => {
          setShowArchived(true);
          setFolder(null);
        },
        onTag: setTag,
      }}
      path={path}
      showArchived={showArchived}
      onRoot={goToRoot}
      onPathFolder={setFolder}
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
              folders={folders}
              tagSuggestions={tags.map((item) => item.name)}
              editing={dialog.mode === "edit" ? dialog.item : null}
              onClose={() => setDialog(null)}
            />
          )}

          {importOpen && <BookmarkImportDialog onClose={() => setImportOpen(false)} />}

          {bookmarkletOpen && (
            <BookmarkletDialog onClose={() => setBookmarkletOpen(false)} />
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
        label={showArchived ? "Archive" : folder ? "Collection" : "Library"}
        title={heading}
        description={
          showArchived
            ? "归档的条目会保留在这里，随时可以恢复。"
            : folder
              ? "这个文件夹里的收藏，按你的节奏整理。"
              : "值得回看的网页，收在一处。"
        }
        count={headingCount}
        unit={headingUnit}
        note={!showArchived && stats.thisWeek > 0 ? `本周 +${stats.thisWeek}` : null}
      />

          <div className="command-deck">
            <div className="command-search">
              <SearchIcon size={20} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜索标题、网址、标签或备注"
                aria-label="搜索收藏"
              />
              <span className="command-hint hidden sm:inline">
                {query.trim() ? `${filtered.length} 条结果` : "输入关键词筛选"}
              </span>
            </div>

            <div className="command-tools">
              <select
                value={sort}
                onChange={(event) => setSort(event.target.value as SortKey)}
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
                    onClick={() => setView(key)}
                    data-active={view === key}
                  >
                    <Icon size={15} />
                  </button>
                ))}
              </div>
              {(visible.length > 0 || filtered.length > 0) && (
                <button
                  type="button"
                  onClick={startSelecting}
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
              onToggleAll={() => toggleAll(visible)}
              folders={folders}
              moving={moving}
              onMove={(id) => void handleMove(id)}
              onDelete={() =>
                setConfirmDelete({
                  ids: [...selected],
                  title: `${selected.size} 条收藏`,
                })
              }
              selectAllLabel="全选当前可见结果"
            />
          )}

          {rootMode ? (
            view === "grid" ? (
              <>
              <FolderBand
                title="文件夹索引"
                folders={foldersHere}
                unfiledCount={unfiledItems.length}
                onSelect={setFolder}
              />
              {foldersHere.length === 0 && unfiledItems.length === 0 && (
                <EmptyState
                  icon={<InboxIcon size={22} />}
                  title="还没有收藏"
                  description="粘贴一个网址，自动读取标题、摘要与封面。"
                  action={{
                    label: "新增第一条",
                    icon: <PlusIcon size={14} />,
                    onClick: () => setDialog({ mode: "create" }),
                  }}
                />
              )}
              </>
            ) : (
              <div className="list-panel enter enter-2 mt-9">
                {renderTreeRows(null, 0)}
                {unfiledItems.length > 0 && (
                  <div>
                    <div className="folder-tree-row border-t border-border pr-3">
                      <button
                        type="button"
                        aria-label={unfiledExpanded ? "收起 未归档" : "展开 未归档"}
                        onClick={() => setUnfiledExpanded((value) => !value)}
                        className={cn(
                          "ml-2 grid size-5 shrink-0 place-items-center text-muted transition-transform",
                          unfiledExpanded && "rotate-90",
                        )}
                      >
                        <ChevronIcon size={10} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setFolder(UNFILED)}
                        className="flex min-w-0 flex-1 items-center gap-2 py-2 text-left"
                      >
                        <InboxIcon size={13} className="shrink-0 text-muted" />
                        <span className="text-[13.5px] text-muted">未归档</span>
                      </button>
                      <span className="shrink-0 font-mono text-[11px] text-muted/70">
                        {unfiledItems.length} 条
                      </span>
                    </div>
                    {unfiledExpanded &&
                      unfiledItems.map((bookmark) => (
                        <div key={bookmark.id} style={{ paddingLeft: 18 }}>
                          <BookmarkRow
                            item={bookmark}
                            archivedView={showArchived}
                            selecting={selecting}
                            selected={selected.has(bookmark.id)}
                            onToggleSelect={toggleSelect}
                            onEdit={() => setDialog({ mode: "edit", item: bookmark })}
                            onArchive={() => handleArchive(bookmark)}
                            onDelete={() =>
                              setConfirmDelete({ ids: [bookmark.id], title: bookmark.title })
                            }
                          />
                        </div>
                      ))}
                  </div>
                )}
                {foldersHere.length === 0 && unfiledItems.length === 0 && (
                  <p className="px-3 py-10 text-center text-[13px] text-muted">
                    还没有文件夹，可在左侧新建。
                  </p>
                )}
              </div>
            )
          ) : (
            <>
              {showFolders && foldersHere.length > 0 && (
                <FolderBand
                  title="子文件夹"
                  folders={foldersHere}
                  onSelect={setFolder}
                />
              )}

              {filtered.length === 0 ? (
                <EmptyState
                  icon={<InboxIcon size={22} />}
                  title={
                    showArchived
                      ? "归档是空的"
                      : query || tag || folder
                        ? "没有匹配的收藏"
                        : "还没有收藏"
                  }
                  description={
                    showArchived
                      ? "归档的条目会保留在这里，随时可以恢复。"
                      : query || tag || folder
                        ? "换个关键词，或清除文件夹与标签筛选。"
                        : "粘贴一个网址，自动读取标题、摘要与封面。"
                  }
                  action={
                    !showArchived && !query && !tag && !folder
                      ? {
                          label: "新增第一条",
                          icon: <PlusIcon size={14} />,
                          onClick: () => setDialog({ mode: "create" }),
                        }
                      : undefined
                  }
                />
              ) : view === "grid" ? (
                <div className="card-grid stagger mt-8">
                  {visible.map((item) => (
                    <BookmarkCard
                      key={item.id}
                      item={item}
                      archivedView={showArchived}
                      selecting={selecting}
                      selected={selected.has(item.id)}
                      onToggleSelect={toggleSelect}
                      onEdit={() => setDialog({ mode: "edit", item })}
                      onArchive={() => handleArchive(item)}
                      onDelete={() => setConfirmDelete({ ids: [item.id], title: item.title })}
                    />
                  ))}
                </div>
              ) : (
                <div className="list-panel enter enter-2 mt-8">
                  {visible.map((item) => (
                    <BookmarkRow
                      key={item.id}
                      item={item}
                      archivedView={showArchived}
                      selecting={selecting}
                      selected={selected.has(item.id)}
                      onToggleSelect={toggleSelect}
                      onEdit={() => setDialog({ mode: "edit", item })}
                      onArchive={() => handleArchive(item)}
                      onDelete={() => setConfirmDelete({ ids: [item.id], title: item.title })}
                    />
                  ))}
                </div>
              )}
            </>
          )}
    </CollectionShell>
  );
}
