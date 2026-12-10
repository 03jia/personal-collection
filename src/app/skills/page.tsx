import { requirePageUser } from "@/features/auth/actions";
import { loadCollectionPageData } from "@/features/collection/page-data";
import { SkillsView } from "@/features/skills/components/skills-view";
import { countPartialBookmarks, listExternalIds } from "@/server/db/bookmarks";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function SkillsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePageUser();
  const params = await searchParams;
  const [data, savedExternalIds, partialCount] = await Promise.all([
    loadCollectionPageData(user.id, "skill", params),
    listExternalIds(user.id, "skill"),
    countPartialBookmarks(user.id, "skill"),
  ]);

  return (
    <SkillsView
      key={user.id}
      userId={user.id}
      email={user.email}
      {...data}
      savedExternalIds={savedExternalIds}
      partialCount={partialCount}
    />
  );
}
