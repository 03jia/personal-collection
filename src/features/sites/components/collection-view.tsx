"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArchiveIcon,
  ChevronIcon,
  GridIcon,
  InboxIcon,
  ListIcon,
  LogoutIcon,
  PlusIcon,
  SearchIcon,
  TrashIcon,
} from "@/components/icons";
import { cn } from "@/lib/utils";
import type { Bookmark, Folder, SortKey } from "@/server/db/bookmarks";
import { deleteBookmarksAction, setArchivedAction } from "../actions";
import { logoutAction } from "@/features/auth/actions";
import { BookmarkCard, BookmarkRow } from "./bookmark-card";
import { BookmarkDialog } from "./bookmark-dialog";
import { FolderRail, UNFILED, collectSubtreeIds, folderPathOf } from "./folder-rail";

type Props = {
  email: string;
  bookmarks: Bookmark[];
  archived: Bookmark[];
  folders: Folder[];
  tags: { name: string; count: number }[];
  unfiledCount: number;
  archivedCount: number;
  stats: { total: number; thisWeek: number };
};

const CHIP =
  "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] transition-colors";

export function CollectionView(props: Props) {
  const { email, bookmarks, archived, folders, tags, unfiledCount, archivedCount, stats } = props;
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
  const [confirmDelete, setConfirmDelete] = useState<Bookmark | null>(null);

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

  const showFolders = !showArchived && !query.trim() && !tag && (folder === null || childFolders.length > 0);
  const foldersHere = folder === null ? rootFolders : folder === UNFILED ? [] : childFolders;
  const visible = showFolders && foldersHere.length > 0 ? [] : filtered;

  const heading = showArchived
    ? "归档"
    : folder === UNFILED
      ? "未归档"
      : folder
        ? path[path.length - 1]?.name ?? "收藏"
        : "全部收藏";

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
    const result = await deleteBookmarksAction(ids);
    setConfirmDelete(null);
    setSelected(new Set());
    if (!result.ok) return toast.error(result.message);
    toast.success(ids.length > 1 ? `已删除 ${ids.length} 条` : "已删除");
    router.refresh();
  }

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col border-r border-border bg-surface/60 px-3 py-5 md:flex">
        <div className="flex items-center gap-2.5 px-2">
          <span className="grid size-7 place-items-center rounded-[7px] bg-ink text-[13px] font-semibold text-bg">
            收
          </span>
          <span className="text-[13px] font-medium tracking-wide">收藏夹</span>
        </div>

        <button
          type="button"
          onClick={() => setDialog({ mode: "create" })}
          className="mt-6 flex h-9 items-center justify-center gap-1.5 rounded-control bg-ink text-[13px] font-medium text-bg transition-transform duration-150 hover:-translate-y-px active:translate-y-0"
        >
          <PlusIcon size={13} />
          新增收藏
        </button>

        <nav className="mt-6 space-y-0.5">
          <RailButton
            active={!folder && !showArchived}
            onClick={() => {
              setFolder(null);
              setShowArchived(false);
            }}
            icon={<InboxIcon size={13} />}
            label="全部收藏"
            count={stats.total}
          />
          <RailButton
            active={folder === UNFILED && !showArchived}
            onClick={() => {
              setFolder(UNFILED);
              setShowArchived(false);
            }}
            icon={<ArchiveIcon size={13} />}
            label="未归档"
            count={unfiledCount}
          />
          <RailButton
            active={showArchived}
            onClick={() => {
              setShowArchived(true);
              setFolder(null);
            }}
            icon={<ArchiveIcon size={13} />}
            label="归档"
            count={archivedCount}
          />
        </nav>

        <div className="mt-6 flex items-center justify-between px-2">
          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">文件夹</span>
        </div>
        <div className="rail-scroll mt-2 min-h-0 flex-1 overflow-y-auto">
          <FolderRail
            folders={folders}
            selected={folder}
            onSelect={(id) => {
              setFolder(id);
              setShowArchived(false);
            }}
          />
        </div>

        {tags.length > 0 && (
          <div className="mt-4 border-t border-border pt-4">
            <div className="px-2 font-mono text-[10px] uppercase tracking-[0.16em] text-muted">标签</div>
            <div className="mt-2 flex flex-wrap gap-1 px-1">
              {tags.slice(0, 10).map((item) => (
                <button
                  key={item.name}
                  type="button"
                  onClick={() => setTag(tag === item.name ? null : item.name)}
                  className={cn(
                    CHIP,
                    tag === item.name
                      ? "border-ink bg-ink text-bg"
                      : "border-border text-muted hover:border-ink/30 hover:text-ink",
                  )}
                >
                  {item.name}
                  <span className="font-mono text-[10px] opacity-60">{item.count}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mt-4 flex items-center justify-between border-t border-border px-2 pt-4">
          <span className="min-w-0 truncate text-[11.5px] text-muted" title={email}>
            {email}
          </span>
          <form action={logoutAction}>
            <button
              type="submit"
              aria-label="退出登录"
              data-tip="退出登录"
              className="tip-hint grid size-7 place-items-center rounded-[6px] text-muted transition-colors hover:bg-subtle hover:text-ink"
            >
              <LogoutIcon size={13} />
            </button>
          </form>
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 border-b border-border bg-bg/85 backdrop-blur-md">
          <div className="flex h-14 items-center gap-3 px-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-1.5 text-[12.5px] text-muted">
              <button
                type="button"
                onClick={() => {
                  setFolder(null);
                  setShowArchived(false);
                }}
                className="transition-colors hover:text-ink"
              >
                收藏
              </button>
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
                className="flex h-8 items-center gap-1 rounded-control bg-ink px-2.5 text-[12.5px] font-medium text-bg md:hidden"
              >
                <PlusIcon size={12} />
                新增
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
                {filtered.length} 条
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
              {visible.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelecting((prev) => !prev);
                    setSelected(new Set());
                  }}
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

          {selecting && selected.size > 0 && (
            <div className="mt-4 flex items-center gap-2 rounded-control border border-border bg-surface px-3 py-2">
              <span className="text-[12.5px]">已选 {selected.size} 条</span>
              <button
                type="button"
                onClick={() => handleDelete([...selected])}
                className="ml-auto flex h-7 items-center gap-1 rounded-[6px] bg-accent px-2.5 text-[12px] text-accent-ink"
              >
                <TrashIcon size={11} />
                删除
              </button>
            </div>
          )}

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
                  onDelete={() => setConfirmDelete(item)}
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
                  onDelete={() => setConfirmDelete(item)}
                />
              ))}
            </div>
          )}
        </div>
      </main>

      {dialog && (
        <BookmarkDialog
          folders={folders}
          tagSuggestions={tags.map((item) => item.name)}
          editing={dialog.mode === "edit" ? dialog.item : null}
          onClose={() => setDialog(null)}
        />
      )}

      {confirmDelete && (
        <Confirm
          title="删除收藏"
          message={`「${confirmDelete.title}」将被永久删除，无法恢复。`}
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => handleDelete([confirmDelete.id])}
        />
      )}
    </div>
  );
}

function RailButton({
  active,
  onClick,
  icon,
  label,
  count,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  count: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex h-8 w-full items-center gap-2 rounded-[6px] px-2 text-left text-[12.5px] transition-colors",
        active ? "bg-subtle font-medium text-ink" : "text-muted hover:bg-subtle/60 hover:text-ink",
      )}
    >
      <span className="opacity-70">{icon}</span>
      <span className="flex-1 truncate">{label}</span>
      <span className="font-mono text-[10.5px] opacity-55">{count}</span>
    </button>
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
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onCancel();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/25 px-4 backdrop-blur-[2px]">
      <div className="w-full max-w-[22rem] rounded-card border border-border bg-surface p-5 shadow-float">
        <h3 className="text-[15px] font-semibold">{title}</h3>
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
    </div>
  );
}
