import { notifyFailure } from "@/lib/action-feedback";
import type { ImportEntry } from "./bookmark-import";
import { chunkSiteUrls, fetchImportMeta, META_BATCH_SIZE } from "./reads";

export type Meta = {
  title: string;
  summary: string | null;
  siteName: string | null;
  faviconUrl: string | null;
  coverUrl: string | null;
};

export type MetaProgress = {
  completed: number;
  total: number;
  batchesDone: number;
  batchesTotal: number;
};

const META_BATCH_CONCURRENCY = 2;

export async function fetchMetaFor(
  userId: string,
  entries: ImportEntry[],
  deadline: number,
  runId: number,
  metaRunRef: { current: number },
  cancelledRef: { current: boolean },
  onBatch: (progress: MetaProgress) => void,
): Promise<{ meta: Map<string, Meta>; failed: string[]; errorMessage: string | null } | null> {
  const chunks = chunkSiteUrls("importMeta", entries, (entry) => entry.url, META_BATCH_SIZE);

  const meta = new Map<string, Meta>();
  const failed: string[] = [];
  let errorMessage: string | null = null;
  let cursor = 0;
  let completed = 0;
  let batchesDone = 0;

  function updateProgress() {
    onBatch({ completed, total: entries.length, batchesDone, batchesTotal: chunks.length });
  }

  async function worker() {
    while (cursor < chunks.length) {
      if (metaRunRef.current !== runId || Date.now() >= deadline) return;
      const chunk = chunks[cursor++];
      const result = await fetchImportMeta(userId, chunk.map((entry) => entry.url));
      if (metaRunRef.current !== runId) return;

      if (!result.ok) {
        if (result.code === "UNAUTHENTICATED") notifyFailure(result);
        if (!errorMessage && result.message?.trim()) {
          errorMessage = result.message.trim();
        }
        failed.push(...chunk.map((entry) => entry.url));
      } else {
        const requested = new Map(chunk.map((entry) => [entry.url, entry.title]));
        for (const item of result.results) {
          if (!requested.has(item.url)) continue;
          if (item.failed) {
            failed.push(item.url);
            continue;
          }
          meta.set(item.url, {
            title: item.title || requested.get(item.url) || "",
            summary: item.summary,
            siteName: item.siteName,
            faviconUrl: item.faviconUrl,
            coverUrl: item.coverUrl,
          });
        }
      }

      completed += chunk.length;
      batchesDone += 1;
      updateProgress();
    }
  }

  updateProgress();
  await Promise.all(
    Array.from(
      { length: Math.min(META_BATCH_CONCURRENCY, chunks.length) },
      () => worker(),
    ),
  );
  if (metaRunRef.current !== runId || cancelledRef.current) return null;

  for (let index = cursor; index < chunks.length; index += 1) {
    failed.push(...chunks[index].map((entry) => entry.url));
  }
  return { meta, failed, errorMessage };
}
