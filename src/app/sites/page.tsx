import { requirePageUser } from "@/features/auth/actions";
import { loadCollectionPageData } from "@/features/collection/page-data";
import { collectionReturnPath } from "@/features/collection/url-state";
import { CollectionView } from "@/features/sites/components/collection-view";

export const metadata = { title: "网站收藏" };
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function SitesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const user = await requirePageUser(collectionReturnPath(params, "site"));
  const data = await loadCollectionPageData(user.id, "site", params);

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
