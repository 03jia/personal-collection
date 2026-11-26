import { requirePageUser } from "@/features/auth/actions";
import { SkillsView } from "@/features/skills/components/skills-view";
import { COLLECTION_PAGE_SIZE } from "@/lib/kinds";
import {
  countBookmarks,
  countPartialBookmarks,
  countUnfiled,
  getStats,
  listBookmarks,
  listExternalIds,
  listFolders,
  listTags,
} from "@/server/db/bookmarks";
import { getPublicSettings } from "@/server/db/user-settings";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function SkillsPage() {
  const user = await requirePageUser();
  const kind = "skill" as const;

  const [
    bookmarks,
    total,
    folders,
    tags,
    unfiled,
    stats,
    savedExternalIds,
    partialCount,
    settings,
  ] = await Promise.all([
    listBookmarks({ userId: user.id, kind, sort: "updated", limit: COLLECTION_PAGE_SIZE }),
    countBookmarks({ userId: user.id, kind }),
    listFolders(user.id, kind),
    listTags(user.id, kind),
    countUnfiled(user.id, kind),
    getStats(user.id, kind),
    listExternalIds(user.id, kind),
    countPartialBookmarks(user.id, kind),
    getPublicSettings(user.id),
  ]);

  return (
    <SkillsView
      email={user.email}
      settings={settings}
      initialItems={bookmarks}
      initialTotal={total}
      folders={folders}
      tags={tags}
      unfiledCount={unfiled}
      stats={stats}
      savedExternalIds={savedExternalIds}
      partialCount={partialCount}
    />
  );
}
