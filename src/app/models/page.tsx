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

export const dynamic = "force-dynamic";

const PAGE_SIZE = 60;

export default async function ModelsPage() {
  const user = await requirePageUser();
  const kind = "model" as const;

  const [bookmarks, total, folders, tags, unfiled, archivedCount, stats] = await Promise.all([
    listBookmarks({ userId: user.id, kind, archived: false, sort: "recent", limit: PAGE_SIZE }),
    countBookmarks({ userId: user.id, kind, archived: false }),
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
