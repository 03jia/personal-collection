import { requirePageUser } from "@/features/auth/actions";
import { CollectionView } from "@/features/sites/components/collection-view";
import {
  countArchived,
  countUnfiled,
  getStats,
  listBookmarks,
  listFolders,
  listTags,
} from "@/server/db/bookmarks";

export const dynamic = "force-dynamic";

export default async function SitesPage() {
  const user = await requirePageUser();
  const kind = "site" as const;

  const [bookmarks, archived, folders, tags, unfiled, archivedCount, stats] = await Promise.all([
    listBookmarks({ userId: user.id, kind, archived: false }),
    listBookmarks({ userId: user.id, kind, archived: true }),
    listFolders(user.id, kind),
    listTags(user.id, kind),
    countUnfiled(user.id, kind),
    countArchived(user.id, kind),
    getStats(user.id, kind),
  ]);

  return (
    <CollectionView
      kind={kind}
      email={user.email}
      bookmarks={bookmarks}
      archived={archived}
      folders={folders}
      tags={tags}
      unfiledCount={unfiled}
      archivedCount={archivedCount}
      stats={stats}
    />
  );
}
