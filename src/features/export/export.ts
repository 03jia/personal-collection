import type { Bookmark, ExportedFolder } from "@/server/db/bookmarks";
import type { Memo } from "@/server/db/memos";

export type ExportFormat = "json" | "html";

export type ExportInput = {
  email: string;
  folders: ExportedFolder[];
  bookmarks: Bookmark[];
  memos: Memo[];
  exportedAt: Date;
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildJsonExport(input: ExportInput): string {
  return JSON.stringify(
    {
      version: 2,
      exportedAt: input.exportedAt.toISOString(),
      user: { email: input.email },
      folders: input.folders.map((folder) => ({
        id: folder.id,
        kind: folder.kind,
        name: folder.name,
        parentId: folder.parentId,
        position: folder.position,
      })),
      bookmarks: input.bookmarks.map((item) => ({
        id: item.id,
        kind: item.kind,
        externalId: item.externalId,
        folderId: item.folderId,
        url: item.url,
        title: item.title,
        summary: item.summary,
        note: item.note,
        tags: item.tags,
        siteName: item.siteName,
        faviconUrl: item.faviconUrl,
        coverUrl: item.coverUrl,
        meta: item.meta,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      })),
      memos: input.memos.map((item) => ({
        id: item.id,
        title: item.title,
        body: item.body,
        sourceUrl: item.sourceUrl,
        tags: item.tags,
        status: item.status,
        doneAt: item.doneAt,
        pinnedAt: item.pinnedAt,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      })),
    },
    null,
    2,
  );
}

/**
 * Netscape 书签格式，保留文件夹层级，可被浏览器直接导入。
 * 浏览器书签只承载网址，因此只导出网站收藏；Skills 只在 JSON 中保留。
 */
export function buildBookmarksHtml(input: ExportInput): string {
  const siteFolders = input.folders.filter((folder) => folder.kind === "site");
  const siteBookmarks = input.bookmarks.filter((item) => item.kind === "site");

  const childFolders = new Map<string | null, ExportedFolder[]>();
  for (const folder of siteFolders) {
    const list = childFolders.get(folder.parentId) ?? [];
    list.push(folder);
    childFolders.set(folder.parentId, list);
  }

  const folderBookmarks = new Map<string | null, Bookmark[]>();
  for (const item of siteBookmarks) {
    const list = folderBookmarks.get(item.folderId) ?? [];
    list.push(item);
    folderBookmarks.set(item.folderId, list);
  }

  function render(parentId: string | null, depth: number): string[] {
    const pad = "    ".repeat(depth);
    const lines: string[] = [];

    for (const folder of childFolders.get(parentId) ?? []) {
      lines.push(`${pad}<DT><H3>${escapeHtml(folder.name)}</H3>`);
      lines.push(`${pad}<DL><p>`);
      lines.push(...render(folder.id, depth + 1));
      lines.push(`${pad}</DL><p>`);
    }

    for (const item of folderBookmarks.get(parentId) ?? []) {
      const added = Math.floor(new Date(item.createdAt).getTime() / 1000);
      lines.push(
        `${pad}<DT><A HREF="${escapeHtml(item.url)}" ADD_DATE="${added}">${escapeHtml(item.title)}</A>`,
      );
    }

    return lines;
  }

  return [
    "<!DOCTYPE NETSCAPE-Bookmark-file-1>",
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    "<TITLE>Bookmarks</TITLE>",
    "<H1>Bookmarks</H1>",
    "<DL><p>",
    ...render(null, 1),
    "</DL><p>",
    "",
  ].join("\n");
}

export function exportFilename(format: ExportFormat, date: Date): string {
  return `collection-${date.toISOString().slice(0, 10)}.${format}`;
}
