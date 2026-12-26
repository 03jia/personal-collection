import type { Folder } from "@/server/db/bookmarks";

export const UNFILED = "__unfiled";

export type FolderOption = Pick<Folder, "id" | "name" | "parentId" | "count">;

export function groupByParent<T extends FolderOption>(folders: T[]) {
  const ids = new Set(folders.map((folder) => folder.id));
  const children = new Map<string | null, T[]>();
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
    if (ids.has(current)) continue;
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
    path.push(current);
    guard.add(current.id);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return path.reverse();
}

export function folderPathLabel(folders: FolderOption[], id: string | null): string {
  if (!id) return "未分类";
  return (
    folderPathOf(folders, id)
      .map((folder) => folder.name)
      .join(" / ") || "未分类"
  );
}

export function folderRowsInTreeOrder(folders: FolderOption[]) {
  const children = groupByParent(folders);
  const rows: { id: string; name: string; depth: number; path: string }[] = [];
  const stack = (children.get(null) ?? []).map(folder => ({ folder, depth: 0, parentPath: "" })).reverse();
  while (stack.length) {
    const { folder, depth, parentPath } = stack.pop()!;
    const path = parentPath ? `${parentPath} / ${folder.name}` : folder.name;
    rows.push({ id: folder.id, name: folder.name, depth, path });
    const kids = children.get(folder.id) ?? [];
    for (let i = kids.length - 1; i >= 0; i--) {
      stack.push({ folder: kids[i], depth: depth + 1, parentPath: path });
    }
  }
  return rows;
}
