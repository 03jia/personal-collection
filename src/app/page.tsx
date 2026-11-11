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

export default async function HomePage() {
  const user = await requirePageUser();

  const [bookmarks, archived, folders, tags, unfiled, archivedCount, stats] = await Promise.all([
    listBookmarks({ userId: user.id, archived: false }),
    listBookmarks({ userId: user.id, archived: true }),
    listFolders(user.id),
    listTags(user.id),
    countUnfiled(user.id),
    countArchived(user.id),
    getStats(user.id),
  ]);

  return (
    <CollectionView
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
