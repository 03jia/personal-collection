"use client";

import { useEffect, useMemo, useState } from "react";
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
import { Topbar } from "@/components/topbar";
import { cn } from "@/lib/utils";
import { formatCount, formatRelativeTime } from "@/lib/format";
import { parseSkillMeta } from "@/lib/kinds";
import type { Bookmark, Folder } from "@/server/db/bookmarks";
import {
  deleteBookmarksAction,
  moveBookmarksAction,
  setArchivedAction,
} from "@/features/sites/actions";
import { CollectionSidebar } from "@/features/sites/components/collection-sidebar";
import { Confirm } from "@/features/sites/components/collection-view";
import { FolderPicker } from "@/features/sites/components/folder-picker";
import {
  UNFILED,
  collectSubtreeIds,
  folderPathOf,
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
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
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

  function goToRoot() {
    setTab("library");
    setFolder(null);
    setShowArchived(false);
    setTag(null);
    setQuery("");
    setOnlyPartial(false);
    setSelected(new Set());
    setSelecting(false);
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

  function renderSidebar(collapsed?: boolean) {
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
        collapsed={collapsed}
        onToggleCollapsed={
          collapsed === undefined ? undefined : () => setSidebarCollapsed((current) => !current)
        }
      />
    );
  }

  return (
    <div className="app-bg flex min-h-screen" data-sidebar={sidebarCollapsed ? "collapsed" : "open"}>
      <aside
        className={cn(
          "app-sidebar sticky top-0 hidden h-screen shrink-0 flex-col md:flex",
          sidebarCollapsed && "is-collapsed",
        )}
      >
        {renderSidebar(sidebarCollapsed)}
      </aside>

      {menuOpen && (
        <div className="fade-in fixed inset-0 z-50 md:hidden">
          <button
            type="button"
            aria-label="关闭菜单"
            onClick={() => setMenuOpen(false)}
            className="absolute inset-0 bg-ink/35 backdrop-blur-sm"
          />
          <div className="menu-in absolute inset-y-0 left-0 flex w-[min(20rem,88vw)] flex-col border-r border-border bg-surface px-5 py-6 shadow-float">
            {renderSidebar()}
          </div>
        </div>
      )}

      <main className="min-w-0 flex-1">
        <Topbar>
          <div className="topbar-inner">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="打开菜单"
              className="icon-button -ml-1.5 md:hidden"
            >
              <MenuIcon size={18} />
            </button>

            <div className="breadcrumb">
              <button
                type="button"
                onClick={goToRoot}
                className="shrink-0"
              >
                全部收藏
              </button>
              {path.map((item) => (
                <span key={item.id} className="flex min-w-0 items-center gap-1.5">
                  <ChevronIcon size={11} className="shrink-0 opacity-45" />
                  <button
                    type="button"
                    onClick={() => setFolder(item.id)}
                    className="max-w-[10rem] truncate"
                  >
                    {item.name}
                  </button>
                </span>
              ))}
              {showArchived && (
                <span className="flex items-center gap-1.5">
                  <ChevronIcon size={11} className="shrink-0 opacity-45" />
                  归档
                </span>
              )}
            </div>

            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                onClick={openDiscover}
                className="btn btn-primary btn-sm sm:h-10 sm:px-4 sm:text-[13.5px]"
              >
                <SparklesIcon size={14} />
                搜索 Skills
              </button>
            </div>
          </div>
        </Topbar>

        <div className="page-content">
          <section className="masthead">
            <div>
              <p className="section-label">
                {tab === "discover" ? "Discover" : showArchived ? "Archive" : "Skills"}
              </p>
              <h1 className="page-title mt-3">{tab === "discover" ? "发现 Skills" : heading}</h1>
              <p className="page-description">
                {tab === "discover"
                  ? "搜索 skills.sh，把安装命令、仓库和 SKILL.md 快照收进自己的库。"
                  : showArchived
                    ? "归档的 Skills 会保留在这里，随时可以恢复。"
                    : "按文件夹、标签和更新时间整理你的技能库。"}
              </p>
            </div>

            <div className="stat-block">
              <span className="stat-number">
                {tab === "discover" ? "100" : filtered.length}
              </span>
              <span className="stat-unit">
                {tab === "discover" ? "条上限" : "条"}
                {tab === "library" && !showArchived && stats.thisWeek > 0 && (
                  <>
                    <br />
                    本周 +{stats.thisWeek}
                  </>
                )}
              </span>
            </div>
          </section>

          <div className="skill-switcher">
            <div role="tablist" aria-label="Skills 视图" className="skill-tabs">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "discover"}
                onClick={() => setTab("discover")}
                data-active={tab === "discover"}
                className="skill-tab"
              >
                <SparklesIcon size={14} />
                搜索 Skills
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "library"}
                onClick={() => setTab("library")}
                data-active={tab === "library"}
                className="skill-tab"
              >
                <InboxIcon size={14} />
                我的 Skills
                <span className="skill-tab-count">
                  {bookmarks.length}
                </span>
              </button>
            </div>
            <p className="skill-switcher-meta">
              {tab === "discover" ? "skills.sh" : `${folders.length} folders`}
            </p>
          </div>

          {tab === "discover" ? (
            <SkillDiscovery savedIds={savedIds} loadingKey={loadingKey} onOpen={handleOpenSearch} />
          ) : (
            <>
              <div className="command-deck">
                <div className="command-search">
                  <SearchIcon size={20} />
                  <input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="搜索名称、来源、标签或备注"
                    aria-label="搜索我的 Skills"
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
                    {SORT_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={handleRefreshAll}
                    disabled={batchRefreshing || filtered.length === 0}
                    className="btn btn-secondary btn-sm"
                  >
                    <RefreshIcon size={13} />
                    {batchRefreshing ? "刷新中…" : "刷新全部"}
                  </button>

                  {(query || folder || tag || onlyPartial) && (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="btn btn-ghost btn-sm"
                    >
                      清除筛选
                    </button>
                  )}

                  {filtered.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelecting((prev) => !prev);
                        setSelected(new Set());
                      }}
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

              {(tags.length > 0 || hasPartial) && (
                <div className="enter enter-2 mt-4 flex flex-wrap items-center gap-2">
                  {tags.map((item) => (
                    <button
                      key={item.name}
                      type="button"
                      onClick={() => setTag(tag === item.name ? null : item.name)}
                      className={cn("chip", tag === item.name && "chip-active")}
                    >
                      #{item.name}
                      <span className="font-mono text-[10px] tabular-nums opacity-55">
                        {item.count}
                      </span>
                    </button>
                  ))}
                  {hasPartial && (
                    <button
                      type="button"
                      onClick={() => setOnlyPartial((value) => !value)}
                      className={cn(
                        "chip",
                        onlyPartial
                          ? "border-accent/45 bg-accent/10 text-accent"
                          : "text-muted",
                      )}
                    >
                      只看信息不完整
                    </button>
                  )}
                </div>
              )}

              {selecting && (
                <div className="selection-bar fade-in">
                  <label className="flex cursor-pointer items-center gap-2 text-[13px] text-muted">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={() =>
                        setSelected(
                          allSelected ? new Set() : new Set(visible.map((item) => item.id)),
                        )
                      }
                      className="size-4 accent-[var(--ink)]"
                    />
                    全选当前结果
                  </label>
                  <span className="font-mono text-[12px] tabular-nums text-muted">
                    已选 {selected.size} 条
                  </span>
                  {selected.size > 0 && (
                    <div className="ml-auto w-[12rem]">
                      <FolderPicker
                        folders={folders}
                        onChange={(id) => void handleMove(id)}
                        disabled={moving}
                        placeholder={moving ? "移动中…" : "移动到…"}
                        ariaLabel="移动到文件夹"
                        triggerClassName="h-7 text-[11.5px]"
                      />
                    </div>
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
                    className={cn("btn btn-sm btn-danger", selected.size === 0 && "opacity-40")}
                  >
                    <TrashIcon size={13} />
                    删除
                  </button>
                </div>
              )}

              {!showArchived && !query.trim() && !tag && childFolders.length > 0 && (
                <div className="folder-band">
                  <div className="folder-band-head">
                    <h2 className="section-label">子文件夹</h2>
                    <span className="folder-band-count">{childFolders.length}</span>
                  </div>
                  <div className="folder-grid stagger">
                    {childFolders.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setFolder(item.id)}
                        className="folder-tile group"
                      >
                        <span className="folder-plate">
                          <FolderIcon size={17} />
                        </span>
                        <span className="min-w-0">
                          <span className="folder-name">{item.name}</span>
                          <span className="folder-meta mt-1">
                            <span className="folder-count">{item.count} 条</span>
                          </span>
                        </span>
                        <span className="folder-arrow">
                          <ChevronIcon size={13} />
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {visible.length === 0 && !showFolders ? (
                <div className="empty-state enter enter-2 mt-8">
                  <span className="empty-plate">
                    <SparklesIcon size={22} />
                  </span>
                  <p className="mt-5 text-[17px] font-medium tracking-[-0.01em]">
                    {showArchived
                      ? "归档是空的"
                      : source.length === 0
                        ? "我的 Skills 还是空的"
                        : "没有匹配的 Skills"}
                  </p>
                  <p className="mt-2 max-w-[24rem] text-[13.5px] leading-relaxed text-muted">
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
                      className="btn btn-primary mt-6"
                    >
                      <SparklesIcon size={14} />
                      去搜索技能
                    </button>
                  )}
                </div>
              ) : visible.length > 0 ? (
                <div className="skill-table enter enter-2 mt-7">
                  <div className="skill-head">
                    <span>Skill</span>
                    <span>Installs</span>
                    <span className="skill-col-folder">文件夹</span>
                    <span>更新</span>
                    <span className="text-right">操作</span>
                  </div>

                  {visible.map((item) => {
                    const detail = detailFromItem(item);
                    return (
                      <div
                        key={item.id}
                        className="skill-row group"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          {selecting && (
                            <input
                              type="checkbox"
                              checked={selected.has(item.id)}
                              onChange={() => toggleSelect(item.id)}
                              aria-label={`选择 ${item.title}`}
                              className="size-4 shrink-0 accent-[var(--ink)]"
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => handleOpenItem(item)}
                            className="min-w-0 text-left"
                          >
                            <span className="flex items-center gap-2">
                              <span className="truncate text-[15px] font-medium tracking-[-0.01em]">
                                {item.title}
                              </span>
                              {detail?.partial && (
                                <span className="shrink-0 rounded-full border border-accent/30 bg-accent/10 px-2 py-0.5 text-[10px] text-accent">
                                  信息不完整
                                </span>
                              )}
                            </span>
                            <span className="mt-1 block truncate font-mono text-[11px] text-muted">
                              {detail?.source ?? "—"}
                              {item.tags.length > 0 ? ` · ${item.tags.join(" / ")}` : ""}
                            </span>
                          </button>
                        </div>

                        <span className="hidden font-mono text-[11.5px] tabular-nums text-muted md:block">
                          {detail?.installs != null ? formatCount(detail.installs) : "—"}
                          {detail?.stars ? ` · ${detail.stars}` : ""}
                        </span>

                        <span className="skill-col-folder truncate text-[12.5px] text-muted">
                          {folderNameOf(item)}
                        </span>

                        <span className="hidden text-[12px] text-muted/80 md:block">
                          {formatRelativeTime(item.updatedAt)}
                        </span>

                        <div className="flex items-center justify-end gap-0.5">
                          <button
                            type="button"
                            aria-label="复制安装命令"
                            data-tip="复制安装命令"
                            onClick={() => handleCopy(item)}
                            className="tip-hint tip-top icon-button icon-button-sm"
                          >
                            <CopyIcon size={14} />
                          </button>
                          {detail?.repository && (
                            <a
                              href={detail.repository}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label="打开仓库"
                              data-tip="打开仓库"
                              className="tip-hint tip-top icon-button icon-button-sm"
                            >
                              <ArrowUpRightIcon size={14} />
                            </a>
                          )}
                          <button
                            type="button"
                            aria-label="刷新元数据"
                            data-tip="刷新元数据"
                            disabled={refreshingId === item.id}
                            onClick={() => handleRefresh(item)}
                            className="tip-hint tip-top icon-button icon-button-sm disabled:opacity-50"
                          >
                            <RefreshIcon size={14} />
                          </button>
                          <button
                            type="button"
                            aria-label={showArchived ? "恢复" : "归档"}
                            data-tip={showArchived ? "恢复" : "归档"}
                            onClick={() => handleArchive(item)}
                            className="tip-hint tip-top icon-button icon-button-sm"
                          >
                            {showArchived ? <InboxIcon size={14} /> : <ArchiveIcon size={14} />}
                          </button>
                          <button
                            type="button"
                            aria-label="查看详情"
                            data-tip="查看详情"
                            onClick={() => handleOpenItem(item)}
                            className="tip-hint tip-top btn btn-ghost btn-sm ml-1"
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
