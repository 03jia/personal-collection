import { READ_INPUT_MAX_LENGTH, readApi } from "@/lib/read-api";
import { MAX_IMPORT_ENTRIES } from "./bookmark-import";
import type { LocalBookmarkSource } from "./local-bookmarks";
import type { SitePreview } from "./preview";

const path = "/api/sites";
const EXISTING_CONCURRENCY = 4;
export const META_BATCH_SIZE = 25;

export type ImportMetaResult =
  | (SitePreview & { failed: false })
  | { url: string; failed: true };

export function previewSite(url: string) {
  return readApi<{ ok: true; preview: SitePreview }>(path, { op: "preview", url: url.trim() });
}

export function listLocalBookmarkSources() {
  return readApi<{ ok: true; sources: LocalBookmarkSource[] }>(path, { op: "localSources" });
}

export function readLocalBookmarks(id: string) {
  return readApi<{ ok: true; name: string; text: string }>(path, { op: "localBookmarks", id });
}

export function fetchImportMeta(urls: string[]) {
  return readApi<{ ok: true; results: ImportMetaResult[] }>(path, { op: "importMeta", urls });
}

export function chunkSiteUrls<T>(
  op: "existing" | "importMeta",
  entries: T[],
  getUrl: (entry: T) => string,
  maxCount: number,
): T[][] {
  const chunks: T[][] = [];
  const overhead = encodeURIComponent(JSON.stringify({ op, urls: [] })).length;
  const separatorLength = encodeURIComponent(",").length;
  let chunk: T[] = [];
  let length = overhead;

  for (const entry of entries) {
    const encodedLength = encodeURIComponent(JSON.stringify(getUrl(entry))).length;
    if (
      chunk.length > 0 &&
      (chunk.length === maxCount || length + separatorLength + encodedLength > READ_INPUT_MAX_LENGTH)
    ) {
      chunks.push(chunk);
      chunk = [];
      length = overhead;
    }
    length += encodedLength + (chunk.length ? separatorLength : 0);
    chunk.push(entry);
  }
  if (chunk.length) chunks.push(chunk);
  return chunks;
}

export async function checkExistingUrls(urls: string[]) {
  if (urls.length > MAX_IMPORT_ENTRIES) return { ok: false as const, message: "链接列表不正确" };

  const chunks = chunkSiteUrls("existing", urls, (url) => url, MAX_IMPORT_ENTRIES);
  if (chunks.length === 0) chunks.push([]);
  const existing = new Set<string>();

  for (let i = 0; i < chunks.length; i += EXISTING_CONCURRENCY) {
    const results = await Promise.all(chunks.slice(i, i + EXISTING_CONCURRENCY).map((chunk) => (
      readApi<{ ok: true; existing: string[] }>(path, { op: "existing", urls: chunk })
    )));
    const unauthenticated = results.find((result) => !result.ok && result.code === "UNAUTHENTICATED");
    if (unauthenticated && !unauthenticated.ok) return unauthenticated;
    for (const result of results) {
      if (!result.ok) return result;
      for (const url of result.existing) existing.add(url);
    }
  }

  return { ok: true as const, existing: [...existing] };
}
