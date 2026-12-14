import type { CollectionKind } from "@/lib/kinds";
import { readApi } from "@/lib/read-api";
import type { Bookmark } from "@/server/db/bookmarks";
import type { CollectionOverview } from "@/server/db/folders";
import type { CollectionQuery } from "./url-state";

type ReadQuery = CollectionQuery & { expectedUserId: string };
type ReadPage = ReadQuery & { page: number; pageSize?: number };

type BookmarkPage = { ok: true; items: Bookmark[]; total: number; page: number; pageSize: number };
type BookmarkIds = { ok: true; ids: string[]; truncated: boolean };
type CollectionDataset = CollectionOverview & {
  ok: true;
  items: Bookmark[] | null;
  tags: { name: string; count: number }[];
  fetchedAt: number;
  savedExternalIds?: string[];
  partialCount?: number;
};

const route = "/api/collection";
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// UUIDs use 16 bytes apiece on the wire when a large subtree would exceed the header budget.
function packFolderIds(ids: ReadQuery["folderIds"]): string | ReadQuery["folderIds"] {
  if (!ids || ids.length <= 100 || !ids.every((id) => uuidPattern.test(id))) return ids;

  const bytes = ids.join("").replaceAll("-", "").match(/.{2}/g)!;
  const packed = bytes.map((byte) => String.fromCharCode(Number.parseInt(byte, 16))).join("");
  return btoa(packed).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function readBookmarks(input: ReadPage) {
  return readApi<BookmarkPage>(route, { ...input, mode: "page", folderIds: packFolderIds(input.folderIds) });
}

export function readBookmarkIds(input: ReadQuery) {
  return readApi<BookmarkIds>(route, { ...input, mode: "ids", folderIds: packFolderIds(input.folderIds) });
}

export function readCollectionDataset(expectedUserId: string, kind: CollectionKind) {
  return readApi<CollectionDataset>(route, { mode: "dataset", expectedUserId, kind });
}
