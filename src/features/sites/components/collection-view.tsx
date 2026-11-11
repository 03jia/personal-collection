"use client";

import { useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ChevronIcon,
  FolderIcon,
  GridIcon,
  InboxIcon,
  ListIcon,
  MenuIcon,
  PlusIcon,
  SearchIcon,
  TrashIcon,
} from "@/components/icons";
import { cn } from "@/lib/utils";
import { Modal } from "@/components/modal";
import { collectionKindMeta, type CollectionKind } from "@/lib/kinds";
import type { Bookmark, Folder, SortKey } from "@/server/db/bookmarks";
import { deleteBookmarksAction, moveBookmarksAction, setArchivedAction } from "../actions";
import { BookmarkCard, BookmarkRow } from "./bookmark-card";
import { BookmarkDialog } from "./bookmark-dialog";
import { BookmarkImportDialog } from "./bookmark-import-dialog";
import { CollectionSidebar } from "./collection-sidebar";
import { UNFILED, collectSubtreeIds, folderPathOf, folderRowsInTreeOrder } from "./folder-rail";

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
  const router = useRouter();

  const [query, setQuery] = useState("");
  const [folder, setFolder] = useState<string | null>(null);
  const [tag, setTag] = useState<string | null>(null);
  const [sort, setSort] = useState<SortKey>("recent");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [showArchived, setShowArchived] = useState(false);
  const [dialog, setDialog] = useState<{ mode: "create" } | { mode: "edit"; item: Bookmark } | null>(
    null,
  );
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmDelete, setConfirmDelete] = useState<{ ids: string[]; title: string } | null>(
    null,
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [unfiledExpanded, setUnfiledExpanded] = useState(false);
  const [moving, setMoving] = useState(false);

  const source = showArchived ? archived : bookmarks;
  const folderIds = useMemo(
    () => (folder && folder !== UNFILED ? collectSubtreeIds(folders, folder) : null),
    [folder, folders],
  );
  const path = useMemo(
    () => (folder && folder !== UNFILED ? folderPathOf(folders, folder) : []),
    [folder, folders],
  );
  const childFolders = useMemo(
    () => (folder && folder !== UNFILED ? folders.filter((item) => item.parentId === folder) : []),
    [folder, folders],
  );
  const rootFolders = useMemo(() => folders.filter((item) => item.parentId === null), [folders]);

  useEffect(() => {
    if (folder && folder !== UNFILED && !folders.some((item) => item.id === folder)) setFolder(null);
  }, [folder, folders]);

  useEffect(() => {
    setSelected(new Set());
    setSelecting(false);
  }, [folder, showArchived, query, tag]);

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
  const folderOptions = useMemo(() => folderRowsInTreeOrder(folders), [folders]);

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

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleArchive(item: Bookmark) {
    const result = await setArchivedAction(item.id, !showArchived);
    if (!result.ok) return toast.error(result.message);
    toast.success(showArchived ? "已恢复" : "已归档");
    router.refresh();
  }

  async function handleDelete(ids: string[]) {
    setConfirmDelete(null);
    setSelected(new Set());
    let deleted = 0;
    for (let index = 0; index < ids.length; index += 500) {
      const chunk = ids.slice(index, index + 500);
      const result = await deleteBookmarksAction(chunk);
      if (!result.ok) {
        toast.error(
          deleted > 0
            ? `已删除 ${deleted} 条，后续删除失败：${result.message}`
            : result.message,
        );
        router.refresh();
        return;
      }
      deleted += chunk.length;
    }
    toast.success(deleted > 1 ? `已删除 ${deleted} 条` : "已删除");
    router.refresh();
  }

  async function handleMove(folderId: string | null) {
    if (moving || selected.size === 0) return;
    setMoving(true);
    const ids = [...selected];
    let moved = 0;
    for (let index = 0; index < ids.length; index += 500) {
      const result = await moveBookmarksAction(kind, ids.slice(index, index + 500), folderId);
      if (!result.ok) {
        setMoving(false);
        toast.error(
          moved > 0 ? `已移动 ${moved} 条，后续移动失败：${result.message}` : result.message,
        );
        setSelected(new Set());
        router.refresh();
        return;
      }
      moved += result.moved;
    }
    setMoving(false);
    toast.success(
      folderId
        ? `已移动 ${moved} 条到「${folders.find((item) => item.id === folderId)?.name ?? "文件夹"}」`
        : `已移动 ${moved} 条到未归档`,
    );
    setSelected(new Set());
    router.refresh();
  }

  function toggleExpanded(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(visible.map((item) => item.id)));
  }

  function startSelecting() {
    if (rootMode && view === "grid") {
      setView("list");
      setExpanded(new Set(folders.map((item) => item.id)));
      setUnfiledExpanded(true);
    }
    setSelecting((prev) => !prev);
    setSelected(new Set());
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
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col border-r border-border bg-surface/60 px-3 py-5 md:flex">
        <CollectionSidebar
          kind={kind}
          email={email}
          folders={folders}
          tags={tags}
          folder={folder}
          showArchived={showArchived}
          tag={tag}
          stats={stats}
          unfiledCount={unfiledCount}
          archivedCount={archivedCount}
          onCreate={() => setDialog({ mode: "create" })}
          onImport={kind === "site" ? () => setImportOpen(true) : undefined}
          onFolder={(id) => {
            setFolder(id);
            setShowArchived(false);
          }}
          onArchived={() => {
            setShowArchived(true);
            setFolder(null);
          }}
          onTag={setTag}
        />
      </aside>

      {menuOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button
            type="button"
            aria-label="关闭菜单"
            onClick={() => setMenuOpen(false)}
            className="absolute inset-0 bg-ink/30 backdrop-blur-[2px]"
          />
          <div className="absolute inset-y-0 left-0 flex w-[min(19rem,86vw)] flex-col border-r border-border bg-surface px-3 py-5 shadow-float">
            <CollectionSidebar
              kind={kind}
              email={email}
              folders={folders}
              tags={tags}
              folder={folder}
              showArchived={showArchived}
              tag={tag}
              stats={stats}
              unfiledCount={unfiledCount}
              archivedCount={archivedCount}
              onCreate={() => setDialog({ mode: "create" })}
              onImport={kind === "site" ? () => setImportOpen(true) : undefined}
              onFolder={(id) => {
                setFolder(id);
                setShowArchived(false);
              }}
              onArchived={() => {
                setShowArchived(true);
                setFolder(null);
              }}
              onTag={setTag}
              onNavigate={() => setMenuOpen(false)}
            />
          </div>
        </div>
      )}

      <main className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 border-b border-border bg-bg/85 backdrop-blur-md">
          <div className="flex h-14 items-center gap-3 px-4 sm:px-6">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="打开菜单"
              className="-ml-1 grid size-9 shrink-0 place-items-center rounded-[6px] text-muted transition-colors hover:bg-subtle hover:text-ink md:hidden"
            >
              <MenuIcon size={16} />
            </button>

            <div className="flex min-w-0 items-center gap-1.5 text-[12.5px] text-muted">
              <Link
                href={collectionKindMeta[kind].route}
                className="shrink-0 transition-colors hover:text-ink"
              >
                {collectionKindMeta[kind].label}
              </Link>
              {path.map((item) => (
                <span key={item.id} className="flex min-w-0 items-center gap-1.5">
                  <ChevronIcon size={11} className="opacity-50" />
                  <button
                    type="button"
                    onClick={() => setFolder(item.id)}
                    className="max-w-[9rem] truncate transition-colors hover:text-ink"
                  >
                    {item.name}
                  </button>
                </span>
              ))}
              {showArchived && (
                <span className="flex items-center gap-1.5">
                  <ChevronIcon size={11} className="opacity-50" />
                  归档
                </span>
              )}
            </div>

            <div className="ml-auto flex items-center gap-1.5">
              <div className="relative hidden sm:block">
                <SearchIcon
                  size={13}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted"
                />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="搜索标题、网址、标签"
                  className="h-8 w-[13rem] rounded-control border border-border bg-surface pl-7 pr-2.5 text-[12.5px] outline-none transition-colors placeholder:text-muted/60 focus:border-ink/30 lg:w-[17rem]"
                />
              </div>
              <button
                type="button"
                onClick={() => setDialog({ mode: "create" })}
                aria-label="新增收藏"
                className="grid size-8 place-items-center rounded-control bg-ink text-bg sm:hidden"
              >
                <PlusIcon size={12} />
              </button>
            </div>
          </div>
        </header>

        <div className="px-4 py-7 sm:px-6 lg:px-9">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.025em]">
                {heading}
              </h1>
              <p className="mt-1.5 font-mono text-[11px] text-muted">
                {headingCount} {headingUnit}
                {!showArchived && stats.thisWeek > 0 && ` · 本周新增 ${stats.thisWeek}`}
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              <select
                value={sort}
                onChange={(event) => setSort(event.target.value as SortKey)}
                className="h-8 rounded-control border border-border bg-surface px-2 text-[12px] text-muted outline-none focus:border-ink/30"
              >
                <option value="recent">最新在前</option>
                <option value="oldest">最早在前</option>
                <option value="title">按标题</option>
              </select>
              <div className="flex rounded-control border border-border bg-surface p-0.5">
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
                    className={cn(
                      "grid size-7 place-items-center rounded-[6px] transition-colors",
                      view === key ? "bg-ink text-bg" : "text-muted hover:text-ink",
                    )}
                  >
                    <Icon size={12} />
                  </button>
                ))}
              </div>
              {(visible.length > 0 || filtered.length > 0) && (
                <button
                  type="button"
                  onClick={startSelecting}
                  className={cn(
                    "h-8 rounded-control border px-2.5 text-[12px] transition-colors",
                    selecting
                      ? "border-ink bg-ink text-bg"
                      : "border-border bg-surface text-muted hover:text-ink",
                  )}
                >
                  {selecting ? "取消选择" : "选择"}
                </button>
              )}
            </div>
          </div>

          {selecting && (
            <div className="mt-4 flex flex-wrap items-center gap-2 rounded-control border border-border bg-surface px-3 py-2">
              <label className="flex cursor-pointer items-center gap-1.5 text-[12px] text-muted">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={toggleAll}
                  className="size-3.5 accent-[var(--ink)]"
                />
                全选当前可见结果
              </label>
              <span className="text-[12.5px]">已选 {selected.size} 条</span>
              {selected.size > 0 && (
                <select
                  value=""
                  disabled={moving}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (!value) return;
                    void handleMove(value === UNFILED ? null : value);
                  }}
                  aria-label="移动到文件夹"
                  className="ml-auto h-7 rounded-[6px] border border-border bg-surface px-2 text-[11.5px] text-muted outline-none transition-colors hover:text-ink focus:border-ink/30 disabled:opacity-50"
                >
                  <option value="">{moving ? "移动中…" : "移动到…"}</option>
                  <option value={UNFILED}>未归档</option>
                  {folderOptions.map((option) => (
                    <option key={option.id} value={option.id}>
                      {`${"　".repeat(option.depth)}${option.name}`}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                disabled={selected.size === 0}
                onClick={() =>
                  setConfirmDelete({
                    ids: [...selected],
                    title: `${selected.size} 条收藏`,
                  })
                }
                className={cn(
                  "flex h-7 items-center gap-1 rounded-[6px] bg-accent px-2.5 text-[12px] text-accent-ink",
                  selected.size === 0 && "opacity-40",
                )}
              >
                <TrashIcon size={11} />
                删除
              </button>
            </div>
          )}

          {rootMode ? (
            view === "grid" ? (
              <>
              <div className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {foldersHere.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setFolder(item.id)}
                    className="group flex items-center gap-2.5 rounded-card border border-border bg-surface px-3 py-3 text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-ink/25 hover:shadow-card"
                  >
                    <span className="grid size-8 shrink-0 place-items-center rounded-[7px] bg-subtle text-muted transition-colors group-hover:text-ink">
                      <FolderGlyph />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-medium">{item.name}</span>
                      <span className="font-mono text-[10.5px] text-muted">{item.count} 条</span>
                    </span>
                  </button>
                ))}
                {unfiledItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setFolder(UNFILED)}
                    className="group flex items-center gap-2.5 rounded-card border border-dashed border-border px-3 py-3 text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-ink/25 hover:shadow-card"
                  >
                    <span className="grid size-8 shrink-0 place-items-center rounded-[7px] bg-subtle text-muted transition-colors group-hover:text-ink">
                      <InboxIcon size={14} />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-medium">未归档</span>
                      <span className="font-mono text-[10.5px] text-muted">
                        {unfiledItems.length} 条
                      </span>
                    </span>
                  </button>
                )}
              </div>
              {foldersHere.length === 0 && unfiledItems.length === 0 && (
                <Empty
                  archived={false}
                  filtered={false}
                  onCreate={() => setDialog({ mode: "create" })}
                />
              )}
              </>
            ) : (
              <div className="mt-6 overflow-hidden rounded-card border border-border bg-surface">
                {renderTreeRows(null, 0)}
                {unfiledItems.length > 0 && (
                  <div>
                    <div className="flex h-10 items-center gap-1 border-t border-border pr-3 transition-colors hover:bg-subtle/35">
                      <button
                        type="button"
                        aria-label={unfiledExpanded ? "收起 未归档" : "展开 未归档"}
                        onClick={() => setUnfiledExpanded((value) => !value)}
                        className={cn(
                          "ml-2 grid size-5 shrink-0 place-items-center rounded-[4px] text-muted transition-transform",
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
                        <span className="text-[12.5px] text-muted">未归档</span>
                      </button>
                      <span className="shrink-0 font-mono text-[10.5px] text-muted/70">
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
                  <p className="px-3 py-6 text-center text-[12px] text-muted">
                    还没有文件夹，可在左侧新建。
                  </p>
                )}
              </div>
            )
          ) : (
            <>
              {showFolders && foldersHere.length > 0 && (
            <div className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {foldersHere.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFolder(item.id)}
                  className="group flex items-center gap-2.5 rounded-card border border-border bg-surface px-3 py-3 text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-ink/25 hover:shadow-card"
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded-[7px] bg-subtle text-muted transition-colors group-hover:text-ink">
                    <FolderGlyph />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-medium">{item.name}</span>
                    <span className="font-mono text-[10.5px] text-muted">{item.count} 条</span>
                  </span>
                </button>
              ))}
            </div>
              )}

              {filtered.length === 0 ? (
                <Empty
                  archived={showArchived}
                  filtered={Boolean(query || tag || folder)}
                  onCreate={() => setDialog({ mode: "create" })}
                />
              ) : view === "grid" ? (
                <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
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
                <div className="mt-6 overflow-hidden rounded-card border border-border bg-surface">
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
        </div>
      </main>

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
    </div>
  );
}

function FolderGlyph() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3">
      <path d="M2.2 4.4h4.1l1.2 1.6h6.3v6.2H2.2z" strokeLinejoin="round" />
    </svg>
  );
}

function Empty({
  archived,
  filtered,
  onCreate,
}: {
  archived: boolean;
  filtered: boolean;
  onCreate: () => void;
}) {
  return (
    <div className="mt-10 flex flex-col items-center justify-center rounded-card border border-dashed border-border px-6 py-16 text-center">
      <span className="grid size-11 place-items-center rounded-[10px] bg-subtle text-muted">
        <InboxIcon size={18} />
      </span>
      <p className="mt-4 text-[14px] font-medium">
        {archived ? "归档是空的" : filtered ? "没有匹配的收藏" : "还没有收藏"}
      </p>
      <p className="mt-1.5 max-w-[22rem] text-[12.5px] leading-relaxed text-muted">
        {archived
          ? "归档的条目会保留在这里，随时可以恢复。"
          : filtered
            ? "换个关键词，或清除文件夹与标签筛选。"
            : "粘贴一个网址，自动读取标题、摘要与封面。"}
      </p>
      {!archived && !filtered && (
        <button
          type="button"
          onClick={onCreate}
          className="mt-5 flex h-8 items-center gap-1.5 rounded-control bg-ink px-3 text-[12.5px] font-medium text-bg"
        >
          <PlusIcon size={12} />
          新增第一条
        </button>
      )}
    </div>
  );
}

export function Confirm({
  title,
  message,
  onCancel,
  onConfirm,
}: {
  title: string;
  message: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const titleId = useId();

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onCancel();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    <Modal
      labelledBy={titleId}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-ink/25 px-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-[22rem] rounded-card border border-border bg-surface p-5 shadow-float">
        <h3 id={titleId} className="text-[15px] font-semibold">
          {title}
        </h3>
        <p className="mt-2 text-[12.5px] leading-relaxed text-muted">{message}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="h-8 rounded-control border border-border px-3 text-[12.5px] text-muted transition-colors hover:text-ink"
          >
            取消
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="h-8 rounded-control bg-accent px-3 text-[12.5px] font-medium text-accent-ink"
          >
            删除
          </button>
        </div>
      </div>
    </Modal>
  );
}
