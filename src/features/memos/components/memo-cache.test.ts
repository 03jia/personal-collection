import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Memo } from "@/server/db/memos";
import {
  clearMemoCache,
  memoCacheKey,
  getMemoCache,
  isMemoCacheEpochCurrent,
  requestMemoPage,
  setMemoCache,
  type MemoCacheEntry,
} from "./memo-cache";

function memo(id: string): Memo {
  return { id, userId: "user-a", title: null, body: id, sourceUrl: null, tags: [], status: "inbox", doneAt: null, pinnedAt: null,
    createdAt: "2026-11-29T00:00:00.000Z", updatedAt: "2026-11-29T00:00:00.000Z" };
}

function entry(id: string): MemoCacheEntry {
  return { items: [memo(id)], total: 1, pages: 1 };
}

describe("memo-cache", () => {
  beforeEach(() => {
    clearMemoCache();
  });

  it("reads, writes and overwrites entries by key", () => {
    expect(getMemoCache("missing")).toBeUndefined();

    setMemoCache("k1", entry("a"));
    expect(getMemoCache("k1")?.items[0]?.id).toBe("a");

    setMemoCache("k1", { items: [memo("b")], total: 2, pages: 2 });
    expect(getMemoCache("k1")).toMatchObject({ total: 2, pages: 2 });

    expect(getMemoCache("k2")).toBeUndefined();
  });

  it("evicts the least recently used entry after 50 keys", () => {
    for (let index = 0; index < 50; index += 1) {
      setMemoCache(`k${index}`, entry(`a${index}`));
    }

    expect(getMemoCache("k0")).toBeDefined();
    setMemoCache("k50", entry("a50"));

    expect(getMemoCache("k0")).toBeDefined();
    expect(getMemoCache("k1")).toBeUndefined();
    expect(getMemoCache("k50")).toBeDefined();
  });

  it("clears all entries and rejects writes from an older epoch", async () => {
    let resolve!: (value: number) => void;
    const task = vi.fn(
      () =>
        new Promise<number>((done) => {
          resolve = done;
        }),
    );
    const responsePromise = requestMemoPage("k1", 1, task);

    clearMemoCache();
    resolve(1);
    const response = await responsePromise;

    expect(isMemoCacheEpochCurrent(response.epoch)).toBe(false);
    expect(setMemoCache("k1", entry("a"), response.epoch)).toBe(false);
    expect(getMemoCache("k1")).toBeUndefined();
  });

  it("deduplicates identical key and page requests", async () => {
    const task = vi.fn(async () => "value");

    const [first, second] = await Promise.all([
      requestMemoPage("k1", 1, task),
      requestMemoPage("k1", 1, task),
    ]);

    expect(task).toHaveBeenCalledTimes(1);
    expect(first.result).toBe("value");
    expect(second.result).toBe("value");
  });

  it("starts a new request after the previous one settles", async () => {
    const task = vi.fn(async () => "value");

    await requestMemoPage("k1", 1, task);
    await requestMemoPage("k1", 1, task);

    expect(task).toHaveBeenCalledTimes(2);
  });

  it("keeps different pages separate", async () => {
    const task = vi.fn(async (page: number) => `page-${page}`);

    const [first, second] = await Promise.all([
      requestMemoPage("k1", 1, () => task(1)),
      requestMemoPage("k1", 2, () => task(2)),
    ]);

    expect(first.result).toBe("page-1");
    expect(second.result).toBe("page-2");
    expect(task).toHaveBeenCalledTimes(2);
  });
});

it("isolates users and every effective filter in cache keys", () => {
  const query = { status: "inbox", q: "工作", tag: "待办", createdFrom: "2026-11-28T16:00:00.000Z", createdBefore: "2026-11-29T16:00:00.000Z" };
  const key = memoCacheKey("user-a", query);
  setMemoCache(key, entry("private"));
  expect(getMemoCache(memoCacheKey("user-b", query))).toBeUndefined();
  for (const patch of [{ status: "note" }, { status: "done" }, { q: "阅读" }, { tag: "收藏" }, { createdBefore: "2026-11-30T16:00:00.000Z" }]) {
    expect(getMemoCache(memoCacheKey("user-a", { ...query, ...patch }))).toBeUndefined();
  }
});

it("retries a rejected request and never reuses a pre-invalidation promise", async () => {
  const task = vi.fn().mockRejectedValueOnce(new Error("network")).mockResolvedValue("fresh");
  await expect(requestMemoPage("key", 0, task)).rejects.toThrow("network");
  expect((await requestMemoPage("key", 0, task)).result).toBe("fresh");
  let finish!: (value: string) => void;
  const old = requestMemoPage("key", 0, () => new Promise<string>((resolve) => { finish = resolve; }));
  clearMemoCache();
  expect((await requestMemoPage("key", 0, task)).result).toBe("fresh");
  finish("old");
  expect(isMemoCacheEpochCurrent((await old).epoch)).toBe(false);
});
