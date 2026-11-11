"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronIcon, FolderIcon, PenIcon, PlusIcon, TrashIcon } from "@/components/icons";
import { cn } from "@/lib/utils";
import type { CollectionKind } from "@/lib/kinds";
import type { Folder } from "@/server/db/bookmarks";
import { createFolderAction, deleteFolderAction, renameFolderAction } from "../actions";
import { Confirm } from "./collection-view";

export const UNFILED = "__unfiled";

export type FolderOption = Pick<Folder, "id" | "name" | "parentId" | "count">;

function groupByParent(folders: FolderOption[]) {
  const ids = new Set(folders.map((folder) => folder.id));
  const children = new Map<string | null, FolderOption[]>();
  for (const folder of folders) {
    const parent = folder.parentId && ids.has(folder.parentId) ? folder.parentId : null;
    const list = children.get(parent) ?? [];
    list.push(folder);
    children.set(parent, list);
  }
  return children;
}

export function collectSubtreeIds(folders: FolderOption[], rootId: string): Set<string> {
  const children = groupByParent(folders);
  const ids = new Set<string>();
  const stack = [rootId];
  while (stack.length > 0) {
    const current = stack.pop()!;
    ids.add(current);
    for (const child of children.get(current) ?? []) stack.push(child.id);
  }
  return ids;
}

export function folderPathOf(folders: FolderOption[], id: string): FolderOption[] {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const path: FolderOption[] = [];
  let current = byId.get(id);
  const guard = new Set<string>();
  while (current && !guard.has(current.id)) {
    path.unshift(current);
    guard.add(current.id);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return path;
}

export function folderRowsInTreeOrder(folders: FolderOption[]) {
  const children = groupByParent(folders);
  const rows: { id: string; name: string; depth: number }[] = [];
  function visit(parentId: string | null, depth: number) {
    for (const folder of children.get(parentId) ?? []) {
      rows.push({ id: folder.id, name: folder.name, depth });
      visit(folder.id, depth + 1);
    }
  }
  visit(null, 0);
  return rows;
}

const ROW =
  "group/row flex h-8 items-center gap-1.5 rounded-[6px] pr-1 text-[12.5px] transition-colors";
const ICON_BUTTON =
  "grid size-5 shrink-0 place-items-center rounded-[4px] text-muted opacity-0 transition-all hover:bg-surface hover:text-ink group-hover/row:opacity-100 focus-visible:opacity-100 max-md:opacity-100";

export function FolderRail({
  kind,
  folders,
  selected,
  onSelect,
}: {
  kind: CollectionKind;
  folders: FolderOption[];
  selected: string | null;
  onSelect: (id: string | null) => void;
}) {
  const router = useRouter();
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [creating, setCreating] = useState<{ parentId: string | null } | null>(null);
  const [draft, setDraft] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [confirming, setConfirming] = useState<FolderOption | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const children = useMemo(() => groupByParent(folders), [folders]);

  async function submitCreate(parentId: string | null) {
    if (submittingRef.current) return;
    const name = draft.trim();
    if (!name) {
      setCreating(null);
      setDraft("");
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const result = await createFolderAction(kind, name, parentId);
      if (!result.ok) return toast.error(result.message);
      setCreating(null);
      setDraft("");
      if (parentId) setExpanded((prev) => new Set(prev).add(parentId));
      onSelect(result.id);
      router.refresh();
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  async function submitRename(id: string) {
    if (submittingRef.current) return;
    const name = renameDraft.trim();
    if (!name) {
      setRenaming(null);
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const result = await renameFolderAction(id, name);
      if (!result.ok) return toast.error(result.message);
      setRenaming(null);
      router.refresh();
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  async function submitDelete(folder: FolderOption) {
    const result = await deleteFolderAction(folder.id);
    setConfirming(null);
    if (!result.ok) return toast.error(result.message);
    if (selected === folder.id) onSelect(null);
    toast.success(`已删除「${folder.name}」，其中收藏移到未归档`);
    router.refresh();
  }

  function renderRows(parentId: string | null, depth: number): React.ReactNode {
    return (children.get(parentId) ?? []).map((folder) => {
      const kids = children.get(folder.id) ?? [];
      const open = expanded.has(folder.id);
      const active = selected === folder.id;

      return (
        <div key={folder.id}>
          <div className={cn(ROW, active ? "bg-subtle" : "hover:bg-subtle/55")}>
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

            {renaming === folder.id ? (
              <input
                autoFocus
                value={renameDraft}
                disabled={submitting}
                onChange={(event) => setRenameDraft(event.target.value)}
                onBlur={() => submitRename(folder.id)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") submitRename(folder.id);
                  if (event.key === "Escape") setRenaming(null);
                }}
                maxLength={24}
                className="h-6 min-w-0 flex-1 rounded-[4px] border border-border bg-surface px-1.5 text-[12.5px] outline-none"
              />
            ) : (
              <button
                type="button"
                onClick={() => onSelect(folder.id)}
                className={cn(
                  "flex min-w-0 flex-1 items-center gap-1.5 py-1 text-left",
                  active ? "font-medium text-ink" : "text-muted hover:text-ink",
                )}
              >
                <FolderIcon size={12} className="shrink-0 opacity-70" />
                <span className="truncate">{folder.name}</span>
              </button>
            )}

            <span className="font-mono text-[10px] text-muted/70">{folder.count}</span>
            <div className="flex">
              <button
                type="button"
                aria-label="重命名"
                onClick={() => {
                  setRenaming(folder.id);
                  setRenameDraft(folder.name);
                }}
                className={ICON_BUTTON}
              >
                <PenIcon size={10} />
              </button>
              <button
                type="button"
                aria-label="删除文件夹"
                onClick={() => setConfirming(folder)}
                className={ICON_BUTTON}
              >
                <TrashIcon size={10} />
              </button>
            </div>
          </div>

          {open && kids.length > 0 && renderRows(folder.id, depth + 1)}

          {creating?.parentId === folder.id && (
            <input
              autoFocus
              value={draft}
              disabled={submitting}
              onChange={(event) => setDraft(event.target.value)}
              onBlur={() => submitCreate(folder.id)}
              onKeyDown={(event) => {
                if (event.key === "Enter") submitCreate(folder.id);
                if (event.key === "Escape") {
                  setCreating(null);
                  setDraft("");
                }
              }}
              maxLength={24}
              placeholder="文件夹名称"
              className="ml-6 mt-1 h-7 w-[calc(100%-1.5rem)] rounded-[5px] border border-border bg-surface px-2 text-[12px] outline-none placeholder:text-muted/60"
            />
          )}
        </div>
      );
    });
  }

  return (
    <div>
      {renderRows(null, 0)}

      {creating?.parentId === null && (
        <input
          autoFocus
          value={draft}
          disabled={submitting}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => submitCreate(null)}
          onKeyDown={(event) => {
            if (event.key === "Enter") submitCreate(null);
            if (event.key === "Escape") {
              setCreating(null);
              setDraft("");
            }
          }}
          maxLength={24}
          placeholder="文件夹名称"
          className="mt-1 h-7 w-full rounded-[5px] border border-border bg-surface px-2 text-[12px] outline-none placeholder:text-muted/60"
        />
      )}

      <button
        type="button"
        onClick={() => {
          setCreating({ parentId: null });
          setDraft("");
        }}
        className="mt-1 flex h-8 w-full items-center gap-1.5 rounded-[6px] px-2 text-[12px] text-muted transition-colors hover:bg-subtle/60 hover:text-ink"
      >
        <PlusIcon size={11} />
        新建文件夹
      </button>

      {confirming && (
        <Confirm
          title="删除文件夹"
          message={`「${confirming.name}」及其子文件夹会被删除，里面的收藏会移到未归档。`}
          onCancel={() => setConfirming(null)}
          onConfirm={() => submitDelete(confirming)}
        />
      )}
    </div>
  );
}

export { ROW };
