import { notifyFailure } from "@/lib/action-feedback";
import { fetchImportMetaAction } from "./actions";
import type { ImportEntry } from "./bookmark-import";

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

export const META_BATCH_SIZE = 25;
const META_BATCH_CONCURRENCY = 2;

export async function fetchMetaFor(
  entries: ImportEntry[],
  deadline: number,
  runId: number,
  metaRunRef: { current: number },
  cancelledRef: { current: boolean },
  onBatch: (progress: MetaProgress) => void,
): Promise<{ meta: Map<string, Meta>; failed: string[] } | null> {
  const chunks: ImportEntry[][] = [];
  for (let index = 0; index < entries.length; index += META_BATCH_SIZE) {
    chunks.push(entries.slice(index, index + META_BATCH_SIZE));
  }

  const meta = new Map<string, Meta>();
  const failed: string[] = [];
  let cursor = 0;
  let completed = 0;
  let batchesDone = 0;

  async function worker() {
    while (cursor < chunks.length) {
      if (metaRunRef.current !== runId || Date.now() >= deadline) return;
      const chunk = chunks[cursor++];
      const result = await fetchImportMetaAction(
        chunk.map((entry) => ({ url: entry.url, title: entry.title })),
      );
      if (metaRunRef.current !== runId) return;

      if (!result.ok) {
        if (result.code === "UNAUTHENTICATED") notifyFailure(result);
        failed.push(...chunk.map((entry) => entry.url));
      } else {
        const requested = new Set(chunk.map((entry) => entry.url));
        for (const item of result.results) {
          if (!requested.has(item.url)) continue;
          if (item.failed) {
            failed.push(item.url);
            continue;
          }
          meta.set(item.url, {
            title: item.title,
            summary: item.summary,
            siteName: item.siteName,
            faviconUrl: item.faviconUrl,
            coverUrl: item.coverUrl,
          });
        }
      }

      completed += chunk.length;
      batchesDone += 1;
      onBatch({
        completed,
        total: entries.length,
        batchesDone,
        batchesTotal: chunks.length,
      });
    }
  }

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
  return { meta, failed };
}
