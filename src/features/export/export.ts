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

function* jsonRows<T>(rows: T[], project: (row: T) => object) {
  for (const [index, row] of rows.entries()) {
    yield (index ? ",\n    " : "\n    ") + JSON.stringify(project(row));
  }
}

function* jsonParts(input: ExportInput) {
  yield `{\n  "version": 2,\n  "exportedAt": ${JSON.stringify(input.exportedAt.toISOString())},\n`;
  yield `  "user": ${JSON.stringify({ email: input.email })},\n`;
  yield '  "folders": [';
  yield* jsonRows(input.folders, (folder) => ({
    id: folder.id,
    kind: folder.kind,
    name: folder.name,
    parentId: folder.parentId,
    position: folder.position,
  }));
  yield '\n  ],\n  "bookmarks": [';
  yield* jsonRows(input.bookmarks, (item) => ({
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
  }));
  yield '\n  ],\n  "memos": [';
  yield* jsonRows(input.memos, (item) => ({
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
  }));
  yield "\n  ]\n}";
}

export function buildJsonExport(input: ExportInput): string {
  return Array.from(jsonParts(input)).join("");
}

/**
 * Netscape 书签格式，保留文件夹层级，可被浏览器直接导入。
 * 浏览器书签只承载网址，因此只导出网站收藏。Skills 与 Prompts 只在 JSON 中保留。
 */
function* htmlParts(input: ExportInput) {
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

  function* render(parentId: string | null, depth: number): Generator<string> {
    const pad = "    ".repeat(depth);

    for (const folder of childFolders.get(parentId) ?? []) {
      yield `${pad}<DT><H3>${escapeHtml(folder.name)}</H3>\n${pad}<DL><p>\n`;
      yield* render(folder.id, depth + 1);
      yield `${pad}</DL><p>\n`;
    }

    for (const item of folderBookmarks.get(parentId) ?? []) {
      const added = Math.floor(new Date(item.createdAt).getTime() / 1000);
      yield `${pad}<DT><A HREF="${escapeHtml(item.url)}" ADD_DATE="${added}">${escapeHtml(item.title)}</A>\n`;
    }
  }

  yield [
    "<!DOCTYPE NETSCAPE-Bookmark-file-1>",
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    "<TITLE>Bookmarks</TITLE>",
    "<H1>Bookmarks</H1>",
    "<DL><p>",
    "",
  ].join("\n");
  yield* render(null, 1);
  yield "</DL><p>\n";
}

export function buildBookmarksHtml(input: ExportInput): string {
  return Array.from(htmlParts(input)).join("");
}

/** 按下载速度分批编码，避免在内存中同时保留完整数据、字符串和 UTF-8 副本。 */
export function streamExport(format: ExportFormat, input: ExportInput) {
  const parts = format === "html" ? htmlParts(input) : jsonParts(input);
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      let chunk = "";
      while (chunk.length < 32 * 1024) {
        const part = parts.next();
        if (part.done) {
          if (chunk) controller.enqueue(encoder.encode(chunk));
          controller.close();
          return;
        }
        chunk += part.value;
      }
      controller.enqueue(encoder.encode(chunk));
    },
    cancel() {
      parts.return(undefined);
    },
  });
}

export function exportFilename(format: ExportFormat, date: Date): string {
  return `collection-${date.toISOString().slice(0, 10)}.${format}`;
}
