"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Confirm } from "@/components/confirm";
import { CloseIcon, PlusIcon, SparklesIcon } from "@/components/icons";
import { lazyDialog } from "@/components/lazy-dialog";
import { CollectionShell } from "@/features/collection/components/collection-shell";
import { CollectionLoadError, EmptyState, SelectionBar } from "@/features/collection/components/collection-parts";
import { useBookmarkSelection, useFolderNavigation } from "@/features/collection/components/use-collection";
import { useCollectionDataset } from "@/features/collection/components/use-collection-dataset";
import { usePagedBookmarks } from "@/features/collection/components/use-paged-bookmarks";
import { UNFILED } from "@/features/collection/folders";
import { toCollectionQuery, type CollectionUrlState } from "@/features/collection/url-state";
import { useCollectionUrlState } from "@/features/collection/use-url-state";
import type { PublicSettings } from "@/features/settings/types";
import type { Bookmark, Folder, SortKey } from "@/server/db/bookmarks";
import { PromptList } from "./prompt-list";

const TagManagerDialog = lazyDialog(() => import("@/features/collection/components/tag-manager-dialog").then(m => m.TagManagerDialog));
const PromptEditorDialog = lazyDialog(() => import("./prompt-editor-dialog").then(m => m.PromptEditorDialog));
const PromptReaderDialog = lazyDialog(() => import("./prompt-reader-dialog").then(m => m.PromptReaderDialog), { preloadOnIdle: true });

const fallback: CollectionUrlState = { folder: null, tag: null, q: "", sort: "updated" };

type Props = {
  userId: string;
  email: string;
  settings: PublicSettings;
  initialDataset?: Bookmark[];
  initialFetchedAt: number;
  initialItems: Bookmark[];
  initialTotal: number;
  initialKey: string;
  initialUrlState: CollectionUrlState;
  folders: Folder[];
  tags: { name: string; count: number }[];
  stats: { total: number; thisWeek: number };
  unfiledCount: number;
  memosInbox: number;
  isDemo?: boolean;
};

export function PromptsView(props: Props) {
  const { userId, email, settings, memosInbox } = props;
  const { dataset, fresh, expired, refresh, patch } = useCollectionDataset(props, "prompt");
  const { folders, tags, stats, unfiledCount } = fresh ?? props;
  const { state, update } = useCollectionUrlState("prompt", fallback, props.initialUrlState);
  const { folder, tag, q, sort } = state;
  const { path } = useFolderNavigation(folders, folder);
  const query = useMemo(() => toCollectionQuery(state, folders, "prompt"), [state, folders]);
  const page = usePagedBookmarks({
    userId, query, dataset, refreshDataset: refresh,
    initialItems: props.initialItems, initialTotal: props.initialTotal,
    initialKey: props.initialDataset ? null : props.initialKey,
  });
  const selection = useBookmarkSelection({
    kind: "prompt", userId, folders, patch: dataset ? patch : undefined,
    clearSelectingOnDelete: true,
    onChanged: async () => {
      await page.reload();
      // 分页重载只更新列表，文件夹、标签与统计需单独同步。
      if (!dataset) await refresh();
    },
  });
  const { saved, selected, setSelected, selecting, setSelecting, confirmDelete, setConfirmDelete } = selection;
  // saved 将新条目放在本地快照开头。切回标题排序时恢复数据库的中文排序顺序。
  const titleOrderDirty = useRef(false);
  useEffect(() => {
    if (sort === "title" && titleOrderDirty.current) {
      titleOrderDirty.current = false;
      void refresh();
    }
  }, [sort, refresh]);

  const [readingId, setReadingId] = useState<string | null>(null);
  const [editor, setEditor] = useState<Bookmark | "new" | null>(null);
  const [manageTags, setManageTags] = useState(false);
  const readingPrompt = readingId ? (dataset ?? page.items).find(item => item.id === readingId) : undefined;

  useEffect(() => {
    if (readingId && !readingPrompt) setReadingId(null);
  }, [readingId, readingPrompt]);

  useEffect(() => {
    if (folder && folder !== UNFILED && !folders.some(item => item.id === folder)) {
      update({ folder: null }, "replace");
    }
  }, [folder, folders, update]);

  useEffect(() => {
    setSelected(new Set());
    setSelecting(false);
  }, [folder, tag, q, setSelected, setSelecting]);

  async function selectAll() {
    const result = await page.loadAllIds();
    if (!result) return;
    setSelected(new Set(result.ids));
    if (result.truncated) toast.warning("结果超过 5000 条，已选择前 5000 条");
  }

  function edit(item: Bookmark) {
    setReadingId(null);
    setEditor(item);
  }

  function filterTag(name: string | null) {
    setReadingId(null);
    update({ tag: name }, "push");
  }

  function askDelete(item: Bookmark) {
    setConfirmDelete({ ids: [item.id], title: item.title });
  }

  function openCreate() {
    setEditor("new");
  }

  function chooseFolder(id: string | null) {
    update({ folder: id }, "push");
  }

  if (expired) {
    return <CollectionLoadError message="登录状态已变更，请重新登录" code="UNAUTHENTICATED" onRetry={() => window.location.reload()} />;
  }

  const filtered = Boolean(folder || tag || q);
  return (
    <CollectionShell
      isDemo={props.isDemo}
      sidebar={{
        kind: "prompt", userId, email, settings, memosInbox, folders, tags, stats, unfiledCount, folder, tag, sort,
        onFolder: chooseFolder, onFoldersChanged: () => void saved(),
        onTag: filterTag, onManageTags: () => setManageTags(true),
      }}
      groups={page.groups} pending={page.loading} count={page.loading ? null : page.total}
      path={folder === UNFILED ? [{ id: UNFILED, name: "未分类" }] : path}
      onRoot={() => update({ folder: null, tag: null, q: "" }, "push")}
      onPathFolder={chooseFolder} onSearch={q => update({ q }, "replace")}
      primary={{ label: "新建 Prompt", icon: <PlusIcon size={14} />, onClick: openCreate }}
      overlay={<>
        {readingPrompt && <PromptReaderDialog prompt={readingPrompt}
          folderName={folders.find(item => item.id === readingPrompt.folderId)?.name}
          onClose={() => setReadingId(null)} onTag={filterTag}
          onEdit={() => edit(readingPrompt)} onDelete={() => askDelete(readingPrompt)} />}
        {editor && <PromptEditorDialog prompt={editor === "new" ? null : editor}
          folders={folders} defaultFolder={folder === UNFILED ? null : folder} defaultTag={tag}
          suggestions={tags.map(item => item.name)} onClose={() => setEditor(null)}
          onFoldersChanged={() => void saved()}
          onSaved={item => {
            titleOrderDirty.current = Boolean(dataset) && sort !== "title";
            void saved(sort === "title" ? undefined : item);
            // 本地写入会使先前的文件夹刷新失效，快速保存时用新版本重新读取。
            if (dataset && sort !== "title" && item.folderId && !folders.some(folder => folder.id === item.folderId)) {
              void refresh();
            }
          }} />}
        {manageTags && <TagManagerDialog kind="prompt" tags={tags} onClose={() => setManageTags(false)}
          onChanged={() => { update({ tag: null }, "replace"); void saved(); }} />}
        {confirmDelete && <Confirm title="删除 Prompt"
          message={`「${confirmDelete.title}」将被永久删除，无法恢复。`}
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => { setReadingId(null); void selection.handleDelete(confirmDelete.ids); }} />}
      </>}
    >
      <div className="prompts">
        <div className="flex flex-wrap items-center gap-2">
          <select className="select" aria-label="排序方式" value={sort}
            onChange={event => update({ sort: event.target.value as SortKey }, "replace")}>
            <option value="updated">最近更新</option>
            <option value="recent">最近创建</option>
            <option value="oldest">最早创建</option>
            <option value="title">标题</option>
          </select>
          {q && <button className="chip chip-active" type="button" aria-label="清除搜索筛选"
            onClick={() => update({ q: "" }, "replace")}><span className="truncate">搜索：{q}</span><CloseIcon /></button>}
          {tag && <button className="chip chip-active" type="button" aria-label="清除标签筛选"
            onClick={() => filterTag(null)}><span className="truncate">{tag}</span><CloseIcon /></button>}
          <button type="button" className="btn btn-secondary btn-sm ml-auto" aria-pressed={selecting}
            onClick={selection.toggleSelecting}>{selecting ? "取消选择" : "批量选择"}</button>
        </div>
        {selecting && <SelectionBar selected={selected} folders={folders} moving={selection.moving}
          allSelected={page.items.length > 0 && page.items.every(item => selected.has(item.id))}
          onToggleAll={() => selection.toggleAll(page.items)} selectAllLabel="全选本页"
          onMove={selection.handleMove} total={page.total} selectingAll={page.selectingAll}
          onSelectAllResults={page.hasMore ? selectAll : undefined}
          onDelete={() => setConfirmDelete({ ids: [...selected], title: `${selected.size} 条提示词` })} />}
        {page.error ? <CollectionLoadError message={page.error} code={page.errorCode} onRetry={page.retry} />
          : page.items.length ? <PromptList items={page.items} folders={folders}
            selecting={selecting} selected={selected} onToggle={selection.toggleSelect}
            onRead={setReadingId} onEdit={edit} onDelete={askDelete} onTag={filterTag} />
          : !page.loading && <EmptyState icon={<SparklesIcon size={22} />}
            title={filtered ? "没有匹配的提示词" : "还没有收藏提示词"}
            description={filtered ? "试试其他关键词，或清除筛选条件。" : "点击「新建 Prompt」，保存常用的提示词。"} />}
        {page.hasMore && <button type="button" className="btn btn-secondary mx-auto mt-5"
          disabled={page.loadingMore} onClick={page.loadMore}>
          {page.loadingMore ? "加载中…" : page.loadMoreError ? "重试加载" : "加载更多"}
        </button>}
      </div>
    </CollectionShell>
  );
}
