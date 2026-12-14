import { requirePageUser } from "@/features/auth/actions";
import { QuickSave } from "@/features/sites/components/quick-save";
import { listFolders } from "@/server/db/folders";
import { listTags } from "@/server/db/tags";

export const metadata = { title: "保存收藏" };
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function SavePage({
  searchParams,
}: {
  searchParams: Promise<{ url?: string | string[]; title?: string | string[] }>;
}) {
  const params = await searchParams;
  const url = typeof params.url === "string" ? params.url.slice(0, 2000) : "";
  const title = typeof params.title === "string" ? params.title.slice(0, 200) : "";

  const query = new URLSearchParams();
  if (url) query.set("url", url);
  if (title) query.set("title", title);
  const queryString = query.toString();
  const returnTo = queryString ? `/save?${queryString}` : "/save";

  const user = await requirePageUser(returnTo);
  const [folders, tags] = await Promise.all([
    listFolders(user.id, "site"),
    listTags(user.id, "site"),
  ]);

  return (
    <QuickSave
      userId={user.id}
      url={url}
      title={title}
      folders={folders}
      tagSuggestions={tags.map((item) => item.name)}
    />
  );
}
