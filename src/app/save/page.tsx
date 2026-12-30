import { requirePageUser } from "@/features/auth/actions";
import { QuickSave } from "@/features/sites/components/quick-save";
import { listFolders } from "@/server/db/folders";
import { listTags } from "@/server/db/tags";
import { saveReturnPath } from "@/lib/return-path";

export const metadata = { title: "保存收藏" };
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function SavePage({
  searchParams,
}: {
  searchParams: Promise<{ url?: string | string[]; title?: string | string[]; reenter?: string | string[] }>;
}) {
  const params = await searchParams;
  const url = typeof params.url === "string" ? params.url : "";
  const title = typeof params.title === "string" ? params.title.slice(0, 200) : "";
  const reenter = params.reenter === "1";
  const user = await requirePageUser(saveReturnPath(url, title, reenter));
  const [folders, tags] = await Promise.all([
    listFolders(user.id, "site"),
    listTags(user.id, "site"),
  ]);

  return (
    <QuickSave
      key={user.id}
      userId={user.id}
      url={url}
      reenter={reenter}
      title={title}
      folders={folders}
      tagSuggestions={tags.map((item) => item.name)}
    />
  );
}
