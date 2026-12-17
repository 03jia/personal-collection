import { NextResponse } from "next/server";
import { redirect } from "next/navigation";
import { exportCollection } from "@/server/db/bookmarks";
import { exportMemos } from "@/server/db/memos";
import { DEMO_READONLY_MESSAGE } from "@/server/auth/demo";
import { getSessionUser } from "@/server/auth/session";
import {
  buildBookmarksHtml,
  buildJsonExport,
  exportFilename,
  type ExportFormat,
} from "@/features/export/export";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.isDemo) {
    return NextResponse.json(
      { error: DEMO_READONLY_MESSAGE },
      { status: 403, headers: { "cache-control": "private, no-store, max-age=0" } },
    );
  }

  const format: ExportFormat =
    new URL(request.url).searchParams.get("format") === "html" ? "html" : "json";

  const [{ folders, bookmarks }, memos] = await Promise.all([
    exportCollection(user.id),
    format === "json" ? exportMemos(user.id) : [],
  ]);
  const exportedAt = new Date();
  const input = { email: user.email, folders, bookmarks, memos, exportedAt };
  const body = format === "html" ? buildBookmarksHtml(input) : buildJsonExport(input);

  return new Response(body, {
    headers: {
      "content-type":
        format === "html" ? "text/html; charset=utf-8" : "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="${exportFilename(format, exportedAt)}"`,
      "cache-control": "private, no-store, max-age=0",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox; base-uri 'none'; form-action 'none'",
    },
  });
}
