import { UNFILED } from "./folders";
import {
  collectionCacheKey,
  parseCollectionUrlState,
  toCollectionQuery,
  type CollectionUrlState,
} from "./url-state";
import { COLLECTION_PAGE_SIZE, type CollectionKind } from "@/lib/kinds";
import { countBookmarks, countUnfiled, getStats, listBookmarks } from "@/server/db/bookmarks";
import { listFolders } from "@/server/db/folders";
import { countMemos } from "@/server/db/memos";
import { listTags } from "@/server/db/tags";
import { getPublicSettings } from "@/server/db/user-settings";

/** 网站与 Skills 页面共用的首屏取数；调用方须先完成 requirePageUser()。 */
export async function loadCollectionPageData(
  userId: string,
  kind: CollectionKind,
  searchParams: Record<string, string | string[] | undefined>,
) {
  const parsed = parseCollectionUrlState(searchParams, kind);

  const [folders, tags, unfiledCount, stats, settings, memosInbox] = await Promise.all([
    listFolders(userId, kind),
    listTags(userId, kind),
    countUnfiled(userId, kind),
    getStats(userId, kind),
    getPublicSettings(userId),
    countMemos({ userId, status: "inbox" }),
  ]);

  const folder =
    parsed.folder && parsed.folder !== UNFILED && !folders.some((item) => item.id === parsed.folder)
      ? null
      : parsed.folder;
  const initialUrlState: CollectionUrlState = { ...parsed, folder };
  if (kind === "skill") {
    initialUrlState.tab = parsed.tab ?? (stats.total > 0 ? "library" : "discover");
  }
  const query = toCollectionQuery(initialUrlState, folders, kind);

  const [initialItems, initialTotal] = await Promise.all([
    listBookmarks({ userId, ...query, limit: COLLECTION_PAGE_SIZE }),
    countBookmarks({ userId, ...query }),
  ]);

  return {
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
