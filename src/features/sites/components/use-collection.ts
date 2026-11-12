"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { CollectionKind } from "@/lib/kinds";
import type { Bookmark, Folder } from "@/server/db/bookmarks";
import { deleteBookmarksAction, moveBookmarksAction, setArchivedAction } from "../actions";
import { UNFILED, collectSubtreeIds, folderPathOf } from "./folder-rail";

export function useFolderNavigation(folders: Folder[]) {
  const [folder, setFolder] = useState<string | null>(null);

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

  useEffect(() => {
    if (folder && folder !== UNFILED && !folders.some((item) => item.id === folder)) setFolder(null);
  }, [folder, folders]);

  return { folder, setFolder, folderIds, path, childFolders };
}

export function useBookmarkSelection({
  kind,
  showArchived,
  folders,
  clearSelectingOnDelete = false,
  onChanged,
}: {
  kind: CollectionKind;
  showArchived: boolean;
  folders: Folder[];
  clearSelectingOnDelete?: boolean;
  onChanged?: () => void;
}) {
  const router = useRouter();
  const refresh = onChanged ?? (() => router.refresh());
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

  async function handleArchive(item: Bookmark) {
    const result = await setArchivedAction(item.id, !showArchived);
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    toast.success(showArchived ? "已恢复" : "已归档");
    refresh();
  }

  async function handleDelete(ids: string[]) {
    setConfirmDelete(null);
    setSelected(new Set());
    if (clearSelectingOnDelete) setSelecting(false);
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
        refresh();
        return;
      }
      deleted += chunk.length;
    }
    toast.success(deleted > 1 ? `已删除 ${deleted} 条` : "已删除");
    refresh();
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
        refresh();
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
    refresh();
  }

  return {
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
  };
}
