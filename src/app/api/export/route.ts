import { NextResponse } from "next/server";
import { redirect } from "next/navigation";
import { readBackup } from "@/server/db/backup";
import { DEMO_READONLY_MESSAGE } from "@/server/auth/demo";
import { getSessionUser } from "@/server/auth/session";
import { ACCOUNT_CHANGED } from "@/lib/read-api";
import {
  streamExport,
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

  const params = new URL(request.url).searchParams;
  if (params.get("expectedUserId") !== user.id) {
    return new Response(ACCOUNT_CHANGED.message + "。请从「我的」重新打开数据备份。", {
      status: 401, headers: { "cache-control": "private, no-store, max-age=0" },
    });
  }
  const format: ExportFormat = params.get("format") === "html" ? "html" : "json";

  const { folders, bookmarks, memos } = await readBackup(user.id, format);
  const exportedAt = new Date();
  const input = { email: user.email, folders, bookmarks, memos, exportedAt };
  const body = streamExport(format, input);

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
