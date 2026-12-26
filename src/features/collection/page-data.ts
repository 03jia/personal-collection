import { groupByParent, UNFILED } from "./folders";
import {
  collectionCacheKey,
  parseCollectionUrlState,
  toCollectionQuery,
  type CollectionQuery,
  type CollectionUrlState,
} from "./url-state";
import { COLLECTION_MEMORY_LIMIT, COLLECTION_PAGE_SIZE, SITE_PREVIEW_SIZE, type CollectionKind } from "@/lib/kinds";
import { countBookmarks, listBookmarks, listCollectionDataset, listSitePreviews } from "@/server/db/bookmarks";
import { getCollectionOverview } from "@/server/db/folders";
import { countMemos } from "@/server/db/memos";
import { listTags } from "@/server/db/tags";
import { getPublicSettings } from "@/server/db/user-settings";

// 小集合直接带回完整快照。预览数也按 8 个逻辑页封顶，避免大量小文件夹重复读。
const WALL_PREVIEW_BUDGET = 8 * COLLECTION_PAGE_SIZE;

async function loadInitialBookmarks(userId: string, query: CollectionQuery, total: number) {
  const initialDataset = total <= COLLECTION_MEMORY_LIMIT
    ? await listCollectionDataset(userId, query.kind)
    : null;
  if (initialDataset) return { initialDataset, initialItems: [], initialTotal: 0 };

  const [initialItems, initialTotal] = await Promise.all([
    listBookmarks({ userId, ...query, limit: COLLECTION_PAGE_SIZE }),
    countBookmarks({ userId, ...query }),
  ]);
  return { initialItems, initialTotal };
}

/**
 * 网站与 Skills 页面共用的首屏取数；调用方须先完成 requirePageUser()。
 * 完整快照可直接推导 Skills 的额外字段，仅分页回退需另查。
 */
export async function loadCollectionPageData(
  userId: string,
  kind: CollectionKind,
  searchParams: Record<string, string | string[] | undefined>,
) {
  const parsed = parseCollectionUrlState(searchParams, kind);

  // 概览的两条查询完成就可以开始列表查询，不必等待设置、标签或待办计数。
  const collection = getCollectionOverview(userId, kind).then(async overview => {
    const { folders, stats } = overview;
    const folder =
      parsed.folder && parsed.folder !== UNFILED && !folders.some((item) => item.id === parsed.folder)
        ? null
        : parsed.folder;
    const initialUrlState: CollectionUrlState = { ...parsed, folder };
    if (kind === "skill") {
      initialUrlState.tab = parsed.tab ?? (stats.total > 0 ? "library" : "discover");
    }
    const query = toCollectionQuery(initialUrlState, folders, kind);

    const initialKey = collectionCacheKey(userId, query);
    if (kind === "site" && !folder && !query.tag && !query.q && !parsed.all &&
        stats.total > WALL_PREVIEW_BUDGET && stats.total <= COLLECTION_MEMORY_LIMIT) {
      const roots = (groupByParent(folders).get(null) ?? []).filter(root => root.count > 0);
      const groups = roots.length + Number(overview.unfiledCount > 0);
      if (groups * SITE_PREVIEW_SIZE <= WALL_PREVIEW_BUDGET) {
        const initialPreviews = await listSitePreviews(userId, roots.map(root => root.id), query.sort);
        return { ...overview, initialKey, initialUrlState, initialPreviews,
          initialDataset: undefined, initialItems: [], initialTotal: 0 };
      }
    }
    const initialBookmarks = await loadInitialBookmarks(userId, query, stats.total);

    return { ...overview, ...initialBookmarks, initialKey, initialUrlState };
  });
  const [data, tags, settings, memosInbox] = await Promise.all([
    collection,
    listTags(userId, kind),
    getPublicSettings(userId),
    countMemos({ userId, status: "inbox" }),
  ]);
  return { ...data, tags, settings, memosInbox, initialFetchedAt: Date.now() };
}
