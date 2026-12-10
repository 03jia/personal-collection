import { UNFILED } from "./folders";
import {
  collectionCacheKey,
  parseCollectionUrlState,
  toCollectionQuery,
  type CollectionUrlState,
} from "./url-state";
import { COLLECTION_PAGE_SIZE, type CollectionKind } from "@/lib/kinds";
import { countBookmarks, listBookmarks } from "@/server/db/bookmarks";
import { getCollectionOverview } from "@/server/db/folders";
import { countMemos } from "@/server/db/memos";
import { listTags } from "@/server/db/tags";
import { getPublicSettings } from "@/server/db/user-settings";

/**
 * 网站与 Skills 页面共用的首屏取数；调用方须先完成 requirePageUser()。
 * `loadExtra` 放在第二轮与首屏列表并行（Skills 用），让第一轮并发不超过连接池上限 5。
 */
export async function loadCollectionPageData<E extends object = Record<never, never>>(
  userId: string,
  kind: CollectionKind,
  searchParams: Record<string, string | string[] | undefined>,
  loadExtra?: () => Promise<E>,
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

  const [initialItems, initialTotal, extra] = await Promise.all([
    listBookmarks({ userId, ...query, limit: COLLECTION_PAGE_SIZE }),
    countBookmarks({ userId, ...query }),
    loadExtra ? loadExtra() : ({} as E),
  ]);

  return {
    ...extra,
    folders,
    tags,
    unfiledCount,
    stats,
    settings,
    memosInbox,
    initialItems,
    initialTotal,
    initialKey: collectionCacheKey(userId, query),
    initialUrlState,
  };
}
