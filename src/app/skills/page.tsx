import { requirePageUser } from "@/features/auth/actions";
import { SkillsView } from "@/features/skills/components/skills-view";
import {
  countArchived,
  countUnfiled,
  getStats,
  listBookmarks,
  listFolders,
  listTags,
} from "@/server/db/bookmarks";

export const dynamic = "force-dynamic";

export default async function SkillsPage() {
  const user = await requirePageUser();
  const kind = "skill" as const;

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
    <SkillsView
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
