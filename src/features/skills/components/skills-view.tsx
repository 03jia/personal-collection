"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArchiveIcon,
  ArrowUpRightIcon,
  CopyIcon,
  InboxIcon,
  RefreshIcon,
  SearchIcon,
  SparklesIcon,
} from "@/components/icons";
import { cn } from "@/lib/utils";
import { formatCount, formatRelativeTime } from "@/lib/format";
import { parseSkillMeta } from "@/lib/kinds";
import type { Bookmark, Folder } from "@/server/db/bookmarks";
import { Confirm } from "@/components/confirm";
import {
  CollectionMasthead,
  EmptyState,
  FolderBand,
  SelectionBar,
} from "@/features/sites/components/collection-parts";
import { CollectionShell } from "@/features/sites/components/collection-shell";
import { UNFILED } from "@/features/sites/components/folder-rail";
import {
  useBookmarkSelection,
  useFolderNavigation,
} from "@/features/sites/components/use-collection";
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
  const [tag, setTag] = useState<string | null>(null);
  const [sort, setSort] = useState<SortKey>("updated");
  const [showArchived, setShowArchived] = useState(false);
  const [onlyPartial, setOnlyPartial] = useState(false);
  const [drawer, setDrawer] = useState<DrawerState | null>(null);
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  const [batchRefreshing, setBatchRefreshing] = useState(false);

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
  } = useBookmarkSelection({
    kind: "skill",
    showArchived,
    folders,
    clearSelectingOnDelete: true,
  });

  const source = showArchived ? archived : bookmarks;
  const savedIds = useMemo(
    () => new Set(bookmarks.map(externalKey).filter((key): key is string => Boolean(key))),
    [bookmarks],
  );

  useEffect(() => {
    setSelected(new Set());
    setSelecting(false);
  }, [folder, showArchived, query, tag, tab, setSelected, setSelecting]);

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

  function openDiscover() {
    setTab("discover");
  }

  return (
    <CollectionShell
      sidebar={{
        kind: "skill",
        email,
        folders,
        tags,
        folder,
        showArchived,
        tag,
        stats,
        unfiledCount,
        archivedCount,
        actionLabel: "搜索 Skills",
        onCreate: openDiscover,
        onFolder: (id) => {
          setFolder(id);
          setShowArchived(false);
          setTab("library");
        },
        onArchived: () => {
          setShowArchived(true);
          setFolder(null);
          setTab("library");
        },
        onTag: setTag,
      }}
      path={path}
      showArchived={showArchived}
      onRoot={goToRoot}
      onPathFolder={setFolder}
      actions={
        <button
          type="button"
          onClick={openDiscover}
          className="btn btn-primary btn-sm sm:h-10 sm:px-4 sm:text-[13.5px]"
        >
          <SparklesIcon size={14} />
          搜索 Skills
        </button>
      }
      overlay={
        <>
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
        </>
      }
    >
      <CollectionMasthead
        label={tab === "discover" ? "Discover" : showArchived ? "Archive" : "Skills"}
        title={tab === "discover" ? "发现 Skills" : heading}
        description={
          tab === "discover"
            ? "搜索 skills.sh，把安装命令、仓库和 SKILL.md 快照收进自己的库。"
            : showArchived
              ? "归档的 Skills 会保留在这里，随时可以恢复。"
              : "按文件夹、标签和更新时间整理你的技能库。"
        }
        count={tab === "discover" ? "100" : filtered.length}
        unit={tab === "discover" ? "条上限" : "条"}
        note={
          tab === "library" && !showArchived && stats.thisWeek > 0
            ? `本周 +${stats.thisWeek}`
            : null
        }
      />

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
                      title: `${selected.size} 个 Skills`,
                    })
                  }
                  selectAllLabel="全选当前结果"
                />
              )}

              {!showArchived && !query.trim() && !tag && childFolders.length > 0 && (
                <FolderBand
                  title="子文件夹"
                  folders={childFolders}
                  onSelect={setFolder}
                />
              )}

              {visible.length === 0 && !showFolders ? (
                <EmptyState
                  className="mt-8"
                  icon={<SparklesIcon size={22} />}
                  title={
                    showArchived
                      ? "归档是空的"
                      : source.length === 0
                        ? "我的 Skills 还是空的"
                        : "没有匹配的 Skills"
                  }
                  description={
                    showArchived
                      ? "归档的 Skills 会保留在这里，随时可以恢复。"
                      : source.length === 0
                        ? "切换到「搜索 Skills」，找到技能后打开详情保存，就能在这里按文件夹和标签管理。"
                        : "换个关键词，或清除文件夹、标签与信息完整性筛选。"
                  }
                  action={
                    !showArchived && source.length === 0
                      ? {
                          label: "去搜索技能",
                          icon: <SparklesIcon size={14} />,
                          onClick: () => setTab("discover"),
                        }
                      : undefined
                  }
                />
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
    </CollectionShell>
  );
}
