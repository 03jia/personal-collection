import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Bookmark } from "@/server/db/bookmarks";
import { collectionCacheKey, toCollectionQuery } from "../url-state";
import {
  clearCollectionCache,
  getCollectionCache,
  isCollectionCacheEpochCurrent,
  isCollectionCacheFresh,
  requestCollectionPage,
  setCollectionCache,
  type CollectionCacheEntry,
} from "./collection-cache";

function bookmark(id: string): Bookmark {
  return {
    id,
    kind: "site",
    externalId: null,
    folderId: null,
    url: `https://example.com/${id}`,
    title: id,
    summary: null,
    note: null,
    tags: [],
    siteName: null,
    faviconUrl: null,
    coverUrl: null,
    meta: {},
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

function entry(id: string): CollectionCacheEntry {
  return { items: [bookmark(id)], total: 1, pages: 1 };
}

describe("collection-cache", () => {
  beforeEach(() => {
    clearCollectionCache();
  });

  it("reads, writes and overwrites entries by key", () => {
    expect(getCollectionCache("missing")).toBeUndefined();

    setCollectionCache("k1", entry("a"));
    expect(getCollectionCache("k1")?.items[0]?.id).toBe("a");

    setCollectionCache("k1", { items: [bookmark("b")], total: 2, pages: 2 });
    expect(getCollectionCache("k1")).toMatchObject({ total: 2, pages: 2 });

    expect(getCollectionCache("k2")).toBeUndefined();
  });

  it("evicts the least recently used entry after 50 keys", () => {
    for (let index = 0; index < 50; index += 1) {
      setCollectionCache(`k${index}`, entry(`a${index}`));
    }

    expect(getCollectionCache("k0")).toBeDefined();
    setCollectionCache("k50", entry("a50"));

    expect(getCollectionCache("k0")).toBeDefined();
    expect(getCollectionCache("k1")).toBeUndefined();
    expect(getCollectionCache("k50")).toBeDefined();
  });

  it("clears all entries and rejects writes from an older epoch", async () => {
    let resolve!: (value: number) => void;
    const task = vi.fn(
      () =>
        new Promise<number>((done) => {
          resolve = done;
        }),
    );
    const responsePromise = requestCollectionPage("k1", 1, task);

    clearCollectionCache();
    resolve(1);
    const response = await responsePromise;

    expect(isCollectionCacheEpochCurrent(response.epoch)).toBe(false);
    expect(setCollectionCache("k1", entry("a"), response.epoch)).toBe(false);
    expect(getCollectionCache("k1")).toBeUndefined();
  });

  it("deduplicates identical key and page requests", async () => {
    const task = vi.fn(async () => "value");

    const [first, second] = await Promise.all([
      requestCollectionPage("k1", 1, task),
      requestCollectionPage("k1", 1, task),
    ]);

    expect(task).toHaveBeenCalledTimes(1);
    expect(first.result).toBe("value");
    expect(second.result).toBe("value");
  });

  it("never shares an in-flight response between accounts", async () => {
    const query = toCollectionQuery({ folder: null, tag: null, q: "", sort: "recent" }, [], "site");
    let resolveOld!: (value: string) => void;
    const old = requestCollectionPage(collectionCacheKey("user-a", query), 1, () =>
      new Promise<string>((done) => { resolveOld = done; }),
    );
    const task = vi.fn(async () => "current-account");
    const current = await requestCollectionPage(collectionCacheKey("user-b", query), 1, task);
    expect(current.result).toBe("current-account");
    expect(task).toHaveBeenCalledTimes(1);
    resolveOld("old-account");
    expect((await old).result).toBe("old-account");
  });

  it("separates a folder preview from a merged refresh and shares identical ranges", async () => {
    const task = vi.fn(async (size: number) => size);
    const responses = await Promise.all([
      requestCollectionPage("k1", 1, () => task(15)),
      requestCollectionPage("k1", 1, () => task(120), 120),
      requestCollectionPage("k1", 1, () => task(120), 120),
      requestCollectionPage("k1", 1, () => task(15), 15),
    ]);
    expect(responses.map(({ result }) => result)).toEqual([15, 120, 120, 15]);
    expect(task).toHaveBeenCalledTimes(2);
  });

  it("does not let a late single page truncate the refreshed prefix", () => {
    setCollectionCache("k1", { items: [bookmark("updated")], total: 120, pages: 8 });
    const refreshed = getCollectionCache("k1");
    setCollectionCache("k1", entry("old-preview"));
    expect(getCollectionCache("k1")).toBe(refreshed);
    clearCollectionCache();
    setCollectionCache("k1", entry("new"));
    expect(getCollectionCache("k1")?.items[0].id).toBe("new");
  });

  it("starts a new request after the previous one settles", async () => {
    const task = vi.fn(async () => "value");

    await requestCollectionPage("k1", 1, task);
    await requestCollectionPage("k1", 1, task);

    expect(task).toHaveBeenCalledTimes(2);
  });

  it("keeps different pages separate", async () => {
    const task = vi.fn(async (page: number) => `page-${page}`);

    const [first, second] = await Promise.all([
      requestCollectionPage("k1", 1, () => task(1)),
      requestCollectionPage("k1", 2, () => task(2)),
    ]);

    expect(first.result).toBe("page-1");
    expect(second.result).toBe("page-2");
    expect(task).toHaveBeenCalledTimes(2);
  });

  it("stamps each write and treats entries older than 30 seconds as stale", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));
      setCollectionCache("k1", entry("a"));
      const cached = getCollectionCache("k1")!;
      expect(cached.savedAt).toBe(Date.parse("2026-12-10T12:00:00Z"));
      vi.setSystemTime(new Date("2026-12-10T12:00:29Z"));
      expect(isCollectionCacheFresh(cached)).toBe(true);
      vi.setSystemTime(new Date("2026-12-10T12:00:31Z"));
      expect(isCollectionCacheFresh(cached)).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
