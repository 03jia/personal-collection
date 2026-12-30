import { requirePageUser } from "@/features/auth/actions";
import { loadCollectionPageData } from "@/features/collection/page-data";
import { collectionReturnPath } from "@/features/collection/url-state";
import { PromptsView } from "@/features/prompts/components/prompts-view";

export const metadata = { title: "Prompts" };
export const dynamic = "force-dynamic";

export default async function PromptsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const user = await requirePageUser(collectionReturnPath(params, "prompt"));
  const data = await loadCollectionPageData(user.id, "prompt", params);
  return <PromptsView key={user.id} userId={user.id} email={user.email} isDemo={Boolean(user.isDemo)} {...data} />;
}
