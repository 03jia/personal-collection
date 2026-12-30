"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { broadcastChange } from "@/lib/cache-sync";
import type { useCollectionDataset } from "./use-collection-dataset";
import { notifyFailure } from "@/lib/action-feedback";
import { UNFILED, collectSubtreeIds, folderPathOf } from "@/features/collection/folders";
import type { CollectionKind } from "@/lib/kinds";
import type { Bookmark, Folder, SortKey } from "@/server/db/bookmarks";
import { deleteBookmarksAction, moveBookmarksAction } from "@/features/sites/actions";
import { clearCollectionCache } from "@/features/collection/components/collection-cache";

export function useFolderNavigation(folders: Folder[], folder: string | null) {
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

  return { folder, folderIds, path, childFolders };
}

export function useBookmarkSelection({
  kind,
  userId,
  sort,
  patch,
  folders,
  clearSelectingOnDelete = false,
  onDeleted,
  onChanged,
}: {
  kind: CollectionKind;
  userId: string;
  sort?: SortKey;
  patch?: ReturnType<typeof useCollectionDataset>["patch"];
  folders: Folder[];
  clearSelectingOnDelete?: boolean;
  onDeleted?: (ids: string[]) => void;
  onChanged: () => void | Promise<void>;
}) {
  const titleOrderDirty = useRef(false);
  useEffect(() => {
    if (sort !== "title" || !titleOrderDirty.current) return;
    titleOrderDirty.current = false;
    void onChanged();
  }, [sort, onChanged]);

  function saved(bookmark?: Bookmark) {
    broadcastChange(userId, kind);
    if (bookmark && patch) {
      let orderChanged = false;
      const change = patch(items => {
        const index = items.findIndex(item => item.id === bookmark.id);
        // 未改名时保留数据库的标题顺序。新增、改名后以数据库的排序规则复核。
        if (index >= 0 && items[index].title === bookmark.title) {
          return items.map((item, i) => i === index ? bookmark : item);
        }
        const next = items.filter(item => item.id !== bookmark.id);
        orderChanged = next.length > 0;
        const at = next.findIndex(item => item.title > bookmark.title ||
          (item.title === bookmark.title && item.id > bookmark.id));
        next.splice(at < 0 ? next.length : at, 0, bookmark);
        return next;
      });
      const missingFolder = bookmark.folderId && !folders.some(folder => folder.id === bookmark.folderId);
      if (change && !missingFolder && !(orderChanged && sort === "title")) {
        if (orderChanged) titleOrderDirty.current = true;
        return;
      }
    }
    titleOrderDirty.current = false;
    if (!patch) clearCollectionCache();
    return onChanged();
  }

  function finish(change: ReturnType<NonNullable<typeof patch>>, failedAt?: number) {
    if (failedAt === undefined) {
      change?.commit();
      if (change) {
        broadcastChange(userId, kind);
        return;
      }
    } else {
      change?.rollback();
      if (failedAt === 0) {
        if (!change) {
          clearCollectionCache();
          void onChanged();
        }
        return;
      }
    }
    // 分页模式或前面的分块已成功，需要以服务端为准。
    void saved();
  }

  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmDelete, setConfirmDelete] = useState<{ ids: string[]; title: string } | null>(null);
  const [moving, setMoving] = useState(false);

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll(visible: Bookmark[]) {
    setSelected((current) =>
      visible.length > 0 && visible.every((item) => current.has(item.id))
        ? new Set()
        : new Set(visible.map((item) => item.id)),
    );
  }

  function toggleSelecting() {
    setSelecting((prev) => !prev);
    setSelected(new Set());
  }

  async function handleDelete(ids: string[]) {
    setConfirmDelete(null);
    setSelected(new Set());
    if (clearSelectingOnDelete) setSelecting(false);
    const removed = new Set(ids);
    const change = patch?.(items => items.filter(item => !removed.has(item.id)), true);
    let deleted = 0;
    for (let index = 0; index < ids.length; index += 500) {
      const chunk = ids.slice(index, index + 500);
      const result = await deleteBookmarksAction(userId, kind, chunk).catch(() => ({
        ok: false as const, message: "删除失败，请重试",
      }));
      if (!result.ok) {
        finish(change, index);
        notifyFailure(deleted > 0
          ? { ...result, message: `已删除 ${deleted} 条，后续删除失败：${result.message}` }
          : result);
        return;
      }
      onDeleted?.(chunk);
      deleted += chunk.length;
    }
    toast.success(deleted > 1 ? `已删除 ${deleted} 条` : "已删除");
    finish(change);
  }

  async function handleMove(folderId: string | null) {
    if (moving || selected.size === 0) return;
    setMoving(true);
    const ids = [...selected];
    const updatedAt = new Date().toISOString();
    const change = patch?.(items => items.map(item => selected.has(item.id)
      ? { ...item, folderId, updatedAt } : item), true);
    let moved = 0;
    for (let index = 0; index < ids.length; index += 500) {
      const result = await moveBookmarksAction(userId, kind, ids.slice(index, index + 500), folderId).catch(() => ({
        ok: false as const, message: "移动失败，请重试",
      }));
      if (!result.ok) {
        setMoving(false);
        setSelected(new Set());
        finish(change, index);
        notifyFailure(moved > 0
          ? { ...result, message: `已移动 ${moved} 条，后续移动失败：${result.message}` }
          : result);
        return;
      }
      moved += result.moved;
    }
    setMoving(false);
    toast.success(
      folderId
        ? `已移动 ${moved} 条到「${folders.find((item) => item.id === folderId)?.name ?? "文件夹"}」`
        : `已移动 ${moved} 条到未分类`,
    );
    setSelected(new Set());
    finish(change);
  }

  return {
    saved,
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
  };
}
