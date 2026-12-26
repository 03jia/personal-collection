import { requirePageUser } from "@/features/auth/actions";
import { loadCollectionPageData } from "@/features/collection/page-data";
import { TermsView } from "@/features/terms/components/terms-view";

export const dynamic = "force-dynamic";

export default async function TermsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePageUser();
  const data = await loadCollectionPageData(user.id, "term", await searchParams);
  return <TermsView key={user.id} userId={user.id} email={user.email} isDemo={Boolean(user.isDemo)} {...data} />;
}
