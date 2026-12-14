import type { Bookmark, SortKey } from "@/server/db/bookmarks";
import type { CollectionQuery } from "./url-state";
import { UNFILED } from "./folders";

// 与数据库 ILIKE '%关键词%' 对齐。按 % 拆成顺序查找的片段，避免连续通配符回溯。
function keywordMatcher(keyword: string) {
  const pattern = `%${keyword}%`;
  const parts: RegExp[] = [];
  let fragment = "";
  let escaped = false;
  for (const ch of pattern) {
    if (!escaped && ch === "\\") {
      escaped = true;
      continue;
    }
    if (!escaped && ch === "%") {
      if (fragment) parts.push(new RegExp(fragment, "isu"));
      fragment = "";
    } else {
      fragment += !escaped && ch === "_" ? "." : ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }
    escaped = false;
  }
  if (fragment) parts.push(new RegExp(fragment + "$", "isu"));
  return (value: unknown) => {
    if (typeof value !== "string") return false;
    let start = 0;
    for (const part of parts) {
      const match = part.exec(value.slice(start));
      if (!match) return false;
      start += match.index + match[0].length;
    }
    return true;
  };
}

/** 服务端已按数据库的 title、id 升序返回，避免浏览器排序规则改变中文标题顺序。 */
export function sortCollection(items: Bookmark[], sort: SortKey) {
  if (sort === "title") return items;
  const direction = sort === "oldest" ? 1 : -1;
  const field = sort === "updated" ? "updatedAt" : "createdAt";
  return [...items].sort((a, b) => {
    const order = sort === "installs"
      ? Number(a.meta.installs ?? -1) - Number(b.meta.installs ?? -1)
      : a[field].localeCompare(b[field]);
    return direction * (order || a.id.localeCompare(b.id));
  });
}

export function groupCollection(items: Bookmark[]) {
  const groups = new Map<string, Bookmark[]>();
  for (const item of items) {
    const id = item.folderId ?? UNFILED;
    const group = groups.get(id);
    if (group) group.push(item);
    else groups.set(id, [item]);
  }
  return groups;
}

export function filterCollection(sorted: Bookmark[], query: CollectionQuery) {
  const folders = query.folderIds && new Set(query.folderIds);
  const matches = query.q.trim() ? keywordMatcher(query.q.trim()) : null;
  return sorted.filter((item) => {
    if (item.kind !== query.kind) return false;
    if (query.unfiled ? item.folderId !== null : folders && !folders.has(item.folderId ?? "")) return false;
    if (query.tag && !item.tags.includes(query.tag)) return false;
    if (query.partialOnly && String(item.meta.partial) !== "true") return false;
    return !matches || [
      item.title, item.summary, item.note, item.url, item.siteName, item.meta.source, item.meta.skillId, ...item.tags,
    ].some(matches);
  });
}
