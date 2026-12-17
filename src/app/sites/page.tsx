import { requirePageUser } from "@/features/auth/actions";
import { loadCollectionPageData } from "@/features/collection/page-data";
import { CollectionView } from "@/features/sites/components/collection-view";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function SitesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePageUser();
  const data = await loadCollectionPageData(user.id, "site", await searchParams);

  return (
    <CollectionView
      key={user.id}
      userId={user.id}
      kind="site"
      email={user.email}
      isDemo={Boolean(user.isDemo)}
      {...data}
    />
  );
}
