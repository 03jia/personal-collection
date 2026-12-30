export const MAX_NEXT_PATH_LENGTH = 500;

/** 只传完整的筛选条件。搜索词过长时仍能回到原页面及其余筛选。 */
export function listReturnPath(path: string, query: string) {
  if (path.length + query.length <= MAX_NEXT_PATH_LENGTH) return path + query;
  const filters = new URLSearchParams(query);
  filters.delete("q");
  const shorter = filters.size ? path + "?" + filters : path;
  return shorter.length <= MAX_NEXT_PATH_LENGTH ? shorter : path;
}

/** 快速收藏优先保留完整链接，避免半截网址仍能被收藏。 */
export function saveReturnPath(url: string, title: string, reenter = false) {
  const query = new URLSearchParams();
  if (url) query.set("url", url);
  else if (reenter) query.set("reenter", "1");
  if (title) query.set("title", title);
  const path = () => query.size ? `/save?${query}` : "/save";
  if (path().length <= MAX_NEXT_PATH_LENGTH) return path();
  query.delete("title");
  return path().length <= MAX_NEXT_PATH_LENGTH ? path() : "/save?reenter=1";
}
