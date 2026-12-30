import { requirePageUser } from "@/features/auth/actions";
import { loadCollectionPageData } from "@/features/collection/page-data";
import { collectionReturnPath } from "@/features/collection/url-state";
import { TermsView } from "@/features/terms/components/terms-view";

export const metadata = { title: "AI 术语库" };
export const dynamic = "force-dynamic";

export default async function TermsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const user = await requirePageUser(collectionReturnPath(params, "term"));
  const data = await loadCollectionPageData(user.id, "term", params);
  return <TermsView key={user.id} userId={user.id} email={user.email} isDemo={Boolean(user.isDemo)} {...data} />;
}
