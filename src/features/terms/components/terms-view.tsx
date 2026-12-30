"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Confirm } from "@/components/confirm";
import { BookmarkIcon, ChevronLeftIcon, CloseIcon, HardDriveIcon, ListIcon, PlusIcon, UploadIcon } from "@/components/icons";
import { lazyDialog } from "@/components/lazy-dialog";
import { useHotkey } from "@/components/use-hotkey";
import { CollectionShell } from "@/features/collection/components/collection-shell";
import { CollectionLoadError, EmptyState, SelectionBar } from "@/features/collection/components/collection-parts";
import { useBookmarkSelection, useFolderNavigation } from "@/features/collection/components/use-collection";
import { useCollectionDataset } from "@/features/collection/components/use-collection-dataset";
import { usePagedBookmarks } from "@/features/collection/components/use-paged-bookmarks";
import { folderPathLabel, folderRowsInTreeOrder, groupByParent, UNFILED } from "@/features/collection/folders";
import { filterCollection, sortCollection } from "@/features/collection/local-collection";
import { toCollectionQuery, type CollectionUrlState } from "@/features/collection/url-state";
import { useCollectionUrlState } from "@/features/collection/use-url-state";
import type { PublicSettings } from "@/features/settings/types";
import { notifyFailure } from "@/lib/action-feedback";
import type { Bookmark, Folder, SortKey } from "@/server/db/bookmarks";
import { TermComposerBar } from "./term-composer-bar";
import type { TermControls } from "./term-controls";
import { TermFlipStage } from "./term-flip-stage";
import { TermList } from "./term-list";
import { packColor, TermPackWall } from "./term-pack-wall";

const TagManagerDialog = lazyDialog(() => import("@/features/collection/components/tag-manager-dialog").then(m => m.TagManagerDialog));
const TermEditorDialog = lazyDialog(() => import("./term-editor-dialog").then(m => m.TermEditorDialog));
const TermReaderDialog = lazyDialog(() => import("./term-reader-dialog").then(m => m.TermReaderDialog));
const TermImportDialog = lazyDialog(() => import("./term-import-dialog").then(m => m.TermImportDialog));
const TermComposerDialog = lazyDialog(() => import("./term-composer-dialog").then(m => m.TermComposerDialog));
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

export function TermsView(props: Props) {
  return <TermLibrary key={props.userId} {...props} />;
}

function TermLibrary(props: Props) {
  const { userId, email, settings, memosInbox } = props;
  const { dataset, fresh, expired, refresh, patch } = useCollectionDataset(props, "term");
  const { folders, tags, stats, unfiledCount } = fresh ?? props;
  const { state, update } = useCollectionUrlState("term", fallback, props.initialUrlState);
  const { folder, tag, q, sort, all, flat } = state;
  const { path } = useFolderNavigation(folders, folder);
  const query = useMemo(() => toCollectionQuery(state, folders, "term"), [state, folders]);
  const page = usePagedBookmarks({
    userId, query, dataset, refreshDataset: refresh,
    initialItems: props.initialItems, initialTotal: props.initialTotal,
    initialKey: props.initialDataset ? null : props.initialKey,
  });
  const [chosen, setChosen] = useState(new Map<string, Bookmark>());
  const [reading, setReading] = useState<string | null>(null);
  const [editor, setEditor] = useState<Bookmark | "new" | null>(null);
  const [dialog, setDialog] = useState<"composer" | "import" | "tags" | null>(null);
  const selection = useBookmarkSelection({
    kind: "term", userId, folders, patch: dataset ? patch : undefined,
    clearSelectingOnDelete: true,
    onDeleted: ids => setChosen(previous => {
      const next = new Map(previous);
      ids.forEach(id => next.delete(id));
      return next;
    }),
    onChanged: async () => {
      await page.reload();
      if (!dataset) await refresh();
    },
  });
  const { saved, selected, setSelected, selecting, setSelecting, confirmDelete, setConfirmDelete } = selection;
  const wall = !folder && !tag && !q && !all;
  const inPack = Boolean(folder && !tag && !q);
  const flip = inPack && !flat;
  const list = !wall && !flip;
  const sorted = useMemo(() => dataset && sortCollection(dataset, sort), [dataset, sort]);
  // 平铺仍按页渲染，翻牌时完整快照可以直接跳到卡包中的任意词条。
  const packItems = useMemo(() => flip && sorted ? filterCollection(sorted, query) : undefined, [flip, sorted, query]);
  const items = packItems ?? page.items;
  const known = dataset ?? page.items;
  const current = reading ? known.find(item => item.id === reading) : undefined;
  const chosenTerms = useMemo(() => {
    if (!chosen.size) return [];
    const latest = new Map(known.map(item => [item.id, item]));
    return [...chosen.values()].map(item => latest.get(item.id) ?? item);
  }, [known, chosen]);
  const titleOrderDirty = useRef(false);
  useEffect(() => {
    if (sort === "title" && titleOrderDirty.current) {
      titleOrderDirty.current = false;
      void refresh();
    }
  }, [sort, refresh]);

  useEffect(() => {
    if (folder && folder !== UNFILED && !folders.some(item => item.id === folder)) {
      update({ folder: null, flat: false }, "replace");
    }
  }, [folder, folders, update]);
  useEffect(() => {
    setSelected(new Set());
    setSelecting(false);
  }, [folder, tag, q, all, flat, sort, setSelected, setSelecting]);
  useEffect(() => {
    if (dialog === "composer" && !chosen.size) setDialog(null);
  }, [chosen, dialog]);

  const closeDialog = () => setDialog(null);
  const openCreate = () => setEditor("new");
  useHotkey("n", openCreate, !expired && !editor && !dialog && !reading);
  const openImport = () => setDialog("import");
  function openFolder(id: string | null) {
    update({ folder: id, q: "", tag: null, flat: false, all: false }, "push");
  }
  const goHome = () => openFolder(null);
  const search = (value: string) => {
    setReading(null);
    update({ q: value, folder: null, tag: null, all: true, flat: false }, "push");
  };
  function manage(id: string | null) {
    update({ folder: id, flat: !!id, all: !id }, "push");
  }
  function filterTag(name: string | null) {
    setReading(null);
    update({ tag: name }, "push");
  }
  function toggleTerm(term: Bookmark) {
    setChosen(previous => {
      const next = new Map(previous);
      if (next.has(term.id)) next.delete(term.id);
      else next.set(term.id, term);
      return next;
    });
  }
  const controls: TermControls = {
    chosen, onChoose: toggleTerm, onRead: setReading, onTag: filterTag,
    onEdit: term => { setReading(null); setEditor(term); },
    onDelete: term => setConfirmDelete({ ids: [term.id], title: term.title }),
  };
  async function selectAll() {
    const result = await page.loadAllIds();
    if (!result) return;
    setSelected(new Set(result.ids));
    if (result.truncated) toast.warning("结果超过 5000 条，已选择前 5000 条");
  }
  async function download() {
    if (!known.length) return notifyFailure({ message: "没有可导出的术语" });
    try {
      const { exportTermsMarkdown } = await import("../import-parse");
      const file = new Blob([exportTermsMarkdown(known, folders)], { type: "text/markdown;charset=utf-8" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(file);
      link.download = `terms-${new Date().toISOString().slice(0, 10)}.md`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      if (!dataset) toast.info(`仅导出当前已加载的 ${known.length} 条术语`);
    } catch {
      notifyFailure({ message: "导出失败，请重试" });
    }
  }

  const domains = useMemo(() => folderRowsInTreeOrder(folders), [folders]);

  if (expired) return <CollectionLoadError message="登录状态已变更，请重新登录" code="UNAUTHENTICATED"
    onRetry={() => window.location.reload()} />;

  const more = page.hasMore && !(flip && dataset) && <button type="button" className="btn btn-secondary"
    disabled={page.loadingMore} onClick={page.loadMore}>
    {page.loadingMore ? "加载中…" : page.loadMoreError ? "重试加载" : "加载更多"}
  </button>;
  const empty = !stats.total && !folders.length;
  const rootIndex = flip ? groupByParent(folders).get(null)?.findIndex(root => root.id === path[0]?.id) ?? -1 : -1;
  const sortControl = <select className="select" aria-label="排序方式" value={sort}
    onChange={event => update({ sort: event.target.value as SortKey }, "replace")}>
    <option value="updated">最近更新</option><option value="recent">最近创建</option>
    <option value="oldest">最早创建</option><option value="title">标题</option>
  </select>;
  const manageControl = <button type="button" className="btn btn-secondary btn-sm ml-auto"
    aria-label="管理术语" onClick={() => manage(folder)}>
    <ListIcon size={16} /><span>管理<span>术语</span></span>
  </button>;

  return <CollectionShell isDemo={props.isDemo}
    sidebar={{
      kind: "term", userId, email, settings, memosInbox, folders, tags, stats, unfiledCount, folder, tag, sort,
      allActive: Boolean(all && !folder && !tag && !q), onAll: () => search(""),
      onFolder: openFolder, onFoldersChanged: () => void saved(),
      onTag: filterTag, onManageTags: () => setDialog("tags"),
    }}
    groups={page.groups} count={wall ? stats.total : page.loading ? null : page.total}
    rootLabel={flip ? "卡包墙" : wall || folder ? "术语卡包" : q || tag ? "匹配术语" : "全部术语"}
    pathTools={flip && <div className="term-pack-tools">{sortControl}{manageControl}</div>}
    path={folder === UNFILED ? [{ id: UNFILED, name: "未分类" }] : path}
    onRoot={goHome} onPathFolder={openFolder} onSearch={search}
    primary={{ label: "新建术语", icon: <PlusIcon />, onClick: openCreate, menu: [
      { label: "批量导入术语", icon: <UploadIcon />, onSelect: openImport },
      { label: "导出 Markdown 速查表", icon: <HardDriveIcon />, onSelect: download },
    ] }}
    overlay={<>
      {!!chosen.size && <TermComposerBar terms={chosenTerms} onClear={() => setChosen(new Map())}
        onCompose={() => setDialog("composer")} />}
      {dialog === "composer" && !!chosen.size && <TermComposerDialog terms={chosenTerms} userId={userId}
        onRemove={toggleTerm} onClose={closeDialog} />}
      {dialog === "import" && <TermImportDialog userId={userId} known={known} folders={folders} partial={!dataset} onClose={closeDialog}
        onImported={() => void saved()} />}
      {dialog === "tags" && <TagManagerDialog userId={userId} kind="term" tags={tags} onClose={closeDialog}
        onChanged={() => { update({ tag: null }, "replace"); void saved(); }} />}
      {current && <TermReaderDialog term={current} domain={folderPathLabel(folders, current.folderId)}
        controls={controls} onSearch={search} onClose={() => setReading(null)} />}
      {editor && <TermEditorDialog userId={userId} term={editor === "new" ? null : editor} folders={folders} known={known}
        defaultFolder={folder === UNFILED ? null : folder} defaultTag={tag}
        suggestions={tags.map(item => item.name)} onClose={() => setEditor(null)} onFoldersChanged={() => void saved()}
        onSaved={item => {
          if (chosen.has(item.id)) setChosen(new Map(chosen).set(item.id, item));
          titleOrderDirty.current = Boolean(dataset) && sort !== "title";
          void saved(sort === "title" ? undefined : item);
          if (dataset && sort !== "title" && item.folderId && !folders.some(folder => folder.id === item.folderId)) {
            void refresh();
          }
        }} />}
      {confirmDelete && <Confirm title="删除术语" message={`「${confirmDelete.title}」将被永久删除，无法恢复。`}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => { setReading(null); void selection.handleDelete(confirmDelete.ids); }} />}
    </>}>
    <div className="terms prompts" data-composing={chosen.size > 0}>
      {!flip && !(empty && wall) && <div className="term-toolbar" data-list={list}>
        {!wall && <button type="button" className="btn btn-ghost btn-sm" onClick={list && folder ? () => openFolder(folder) : goHome}>
          <ChevronLeftIcon />{list && folder ? "翻牌" : "卡包墙"}
        </button>}
        {list && <select className="select term-domain" aria-label="按领域筛选" value={folder ?? ""}
          onChange={event => manage(event.target.value || null)}>
          <option value="">全部领域</option>
          {domains.map(domain => <option value={domain.id} key={domain.id}>{domain.path}</option>)}
          <option value={UNFILED}>未分类</option>
        </select>}
        {sortControl}
        {list ? <button type="button" className="btn btn-secondary btn-sm ml-auto" aria-pressed={selecting}
          onClick={selection.toggleSelecting} disabled={!selecting && (page.loading || !items.length)}>{selecting ? "取消选择" : "批量选择"}</button>
          : manageControl}
      </div>}
      {(q || tag) && <div className="term-tags mt-3">
        {q && <button type="button" className="chip chip-active" aria-label="清除搜索筛选"
          onClick={() => update({ q: "" }, "replace")}><span className="truncate">搜索：{q}</span><CloseIcon /></button>}
        {tag && <button type="button" className="chip chip-active" aria-label="清除标签筛选"
          onClick={() => filterTag(null)}><span className="truncate">{tag}</span><CloseIcon /></button>}
      </div>}
      {selecting && list && !page.loading && items.length > 0 && <SelectionBar selected={selected} folders={folders} moving={selection.moving}
        allSelected={items.length > 0 && items.every(item => selected.has(item.id))}
        onToggleAll={() => selection.toggleAll(items)} selectAllLabel="全选本页"
        onMove={selection.handleMove} total={page.total} selectingAll={page.selectingAll}
        onSelectAllResults={page.hasMore ? selectAll : undefined}
        onDelete={() => setConfirmDelete({ ids: [...selected], title: `${selected.size} 条术语` })} />}
      {page.loading ? <p className="py-8 text-center text-sm text-muted" role="status">正在查找术语…</p>
        : page.error ? <CollectionLoadError message={page.error} code={page.errorCode} onRetry={page.retry} />
        : wall && !empty ? <TermPackWall key={fresh?.fetchedAt} userId={userId} folders={folders} unfiledCount={unfiledCount}
          sorted={sorted} sort={sort} onOpen={openFolder} />
        : !items.length ? <EmptyState icon={<BookmarkIcon size={22} />}
          title={q || tag ? "没有匹配的术语" : folder ? "这个领域还没有术语" : "还没有术语"}
          description={q || tag ? "试试其他关键词，或清除上方的筛选条件。" : "点底部的加号新建术语，或点旁边的箭头批量导入。"} />
        : flip && items.length ? <TermFlipStage key={folder} items={items} total={page.total} controls={controls}
          color={packColor(rootIndex)} more={more}
          onNearEnd={!dataset && page.hasMore && !page.loadingMore && !page.loadMoreError ? page.loadMore : undefined} />
        : <><TermList items={items} folders={folders} query={q} controls={controls} selecting={selecting}
          selected={selected} onToggle={selection.toggleSelect} />
          {more && <div className="mt-5 text-center">{more}</div>}</>}
    </div>
  </CollectionShell>;
}
