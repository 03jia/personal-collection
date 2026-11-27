"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronIcon, FolderIcon, PenIcon, PlusIcon, TrashIcon } from "@/components/icons";
import { Confirm } from "@/components/confirm";
import { notifyFailure } from "@/lib/action-feedback";
import { cn } from "@/lib/utils";
import type { CollectionKind } from "@/lib/kinds";
import { groupByParent, type FolderOption } from "@/features/collection/folders";
import { createFolderAction, deleteFolderAction, renameFolderAction } from "@/features/sites/actions";
import { clearCollectionCache } from "@/features/collection/components/collection-cache";
import { FolderDialog } from "./folder-dialog";

const ROW =
  "folder-tree-row group/row";
const ICON_BUTTON =
  "icon-button icon-button-sm opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 max-md:opacity-100";

export function FolderRail({
  kind,
  folders,
  selected,
  onSelect,
  onFolderCreated,
  onFolderDeleted,
}: {
  kind: CollectionKind;
  folders: FolderOption[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  onFolderCreated?: (folder: { id: string; name: string; parentId: string | null }) => void;
  onFolderDeleted?: (id: string) => void;
}) {
  const router = useRouter();
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [creating, setCreating] = useState<{ parentId: string | null } | null>(null);
  const [renaming, setRenaming] = useState<FolderOption | null>(null);
  const [confirming, setConfirming] = useState<FolderOption | null>(null);

  const children = useMemo(() => groupByParent(folders), [folders]);

  async function submitCreate(name: string) {
    const parentId = creating?.parentId ?? null;
    const result = await createFolderAction(kind, name, parentId);
    if (!result.ok) return result;
    setCreating(null);
    if (parentId) setExpanded((prev) => new Set(prev).add(parentId));
    onFolderCreated?.({ id: result.id, name, parentId });
    onSelect(result.id);
    clearCollectionCache();
    router.refresh();
    return result;
  }

  async function submitRename(folder: FolderOption, name: string) {
    const result = await renameFolderAction(folder.id, name);
    if (!result.ok) return result;
    setRenaming(null);
    clearCollectionCache();
    router.refresh();
    return result;
  }

  async function submitDelete(folder: FolderOption) {
    const result = await deleteFolderAction(folder.id);
    setConfirming(null);
    if (!result.ok) return notifyFailure(result);
    onFolderDeleted?.(folder.id);
    if (selected === folder.id) onSelect(null);
    toast.success(`已删除「${folder.name}」，其中收藏移到未分类`);
    clearCollectionCache();
    router.refresh();
  }

  function renderRows(parentId: string | null, depth: number): React.ReactNode {
    return (children.get(parentId) ?? []).map((folder) => {
      const kids = children.get(folder.id) ?? [];
      const open = expanded.has(folder.id);
      const active = selected === folder.id;

      return (
        <div key={folder.id}>
          <div className={cn(ROW, active ? "is-active" : "hover:bg-subtle/55")}>
            <button
              type="button"
              aria-label={open ? "收起" : "展开"}
              onClick={() =>
                setExpanded((prev) => {
                  const next = new Set(prev);
                  if (next.has(folder.id)) next.delete(folder.id);
                  else next.add(folder.id);
                  return next;
                })
              }
              className={cn(
                "grid size-4 shrink-0 place-items-center text-muted transition-transform",
                kids.length === 0 && "invisible",
                open && "rotate-90",
              )}
              style={{ marginLeft: depth * 12 }}
            >
              <ChevronIcon size={10} />
            </button>

            <button
              type="button"
              onClick={() => onSelect(folder.id)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-w-0 flex-1 items-center gap-2 py-1 text-left text-[12.5px]",
                active ? "font-medium text-ink" : "text-muted hover:text-ink",
              )}
            >
              <FolderIcon size={14} className="shrink-0 opacity-70" />
              <span className="truncate">{folder.name}</span>
            </button>

            <span className="font-mono text-[10px] tabular-nums text-muted/70">
              {folder.count}
            </span>
            <div className="row-actions">
              <button
                type="button"
                aria-label={`在「${folder.name}」中新建子文件夹`}
                onClick={() => setCreating({ parentId: folder.id })}
                className={ICON_BUTTON}
              >
                <PlusIcon size={12} />
              </button>
              <button
                type="button"
                aria-label="重命名"
                onClick={() => setRenaming(folder)}
                className={ICON_BUTTON}
              >
                <PenIcon size={12} />
              </button>
              <button
                type="button"
                aria-label="删除文件夹"
                onClick={() => setConfirming(folder)}
                className={ICON_BUTTON}
              >
                <TrashIcon size={12} />
              </button>
            </div>
          </div>

          {open && kids.length > 0 && renderRows(folder.id, depth + 1)}
        </div>
      );
    });
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <button
        type="button"
        onClick={() => setCreating({ parentId: null })}
        className="folder-create shrink-0"
      >
        <PlusIcon size={13} />
        新建文件夹
      </button>

      <div className="rail-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden pb-1">
        {renderRows(null, 0)}
      </div>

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
    </div>
  );
}

export { ROW };
