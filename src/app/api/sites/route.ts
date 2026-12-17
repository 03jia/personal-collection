import { z } from "zod";
import { guard } from "@/features/collection/action-guard";
import { MAX_IMPORT_ENTRIES } from "@/features/sites/bookmark-import";
import {
  listLocalBookmarkSources,
  LocalBookmarkError,
  readLocalBookmarks,
} from "@/features/sites/local-bookmarks";
import { fetchSitePreview, PreviewError } from "@/features/sites/preview";
import { META_BATCH_SIZE, type ImportMetaResult } from "@/features/sites/reads";
import { readInput, readResponse } from "@/lib/read-api";
import { normalizeUrl } from "@/lib/validation";
import { DEMO_READONLY_MESSAGE } from "@/server/auth/demo";
import { consumeFetchQuota, FETCH_QUOTA_MESSAGE } from "@/server/auth/rate-limit";
import { requireUser } from "@/server/auth/session";
import { findExistingUrls } from "@/server/db/bookmarks";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const requestSchema = z.object({
  op: z.enum(["preview", "existing", "importMeta", "localSources", "localBookmarks"]),
  url: z.unknown().optional(),
  urls: z.unknown().optional(),
  id: z.unknown().optional(),
});

const fail = (message: string) => ({ ok: false as const, message });

async function previewSite(userId: string, rawUrl: unknown) {
  const parsed = z.string().trim().min(1).max(2000).safeParse(rawUrl);
  if (!parsed.success) return fail("链接格式不正确");
  if (!(await consumeFetchQuota(userId))) return fail(FETCH_QUOTA_MESSAGE);

  try {
    return { ok: true as const, preview: await fetchSitePreview(parsed.data) };
  } catch (error) {
    return fail(error instanceof PreviewError ? error.message : "抓取失败，请手动填写");
  }
}

async function checkExistingUrls(userId: string, rawUrls: unknown) {
  const parsed = z.array(z.string()).max(MAX_IMPORT_ENTRIES).safeParse(rawUrls);
  if (!parsed.success) return fail("链接列表不正确");

  const urls = parsed.data.map(normalizeUrl).filter((url): url is string => Boolean(url));
  return { ok: true as const, existing: await findExistingUrls(userId, "site", urls) };
}

const META_CONCURRENCY = 4;
const META_DEADLINE_MS = 8000;

async function fetchImportMeta(userId: string, rawUrls: unknown) {
  const parsed = z.array(z.string().min(1)).min(1).max(META_BATCH_SIZE).safeParse(rawUrls);
  if (!parsed.success) return fail("链接列表不正确");

  const urls = parsed.data;
  if (!(await consumeFetchQuota(userId, urls.length))) return fail(FETCH_QUOTA_MESSAGE);

  const results: ImportMetaResult[] = new Array(urls.length);
  const deadline = Date.now() + META_DEADLINE_MS;
  let cursor = 0;

  async function worker() {
    while (cursor < urls.length) {
      const index = cursor++;
      const url = urls[index];
      try {
        const preview = await fetchSitePreview(url, { deadline });
        results[index] = { ...preview, url, failed: false };
      } catch {
        results[index] = { url, failed: true };
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(META_CONCURRENCY, urls.length) }, () => worker()));
  return { ok: true as const, results };
}

function readLocalBookmarkFile(id: unknown) {
  if (process.env.VERCEL) return fail("本机书签读取仅在本地开发环境可用");

  const parsed = z.string().min(1).max(200).safeParse(id);
  if (!parsed.success) return fail("书签来源不正确");

  try {
    const text = readLocalBookmarks(parsed.data);
    return { ok: true as const, name: `${parsed.data.replace("|", " · ")} · Bookmarks`, text };
  } catch (error) {
    return fail(error instanceof LocalBookmarkError
      ? error.message
      : "读取本机书签失败，请改用导出的 HTML 文件");
  }
}

export async function GET(request: Request) {
  const result = await guard(async () => {
    const user = await requireUser();
    const parsed = requestSchema.safeParse(readInput(request));
    if (!parsed.success) return fail("读取请求不正确");

    switch (parsed.data.op) {
      case "preview":
        return user.isDemo ? fail(DEMO_READONLY_MESSAGE) : previewSite(user.id, parsed.data.url);
      case "existing":
        return checkExistingUrls(user.id, parsed.data.urls);
      case "importMeta":
        return user.isDemo ? fail(DEMO_READONLY_MESSAGE) : fetchImportMeta(user.id, parsed.data.urls);
      case "localSources":
        return {
          ok: true as const,
          sources: process.env.VERCEL || user.isDemo ? [] : listLocalBookmarkSources(),
        };
      case "localBookmarks":
        return user.isDemo ? fail(DEMO_READONLY_MESSAGE) : readLocalBookmarkFile(parsed.data.id);
    }
  }, { scope: "sites/read" });

  return readResponse(result);
}
