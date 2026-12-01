import { requirePageUser } from "@/features/auth/actions";
import { UNFILED } from "@/features/collection/folders";
import {
  collectionCacheKey,
  parseCollectionUrlState,
  toCollectionQuery,
  type CollectionUrlState,
} from "@/features/collection/url-state";
import { CollectionView } from "@/features/sites/components/collection-view";
import { COLLECTION_PAGE_SIZE } from "@/lib/kinds";
import {
  countBookmarks,
  countUnfiled,
  getStats,
  listBookmarks,
} from "@/server/db/bookmarks";
import { listFolders } from "@/server/db/folders";
import { countMemos } from "@/server/db/memos";
import { listTags } from "@/server/db/tags";
import { getPublicSettings } from "@/server/db/user-settings";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function SitesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePageUser();
  const kind = "site" as const;
  const parsed = parseCollectionUrlState(await searchParams, kind);

  const [folders, tags, unfiled, stats, settings, memosInbox] = await Promise.all([
    listFolders(user.id, kind),
    listTags(user.id, kind),
    countUnfiled(user.id, kind),
    getStats(user.id, kind),
    getPublicSettings(user.id),
    countMemos({ userId: user.id, status: "inbox" }),
  ]);

  const folder =
    parsed.folder && parsed.folder !== UNFILED && !folders.some((item) => item.id === parsed.folder)
      ? null
      : parsed.folder;
  const urlState: CollectionUrlState = { ...parsed, folder };
  const query = toCollectionQuery(urlState, folders, kind);

  const [bookmarks, total] = await Promise.all([
    listBookmarks({ userId: user.id, ...query, limit: COLLECTION_PAGE_SIZE }),
    countBookmarks({ userId: user.id, ...query }),
  ]);

  return (
    <CollectionView
      key={user.id}
      userId={user.id}
      kind={kind}
      email={user.email}
      settings={settings}
      initialItems={bookmarks}
      initialTotal={total}
      initialKey={collectionCacheKey(user.id, query)}
      initialUrlState={urlState}
      folders={folders}
      tags={tags}
      unfiledCount={unfiled}
      memosInbox={memosInbox}
      stats={stats}
    />
  );
}
