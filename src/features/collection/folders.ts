import type { Folder } from "@/server/db/bookmarks";

export const UNFILED = "__unfiled";

export type FolderOption = Pick<Folder, "id" | "name" | "parentId" | "count">;

export function groupByParent(folders: FolderOption[]) {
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
  function visit(parentId: string | null, depth: number, parentPath: string) {
    for (const folder of children.get(parentId) ?? []) {
      const path = parentPath ? `${parentPath} / ${folder.name}` : folder.name;
      rows.push({ id: folder.id, name: folder.name, depth, path });
      visit(folder.id, depth + 1, path);
    }
  }
  visit(null, 0, "");
  return rows;
}
