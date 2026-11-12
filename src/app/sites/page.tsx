import { requirePageUser } from "@/features/auth/actions";
import { CollectionView } from "@/features/sites/components/collection-view";
import {
  countArchived,
  countBookmarks,
  countUnfiled,
  getStats,
  listBookmarks,
  listFolders,
  listTags,
} from "@/server/db/bookmarks";
import { getPublicSettings } from "@/server/db/user-settings";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const PAGE_SIZE = 15;

export default async function SitesPage() {
  const user = await requirePageUser();
  const kind = "site" as const;

  const [bookmarks, total, folders, tags, unfiled, archivedCount, stats, settings] =
    await Promise.all([
      listBookmarks({ userId: user.id, kind, archived: false, sort: "recent", limit: PAGE_SIZE }),
      countBookmarks({ userId: user.id, kind, archived: false }),
      listFolders(user.id, kind),
      listTags(user.id, kind),
      countUnfiled(user.id, kind),
      countArchived(user.id, kind),
      getStats(user.id, kind),
      getPublicSettings(user.id),
    ]);

  return (
    <CollectionView
      kind={kind}
      email={user.email}
      settings={settings}
      initialItems={bookmarks}
      initialTotal={total}
      folders={folders}
      tags={tags}
      unfiledCount={unfiled}
      archivedCount={archivedCount}
      stats={stats}
    />
  );
}
