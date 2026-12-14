import { UNFILED } from "./folders";
import {
  collectionCacheKey,
  parseCollectionUrlState,
  toCollectionQuery,
  type CollectionQuery,
  type CollectionUrlState,
} from "./url-state";
import { COLLECTION_MEMORY_LIMIT, COLLECTION_PAGE_SIZE, type CollectionKind } from "@/lib/kinds";
import { countBookmarks, listBookmarks, listCollectionDataset } from "@/server/db/bookmarks";
import { getCollectionOverview } from "@/server/db/folders";
import { countMemos } from "@/server/db/memos";
import { listTags } from "@/server/db/tags";
import { getPublicSettings } from "@/server/db/user-settings";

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

  const [overview, tags, settings, memosInbox] = await Promise.all([
    getCollectionOverview(userId, kind),
    listTags(userId, kind),
    getPublicSettings(userId),
    countMemos({ userId, status: "inbox" }),
  ]);
  const { folders, unfiledCount, stats } = overview;

  const folder =
    parsed.folder && parsed.folder !== UNFILED && !folders.some((item) => item.id === parsed.folder)
      ? null
      : parsed.folder;
  const initialUrlState: CollectionUrlState = { ...parsed, folder };
  if (kind === "skill") {
    initialUrlState.tab = parsed.tab ?? (stats.total > 0 ? "library" : "discover");
  }
  const query = toCollectionQuery(initialUrlState, folders, kind);

  const initialBookmarks = await loadInitialBookmarks(userId, query, stats.total);

  return {
    folders,
    tags,
    unfiledCount,
    stats,
    settings,
    memosInbox,
    ...initialBookmarks,
    initialFetchedAt: Date.now(),
    initialKey: collectionCacheKey(userId, query),
    initialUrlState,
  };
}
