import { requirePageUser } from "@/features/auth/actions";
import { loadCollectionPageData } from "@/features/collection/page-data";
import { collectionReturnPath } from "@/features/collection/url-state";
import { SkillsView } from "@/features/skills/components/skills-view";
import { countPartialBookmarks, listExternalIds } from "@/server/db/bookmarks";

export const metadata = { title: "Skills" };
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function SkillsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const user = await requirePageUser(collectionReturnPath(params, "skill"));
  const data = await loadCollectionPageData(user.id, "skill", params);
  const [savedExternalIds, partialCount]: [string[], number] = data.initialDataset ? [[], 0] : await Promise.all([
    listExternalIds(user.id, "skill"),
    countPartialBookmarks(user.id, "skill"),
  ]);

  return <SkillsView key={user.id} userId={user.id} email={user.email} isDemo={Boolean(user.isDemo)} savedExternalIds={savedExternalIds} partialCount={partialCount} {...data} />;
}
