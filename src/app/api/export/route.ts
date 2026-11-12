import { buildJsonExport, buildNetscapeHtml } from "@/features/collection/export";
import { isCollectionKind } from "@/lib/kinds";
import { getSessionUser } from "@/server/auth/session";
import { listBookmarks, listFolders } from "@/server/db/bookmarks";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return new Response("未登录", { status: 401 });

  const { searchParams } = new URL(request.url);
  const kind = searchParams.get("kind") ?? "site";
  const format = searchParams.get("format") ?? "html";

  if (!isCollectionKind(kind)) return new Response("分类不正确", { status: 400 });
  if (format !== "html" && format !== "json") {
    return new Response("导出格式不正确", { status: 400 });
  }

  const [folders, active, archived] = await Promise.all([
    listFolders(user.id, kind),
    listBookmarks({ userId: user.id, kind, archived: false }),
    listBookmarks({ userId: user.id, kind, archived: true }),
  ]);

  const date = new Date().toISOString().slice(0, 10);
  const filename = `${kind}-${date}.${format}`;
  const content =
    format === "html"
      ? buildNetscapeHtml(active, folders)
      : buildJsonExport(kind, [...active, ...archived], folders);

  return new Response(content, {
    headers: {
      "Content-Type":
        format === "html" ? "text/html; charset=utf-8" : "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
