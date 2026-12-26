import { keywordMatcher } from "@/lib/keyword-matcher";
import type { Bookmark, SortKey } from "@/server/db/bookmarks";
import type { CollectionQuery } from "./url-state";
import { UNFILED } from "./folders";

// 数据集写入时总是生成新数组。全局搜索与列表共用最近一次排序，旧快照可被回收。
const order = new WeakMap<Bookmark[], { sort: SortKey; rows: Bookmark[] }>();

/** 服务端已按数据库的 title、id 升序返回，避免浏览器排序规则改变中文标题顺序。 */
export function sortCollection(items: Bookmark[], sort: SortKey) {
  if (sort === "title") return items;
  const cached = order.get(items);
  if (cached?.sort === sort) return cached.rows;
  const direction = sort === "oldest" ? 1 : -1;
  const field = sort === "updated" ? "updatedAt" : "createdAt";
  const rows = [...items].sort((a, b) => {
    const order = sort === "installs"
      ? Number(a.meta.installs ?? -1) - Number(b.meta.installs ?? -1)
      : a[field].localeCompare(b[field]);
    return direction * (order || a.id.localeCompare(b.id));
  });
  order.set(items, { sort, rows });
  return rows;
}

export function groupCollection<T extends Pick<Bookmark, "folderId">>(items: T[]) {
  const groups = new Map<string, T[]>();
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
    return !matches || matches(item.title) || matches(item.summary) || matches(item.note) ||
      matches(item.url) || matches(item.siteName) || matches(item.meta.source) ||
      matches(item.meta.skillId) || item.tags.some(matches) ||
      (item.kind === "term" && (
        matches(item.meta.en) || matches(item.meta.whenToUse) || matches(item.meta.caution) ||
        matches(item.meta.example) || (Array.isArray(item.meta.aliases) && item.meta.aliases.some(matches)) ||
        (Array.isArray(item.meta.related) && item.meta.related.some(matches))
      ));
  });
}
