"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { CascadeMenu, type CascadeItem, type CascadeLevel } from "@/components/cascade-menu";
import { Confirm } from "@/components/confirm";
import { HoverMenu } from "@/components/hover-menu";
import { FolderIcon, InboxIcon, PenIcon, PlusIcon, TrashIcon } from "@/components/icons";
import { notifyFailure } from "@/lib/action-feedback";
import type { CollectionKind } from "@/lib/kinds";
import { safeHttpUrl } from "@/lib/validation";
import type { Folder, SortKey } from "@/server/db/bookmarks";
import { createFolderAction, deleteFolderAction, renameFolderAction } from "@/features/sites/actions";
import { Favicon } from "@/features/sites/components/bookmark-card";
import { UNFILED } from "@/features/collection/folders";
import { clearCollectionCache } from "./collection-cache";
import { FolderDialog } from "./folder-dialog";
import { useFolderPreview } from "./use-folder-preview";

const ROW_BUTTON = "icon-button icon-button-sm";

/**
 * 顶部「文件夹 ▾」：悬停逐级展开文件夹树，最后一级列出直属收藏（新标签打开）；
 * 点击文件夹进入。文件夹管理沿用 FolderDialog / Confirm 与原有 Action（布局重构步骤 3）。
 */
export function FolderNavMenu({
  kind,
  userId,
  folders,
  current,
  unfiledCount,
  sort,
  onFolder,
  onChanged,
  onFolderCreated,
  onFolderDeleted,
}: {
  kind: CollectionKind;
  userId?: string;
  folders: Folder[];
  current: string | null;
  unfiledCount: number;
  sort: SortKey;
  onFolder: (id: string | null) => void;
  onChanged?: () => void;
  onFolderCreated?: (folder: { id: string; name: string; parentId: string | null }) => void;
  onFolderDeleted?: (id: string) => void;
}) {
  const preview = useFolderPreview({ userId, kind, folders, sort });
  const [creating, setCreating] = useState<{ parentId: string | null } | null>(null);
  const [renaming, setRenaming] = useState<Folder | null>(null);
  const [confirming, setConfirming] = useState<Folder | null>(null);

  const children = useMemo(() => {
    const ids = new Set(folders.map((item) => item.id));
    const map = new Map<string | null, Folder[]>();
    for (const item of folders) {
      const parent = item.parentId && ids.has(item.parentId) ? item.parentId : null;
      const list = map.get(parent) ?? [];
      list.push(item);
      map.set(parent, list);
    }
    return map;
  }, [folders]);

  async function submitCreate(name: string) {
    const parentId = creating?.parentId ?? null;
    const result = await createFolderAction(kind, name, parentId);
    if (!result.ok) return result;
    setCreating(null);
    onFolderCreated?.({ id: result.id, name, parentId });
    clearCollectionCache();
    onChanged?.();
    onFolder(result.id);
    return result;
  }

  async function submitRename(folder: Folder, name: string) {
    const result = await renameFolderAction(folder.id, name);
    if (!result.ok) return result;
    setRenaming(null);
    clearCollectionCache();
    onChanged?.();
    return result;
  }

  async function submitDelete(folder: Folder) {
    const result = await deleteFolderAction(folder.id);
    setConfirming(null);
    if (!result.ok) return notifyFailure(result);
    onFolderDeleted?.(folder.id);
    if (current === folder.id) onFolder(null);
    toast.success(`已删除「${folder.name}」，其中收藏移到未分类`);
    clearCollectionCache();
    onChanged?.();
  }

  function bookmarkItems(id: string): CascadeItem[] {
    return preview.get(id).items.map((item) => ({
      id: `b:${item.id}`,
      label: item.title,
      icon: <Favicon item={item} size={14} />,
      href: safeHttpUrl(item.url) ?? undefined,
    }));
  }

  function levelFor(id: string): CascadeLevel {
    const kids = id === UNFILED ? [] : (children.get(id) ?? []);
    const entry = preview.get(id);
    const more = entry.items.length < entry.total;
    return {
      items: [...kids.map(folderItem), ...bookmarkItems(id)],
      loading: entry.loading && entry.items.length === 0,
      error: entry.error,
      empty: entry.pages > 0 ? "这里还没有收藏" : undefined,
      footer: more ? (
        <button type="button" className="cascade-more" disabled={entry.loading} onClick={() => preview.loadMore(id)}>
          {entry.loadMoreError
            ? "加载失败，点击重试"
            : entry.loading
              ? "加载中…"
              : `加载更多 · ${entry.items.length} / ${entry.total}`}
        </button>
      ) : undefined,
    };
  }

  function folderItem(folder: Folder): CascadeItem {
    return {
      id: folder.id,
      label: folder.name,
      icon: <FolderIcon size={14} />,
      meta: folder.count,
      active: current === folder.id,
      onSelect: () => onFolder(folder.id),
      onExpand: () => preview.ensure(folder.id),
      submenu: () => levelFor(folder.id),
      actions: (
        <>
          <button type="button" className={ROW_BUTTON} aria-label={`在「${folder.name}」中新建子文件夹`} title="新建子文件夹" onClick={() => setCreating({ parentId: folder.id })}>
            <PlusIcon size={12} />
          </button>
          <button type="button" className={ROW_BUTTON} aria-label={`重命名「${folder.name}」`} title="重命名" onClick={() => setRenaming(folder)}>
            <PenIcon size={12} />
          </button>
          <button type="button" className={ROW_BUTTON} aria-label={`删除「${folder.name}」`} title="删除" onClick={() => setConfirming(folder)}>
            <TrashIcon size={12} />
          </button>
        </>
      ),
    };
  }

  const root: CascadeLevel = {
    items: [
      ...(children.get(null) ?? []).map(folderItem),
      {
        id: UNFILED,
        label: "未分类",
        icon: <InboxIcon size={14} />,
        meta: unfiledCount,
        active: current === UNFILED,
        onSelect: () => onFolder(UNFILED),
        onExpand: () => preview.ensure(UNFILED),
        submenu: () => levelFor(UNFILED),
      },
    ],
  };

  return (
    <>
      <HoverMenu
        label="文件夹"
        ariaLabel="文件夹"
        active={Boolean(current)}
        onOpenChange={(open) => {
          if (!open) preview.reset();
        }}
      >
        {({ close, compact }) => (
          <CascadeMenu
            root={root}
            ariaLabel="文件夹"
            compact={compact}
            onDone={() => close()}
            header={
              <button type="button" className="cascade-create" onClick={() => setCreating({ parentId: null })}>
                <PlusIcon size={13} />
                新建文件夹
              </button>
            }
          />
        )}
      </HoverMenu>

      {creating && (
        <FolderDialog
          mode="create"
          hint={
            creating.parentId
              ? `将创建在「${folders.find((item) => item.id === creating.parentId)?.name ?? ""}」下`
              : "创建在根目录"
          }
          onCancel={() => setCreating(null)}
          onSubmit={submitCreate}
        />
      )}

      {renaming && (
        <FolderDialog
          mode="rename"
          initialName={renaming.name}
          onCancel={() => setRenaming(null)}
          onSubmit={(name) => submitRename(renaming, name)}
        />
      )}

      {confirming && (
        <Confirm
          title="删除文件夹"
          message={`「${confirming.name}」及其子文件夹会被删除，里面的收藏会移到未分类。`}
          onCancel={() => setConfirming(null)}
          onConfirm={() => submitDelete(confirming)}
        />
      )}
    </>
  );
}
