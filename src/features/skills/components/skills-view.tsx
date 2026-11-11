"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArchiveIcon,
  ArrowUpRightIcon,
  ChevronIcon,
  CopyIcon,
  FolderIcon,
  InboxIcon,
  MenuIcon,
  RefreshIcon,
  SearchIcon,
  SparklesIcon,
  TrashIcon,
} from "@/components/icons";
import { cn } from "@/lib/utils";
import { formatCount, formatRelativeTime } from "@/lib/format";
import { collectionKindMeta, parseSkillMeta } from "@/lib/kinds";
import type { Bookmark, Folder } from "@/server/db/bookmarks";
import {
  deleteBookmarksAction,
  moveBookmarksAction,
  setArchivedAction,
} from "@/features/sites/actions";
import { CollectionSidebar } from "@/features/sites/components/collection-sidebar";
import { Confirm } from "@/features/sites/components/collection-view";
import {
  UNFILED,
  collectSubtreeIds,
  folderPathOf,
  folderRowsInTreeOrder,
} from "@/features/sites/components/folder-rail";
import {
  loadSkillDetailAction,
  refreshSkillAction,
  refreshSkillsAction,
} from "../actions";
import type { SkillSearchResult } from "../skills";
import { SkillDiscovery } from "./skill-discovery";
import { SkillDrawer, type SkillDetailData } from "./skill-drawer";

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

type TabKey = "discover" | "library";
type SortKey = "updated" | "created" | "installs" | "title";
type DrawerState = {
  detail: SkillDetailData;
  existing: { id: string; folderId: string | null; tags: string[]; note: string | null } | null;
};

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "updated", label: "最近更新" },
  { value: "created", label: "最近添加" },
  { value: "installs", label: "安装量" },
  { value: "title", label: "名称" },
];

const CHIP =
  "inline-flex h-7 items-center gap-1 rounded-full border px-2 text-[10.5px] transition-colors";

function externalKey(item: Bookmark): string | null {
  if (item.externalId) return item.externalId;
  const meta = parseSkillMeta(item.meta);
  return meta ? `${meta.source}/${meta.skillId}` : null;
}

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
  const { email, bookmarks, archived, folders, tags, unfiledCount, archivedCount, stats } = props;
  const router = useRouter();

  const [tab, setTab] = useState<TabKey>(bookmarks.length > 0 ? "library" : "discover");
  const [query, setQuery] = useState("");
  const [folder, setFolder] = useState<string | null>(null);
  const [tag, setTag] = useState<string | null>(null);
  const [sort, setSort] = useState<SortKey>("updated");
  const [showArchived, setShowArchived] = useState(false);
  const [onlyPartial, setOnlyPartial] = useState(false);
  const [drawer, setDrawer] = useState<DrawerState | null>(null);
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  const [batchRefreshing, setBatchRefreshing] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmDelete, setConfirmDelete] = useState<{ ids: string[]; title: string } | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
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
  const savedIds = useMemo(
    () => new Set(bookmarks.map(externalKey).filter((key): key is string => Boolean(key))),
    [bookmarks],
  );

  useEffect(() => {
    if (folder && folder !== UNFILED && !folders.some((item) => item.id === folder)) setFolder(null);
  }, [folder, folders]);

  useEffect(() => {
    setSelected(new Set());
    setSelecting(false);
  }, [folder, showArchived, query, tag, tab]);

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    const list = source.filter((item) => {
      if (folder === UNFILED) {
        if (item.folderId) return false;
      } else if (folderIds && !(item.folderId && folderIds.has(item.folderId))) {
        return false;
      }
      if (tag && !item.tags.includes(tag)) return false;
      if (onlyPartial) {
        const meta = parseSkillMeta(item.meta);
        if (meta && !meta.partial) return false;
      }
      if (keyword) {
        const meta = parseSkillMeta(item.meta);
        const haystack = [
          item.title,
          item.summary,
          item.note,
          meta?.source,
          meta?.skillId,
          ...item.tags,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(keyword)) return false;
      }
      return true;
    });

    switch (sort) {
      case "created":
        return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      case "installs":
        return list.sort(
          (a, b) =>
            (parseSkillMeta(b.meta)?.installs ?? -1) - (parseSkillMeta(a.meta)?.installs ?? -1),
        );
      case "title":
        return list.sort((a, b) => a.title.localeCompare(b.title, "zh-Hans-CN"));
      default:
        return list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    }
  }, [source, folder, folderIds, tag, query, onlyPartial, sort]);

  const hasPartial = useMemo(
    () =>
      source.some((item) => {
        const meta = parseSkillMeta(item.meta);
        return !meta || meta.partial === true;
      }),
    [source],
  );

  const showFolders = !showArchived && !query.trim() && !tag && childFolders.length > 0;
  const visible =
    showFolders && folder ? filtered.filter((item) => item.folderId === folder) : filtered;
  const allSelected = visible.length > 0 && visible.every((item) => selected.has(item.id));
  const folderOptions = useMemo(() => folderRowsInTreeOrder(folders), [folders]);

  const heading = showArchived
    ? "归档"
    : folder === UNFILED
      ? "未归档"
      : folder
        ? path[path.length - 1]?.name ?? "Skills"
        : "全部 Skills";

  function resetFilters() {
    setQuery("");
    setFolder(null);
    setTag(null);
    setOnlyPartial(false);
  }

  function folderNameOf(item: Bookmark): string {
    return folders.find((entry) => entry.id === item.folderId)?.name ?? "未归档";
  }

  async function handleOpenSearch(result: SkillSearchResult) {
    const key = `${result.source}/${result.skillId}`;
    setLoadingKey(key);
    const response = await loadSkillDetailAction(result.source, result.skillId);
    setLoadingKey(null);

    const existingItem = [...bookmarks, ...archived].find((item) => externalKey(item) === key);
    const existing = existingItem
      ? {
          id: existingItem.id,
          folderId: existingItem.folderId,
          tags: existingItem.tags,
          note: existingItem.note,
        }
      : null;

    if (!response.ok) {
      toast.error(response.message);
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
    await navigator.clipboard.writeText(command);
    toast.success("安装命令已复制");
  }

  async function handleRefresh(item: Bookmark) {
    setRefreshingId(item.id);
    const result = await refreshSkillAction(item.id);
    setRefreshingId(null);
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    toast.success("元数据已刷新");
    router.refresh();
  }

  async function handleArchive(item: Bookmark) {
    const result = await setArchivedAction(item.id, !showArchived);
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    toast.success(showArchived ? "已恢复" : "已归档");
    router.refresh();
  }

  async function handleRefreshAll() {
    if (batchRefreshing || filtered.length === 0) return;
    setBatchRefreshing(true);
    const result = await refreshSkillsAction(filtered.map((item) => item.id));
    setBatchRefreshing(false);
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    if (result.updated === 0) {
      toast.error(`刷新失败，${result.failed} 个条目未更新`);
      return;
    }
    toast.success(
      result.failed > 0
        ? `已刷新 ${result.updated} 个，${result.failed} 个失败`
        : `已刷新 ${result.updated} 个 Skills`,
    );
    router.refresh();
  }

  async function handleDelete(ids: string[]) {
    setConfirmDelete(null);
    setSelected(new Set());
    setSelecting(false);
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

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleMove(folderId: string | null) {
    if (moving || selected.size === 0) return;
    setMoving(true);
    const ids = [...selected];
    let moved = 0;
    for (let index = 0; index < ids.length; index += 500) {
      const result = await moveBookmarksAction("skill", ids.slice(index, index + 500), folderId);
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

  function openDiscover() {
    setTab("discover");
    setMenuOpen(false);
  }

  function renderSidebar() {
    return (
      <CollectionSidebar
        kind="skill"
        email={email}
        folders={folders}
        tags={tags}
        folder={folder}
        showArchived={showArchived}
        tag={tag}
        stats={stats}
        unfiledCount={unfiledCount}
        archivedCount={archivedCount}
        actionLabel="搜索 Skills"
        onCreate={openDiscover}
        onFolder={(id) => {
          setFolder(id);
          setShowArchived(false);
          setTab("library");
        }}
        onArchived={() => {
          setShowArchived(true);
          setFolder(null);
          setTab("library");
        }}
        onTag={setTag}
        onNavigate={() => setMenuOpen(false)}
      />
    );
  }

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col border-r border-border bg-surface/60 px-3 py-5 md:flex">
        {renderSidebar()}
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
            {renderSidebar()}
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
                href={collectionKindMeta.skill.route}
                className="shrink-0 transition-colors hover:text-ink"
              >
                {collectionKindMeta.skill.label}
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
              <button
                type="button"
                onClick={openDiscover}
                className="flex h-8 items-center gap-1.5 rounded-control bg-ink px-2.5 text-[12px] font-medium text-bg transition-transform hover:-translate-y-px active:translate-y-0"
              >
                <SparklesIcon size={12} />
                搜索 Skills
              </button>
            </div>
          </div>
        </header>

        <div className="px-4 py-7 sm:px-6 lg:px-9">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.025em]">
                {tab === "discover" ? "发现 Skills" : heading}
              </h1>
              <p className="mt-1.5 font-mono text-[11px] text-muted">
                {tab === "discover"
                  ? "搜索 skills.sh，保存快照到自己的收藏"
                  : `${filtered.length} 条${
                      !showArchived && stats.thisWeek > 0 ? ` · 本周新增 ${stats.thisWeek}` : ""
                    }`}
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Skills 视图"
              className="inline-flex items-center gap-0.5 rounded-control border border-border bg-surface p-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={tab === "discover"}
                onClick={() => setTab("discover")}
                className={cn(
                  "h-7 rounded-[6px] px-3 text-[12px] transition-colors",
                  tab === "discover" ? "bg-subtle font-medium text-ink" : "text-muted hover:text-ink",
                )}
              >
                搜索 Skills
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "library"}
                onClick={() => setTab("library")}
                className={cn(
                  "flex h-7 items-center rounded-[6px] px-3 text-[12px] transition-colors",
                  tab === "library" ? "bg-subtle font-medium text-ink" : "text-muted hover:text-ink",
                )}
              >
                我的 Skills
                <span className="ml-1.5 font-mono text-[10px] tabular-nums opacity-60">
                  {bookmarks.length}
                </span>
              </button>
            </div>
          </div>

          {tab === "discover" ? (
            <div className="mt-6">
              <SkillDiscovery savedIds={savedIds} loadingKey={loadingKey} onOpen={handleOpenSearch} />
            </div>
          ) : (
            <>
              <div className="mt-5 flex flex-wrap items-center gap-2">
                <div className="relative min-w-[180px] flex-1">
                  <SearchIcon
                    size={13}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted/70"
                  />
                  <input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="搜索名称、来源、标签或备注"
                    aria-label="搜索我的 Skills"
                    className="h-8 w-full rounded-control border border-border bg-surface pl-8 pr-3 text-[12.5px] outline-none transition-colors placeholder:text-muted/60 focus:border-ink/30"
                  />
                </div>

                {(query || folder || tag || onlyPartial) && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="text-[11px] text-muted underline-offset-2 transition-colors hover:text-ink hover:underline"
                  >
                    清除筛选
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleRefreshAll}
                  disabled={batchRefreshing || filtered.length === 0}
                  className="flex h-8 shrink-0 items-center gap-1.5 rounded-control border border-border bg-surface px-2.5 text-[11px] text-muted transition-colors hover:border-ink/30 hover:text-ink disabled:opacity-50"
                >
                  <RefreshIcon size={11} />
                  {batchRefreshing ? "刷新中…" : "刷新全部"}
                </button>

                <select
                  value={sort}
                  onChange={(event) => setSort(event.target.value as SortKey)}
                  aria-label="排序方式"
                  className="h-8 shrink-0 rounded-control border border-border bg-surface px-2 text-[11.5px] text-muted outline-none transition-colors hover:text-ink focus:border-ink/30"
                >
                  {SORT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>

                {filtered.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelecting((prev) => !prev);
                      setSelected(new Set());
                    }}
                    className={cn(
                      "h-8 shrink-0 rounded-control border px-2.5 text-[11.5px] transition-colors",
                      selecting
                        ? "border-ink bg-ink text-bg"
                        : "border-border bg-surface text-muted hover:text-ink",
                    )}
                  >
                    {selecting ? "取消选择" : "选择"}
                  </button>
                )}
              </div>

              {(tags.length > 0 || hasPartial) && (
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  {tags.map((item) => (
                    <button
                      key={item.name}
                      type="button"
                      onClick={() => setTag(tag === item.name ? null : item.name)}
                      className={cn(
                        CHIP,
                        tag === item.name
                          ? "border-ink bg-ink text-bg"
                          : "border-border bg-surface text-muted hover:border-ink/30 hover:text-ink",
                      )}
                    >
                      #{item.name}
                      <span className="font-mono text-[10px] tabular-nums opacity-50">
                        {item.count}
                      </span>
                    </button>
                  ))}
                  {hasPartial && (
                    <button
                      type="button"
                      onClick={() => setOnlyPartial((value) => !value)}
                      className={cn(
                        CHIP,
                        onlyPartial
                          ? "border-accent/40 bg-accent/10 text-accent"
                          : "border-border bg-surface text-muted hover:border-ink/30 hover:text-ink",
                      )}
                    >
                      只看信息不完整
                    </button>
                  )}
                </div>
              )}

              {selecting && (
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-control border border-border bg-surface px-3 py-2">
                  <label className="flex cursor-pointer items-center gap-1.5 text-[12px] text-muted">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={() =>
                        setSelected(
                          allSelected ? new Set() : new Set(visible.map((item) => item.id)),
                        )
                      }
                      className="size-3.5 accent-[var(--ink)]"
                    />
                    全选当前结果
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
                        title: `${selected.size} 个 Skills`,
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

              {!showArchived && !query.trim() && !tag && childFolders.length > 0 && (
                <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                  {childFolders.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setFolder(item.id)}
                      className="group flex items-center gap-2.5 rounded-card border border-border bg-surface px-3 py-3 text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-ink/25 hover:shadow-card"
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-[7px] bg-subtle text-muted transition-colors group-hover:text-ink">
                        <FolderIcon size={14} />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] font-medium">{item.name}</span>
                        <span className="font-mono text-[10.5px] text-muted">{item.count} 条</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {visible.length === 0 && !showFolders ? (
                <div className="mt-6 flex flex-col items-center justify-center rounded-card border border-dashed border-border px-6 py-16 text-center">
                  <span className="grid size-11 place-items-center rounded-[10px] bg-subtle text-muted">
                    <SparklesIcon size={18} />
                  </span>
                  <p className="mt-4 text-[14px] font-medium">
                    {showArchived
                      ? "归档是空的"
                      : source.length === 0
                        ? "我的 Skills 还是空的"
                        : "没有匹配的 Skills"}
                  </p>
                  <p className="mt-1.5 max-w-[22rem] text-[12.5px] leading-relaxed text-muted">
                    {showArchived
                      ? "归档的 Skills 会保留在这里，随时可以恢复。"
                      : source.length === 0
                        ? "切换到「搜索 Skills」，找到技能后打开详情保存，就能在这里按文件夹和标签管理。"
                        : "换个关键词，或清除文件夹、标签与信息完整性筛选。"}
                  </p>
                  {!showArchived && source.length === 0 && (
                    <button
                      type="button"
                      onClick={() => setTab("discover")}
                      className="mt-5 flex h-8 items-center gap-1.5 rounded-control bg-ink px-3 text-[12.5px] font-medium text-bg"
                    >
                      <SparklesIcon size={12} />
                      去搜索技能
                    </button>
                  )}
                </div>
              ) : visible.length > 0 ? (
                <div className="mt-4 overflow-hidden rounded-card border border-border bg-surface">
                  <div className="hidden grid-cols-[minmax(0,1fr)_96px_110px_96px_150px] gap-3 border-b border-border px-3 py-2 font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted/70 md:grid">
                    <span>Skill</span>
                    <span>Installs</span>
                    <span>文件夹</span>
                    <span>更新</span>
                    <span className="text-right">操作</span>
                  </div>

                  {visible.map((item) => {
                    const detail = detailFromItem(item);
                    return (
                      <div
                        key={item.id}
                        className="group grid min-h-[62px] grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border/70 px-3 py-2.5 transition-colors last:border-b-0 hover:bg-subtle/35 md:grid-cols-[minmax(0,1fr)_96px_110px_96px_150px] md:py-0"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          {selecting && (
                            <input
                              type="checkbox"
                              checked={selected.has(item.id)}
                              onChange={() => toggleSelect(item.id)}
                              aria-label={`选择 ${item.title}`}
                              className="size-3.5 shrink-0 accent-[var(--ink)]"
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => handleOpenItem(item)}
                            className="min-w-0 text-left"
                          >
                            <span className="flex items-center gap-1.5">
                              <span className="truncate text-[13px] font-medium">{item.title}</span>
                              {detail?.partial && (
                                <span className="shrink-0 rounded-full border border-accent/30 bg-accent/10 px-1.5 py-0.5 text-[9px] text-accent">
                                  信息不完整
                                </span>
                              )}
                            </span>
                            <span className="mt-0.5 block truncate font-mono text-[10.5px] text-muted">
                              {detail?.source ?? "—"}
                              {item.tags.length > 0 ? ` · ${item.tags.join(" / ")}` : ""}
                            </span>
                          </button>
                        </div>

                        <span className="hidden font-mono text-[11px] tabular-nums text-muted md:block">
                          {detail?.installs != null ? formatCount(detail.installs) : "—"}
                          {detail?.stars ? ` · ${detail.stars}` : ""}
                        </span>

                        <span className="hidden truncate text-[11.5px] text-muted md:block">
                          {folderNameOf(item)}
                        </span>

                        <span className="hidden text-[11px] text-muted/80 md:block">
                          {formatRelativeTime(item.updatedAt)}
                        </span>

                        <div className="flex items-center justify-end gap-0.5">
                          <button
                            type="button"
                            aria-label="复制安装命令"
                            data-tip="复制安装命令"
                            onClick={() => handleCopy(item)}
                            className="tip-hint tip-top grid size-6 place-items-center rounded-[5px] text-muted transition-colors hover:bg-subtle hover:text-ink"
                          >
                            <CopyIcon size={11} />
                          </button>
                          {detail?.repository && (
                            <a
                              href={detail.repository}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label="打开仓库"
                              data-tip="打开仓库"
                              className="tip-hint tip-top grid size-6 place-items-center rounded-[5px] text-muted transition-colors hover:bg-subtle hover:text-ink"
                            >
                              <ArrowUpRightIcon size={11} />
                            </a>
                          )}
                          <button
                            type="button"
                            aria-label="刷新元数据"
                            data-tip="刷新元数据"
                            disabled={refreshingId === item.id}
                            onClick={() => handleRefresh(item)}
                            className="tip-hint tip-top grid size-6 place-items-center rounded-[5px] text-muted transition-colors hover:bg-subtle hover:text-ink disabled:opacity-50"
                          >
                            <RefreshIcon size={11} />
                          </button>
                          <button
                            type="button"
                            aria-label={showArchived ? "恢复" : "归档"}
                            data-tip={showArchived ? "恢复" : "归档"}
                            onClick={() => handleArchive(item)}
                            className="tip-hint tip-top grid size-6 place-items-center rounded-[5px] text-muted transition-colors hover:bg-subtle hover:text-ink"
                          >
                            {showArchived ? <InboxIcon size={11} /> : <ArchiveIcon size={11} />}
                          </button>
                          <button
                            type="button"
                            aria-label="查看详情"
                            data-tip="查看详情"
                            onClick={() => handleOpenItem(item)}
                            className="tip-hint tip-top h-6 rounded-[5px] px-1.5 text-[10.5px] text-muted transition-colors hover:bg-subtle hover:text-ink"
                          >
                            详情
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </>
          )}
        </div>
      </main>

      {drawer && (
        <SkillDrawer
          detail={drawer.detail}
          folders={folders}
          suggestions={tags.map((item) => item.name)}
          existing={drawer.existing}
          onClose={() => setDrawer(null)}
          onSaved={() => setTab("library")}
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
    </div>
  );
}
