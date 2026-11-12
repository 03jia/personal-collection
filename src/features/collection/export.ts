import type { CollectionKind } from "@/lib/kinds";
import type { Bookmark, Folder } from "@/server/db/bookmarks";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function folderPaths(folders: Folder[]): Map<string, string[]> {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const paths = new Map<string, string[]>();

  function pathOf(id: string): string[] {
    const cached = paths.get(id);
    if (cached) return cached;
    const folder = byId.get(id);
    if (!folder) return [];
    const path = folder.parentId ? [...pathOf(folder.parentId), folder.name] : [folder.name];
    paths.set(id, path);
    return path;
  }

  for (const folder of folders) pathOf(folder.id);
  return paths;
}

function groupByFolder<T extends { folderId: string | null }>(items: T[]): Map<string | null, T[]> {
  const groups = new Map<string | null, T[]>();
  for (const item of items) {
    const list = groups.get(item.folderId) ?? [];
    list.push(item);
    groups.set(item.folderId, list);
  }
  return groups;
}

export function buildNetscapeHtml(bookmarks: Bookmark[], folders: Folder[]): string {
  const foldersByParent = new Map<string | null, Folder[]>();
  for (const folder of folders) {
    const list = foldersByParent.get(folder.parentId) ?? [];
    list.push(folder);
    foldersByParent.set(folder.parentId, list);
  }
  const itemsByFolder = groupByFolder(bookmarks);

  function renderItem(item: Bookmark, indent: string): string {
    const added = Math.floor(new Date(item.createdAt).getTime() / 1000);
    return `${indent}<DT><A HREF="${escapeHtml(item.url)}" ADD_DATE="${added}">${escapeHtml(
      item.title,
    )}</A>\n`;
  }

  function renderFolder(folder: Folder, depth: number): string {
    const indent = "    ".repeat(depth);
    const inner = "    ".repeat(depth + 1);
    const items = (itemsByFolder.get(folder.id) ?? []).map((item) => renderItem(item, inner)).join("");
    const children = (foldersByParent.get(folder.id) ?? [])
      .map((child) => renderFolder(child, depth + 1))
      .join("");
    return `${indent}<DT><H3>${escapeHtml(folder.name)}</H3>\n${indent}<DL><p>\n${items}${children}${indent}</DL><p>\n`;
  }

  const rootItems = (itemsByFolder.get(null) ?? []).map((item) => renderItem(item, "    ")).join("");
  const rootFolders = (foldersByParent.get(null) ?? [])
    .map((folder) => renderFolder(folder, 1))
    .join("");

  return `﻿<!DOCTYPE NETSCAPE-Bookmark-file-1>
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">
<TITLE>Bookmarks</TITLE>
<H1>Bookmarks</H1>
<DL><p>
${rootItems}${rootFolders}</DL><p>
`;
}

export function buildJsonExport(
  kind: CollectionKind,
  bookmarks: Bookmark[],
  folders: Folder[],
): string {
  const paths = folderPaths(folders);
  return JSON.stringify(
    {
      version: 1,
      kind,
      exportedAt: new Date().toISOString(),
      folders: folders.map((folder) => ({
        id: folder.id,
        name: folder.name,
        parentId: folder.parentId,
        position: folder.position,
      })),
      bookmarks: bookmarks.map((item) => ({
        id: item.id,
        title: item.title,
        url: item.url,
        summary: item.summary,
        note: item.note,
        tags: item.tags,
        siteName: item.siteName,
        faviconUrl: item.faviconUrl,
        coverUrl: item.coverUrl,
        externalId: item.externalId,
        meta: item.meta,
        archived: item.archived,
        folderPath: item.folderId ? paths.get(item.folderId) ?? [] : [],
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      })),
    },
    null,
    2,
  );
}
