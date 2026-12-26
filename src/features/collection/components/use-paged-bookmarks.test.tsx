import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Bookmark } from "@/server/db/bookmarks";
import {
  clearCollectionCache,
  getCollectionCache,
  setCollectionCache,
  type CollectionCacheEntry,
} from "./collection-cache";

const { readBookmarks, readBookmarkIds, toastError } = vi.hoisted(() => ({
  readBookmarks: vi.fn(),
  readBookmarkIds: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@/features/collection/reads", () => ({
  readBookmarks,
  readBookmarkIds,
}));

vi.mock("sonner", () => ({
  toast: { error: toastError },
}));

import { usePagedBookmarks, type CollectionQuery } from "./use-paged-bookmarks";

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

const userId = "11111111-1111-4111-8111-111111111111";
const cacheKey = (query: CollectionQuery, owner = userId) => JSON.stringify([owner, query]);

const initialQuery: CollectionQuery = {
  kind: "site",
  folderIds: null,
  unfiled: false,
  tag: null,
  q: "",
  sort: "recent",
};

/** 写入一条 31 秒前的缓存，模拟已过新鲜期、挂载时仍需后台复查的情况。 */
function setStaleCollectionCache(key: string, entry: CollectionCacheEntry) {
  const now = Date.now();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now - 31_000);
  setCollectionCache(key, entry);
  vi.useRealTimers();
}

describe("usePagedBookmarks", () => {
  beforeEach(() => {
    clearCollectionCache();
    readBookmarks.mockReset();
    readBookmarkIds.mockReset();
    toastError.mockReset();
  });

  it("does not let a pending filter replace a fresh cache hit", async () => {
    const other = { ...initialQuery, tag: "other" };
    const pending = Promise.withResolvers<unknown>();
    readBookmarks.mockReturnValueOnce(pending.promise);
    const { result, rerender } = renderHook((query: CollectionQuery) => usePagedBookmarks({
      userId, initialItems: [bookmark("initial")], initialTotal: 1, initialKey: cacheKey(initialQuery), query,
    }), { initialProps: initialQuery });
    rerender(other);
    rerender(initialQuery);
    expect(result.current.items[0].id).toBe("initial");
    await act(async () => pending.resolve({ ok: true, items: [bookmark("late")], total: 1 }));
    expect(result.current.items[0].id).toBe("initial");
  });

  it("fetches page one on returning to a snapshot that overflowed after SSR", async () => {
    readBookmarks.mockResolvedValue({ ok: true, items: [bookmark("page-one")], total: 2001 });
    const { result } = renderHook(() => usePagedBookmarks({
      userId, initialItems: [], initialTotal: 0, initialKey: null, query: initialQuery,
    }));
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.total).toBe(2001));
    expect(result.current.items[0].id).toBe("page-one");
    expect(readBookmarks).toHaveBeenCalledTimes(1);
  });

  it("keeps the server-provided first page until filters change", () => {
    const { result } = renderHook(() =>
      usePagedBookmarks({
        userId,
        initialItems: [bookmark("initial")],
        initialTotal: 1,
        initialKey: cacheKey(initialQuery),
        query: initialQuery,
      }),
    );

    expect(result.current.items.map((item) => item.id)).toEqual(["initial"]);
    expect(result.current.total).toBe(1);
    expect(readBookmarks).not.toHaveBeenCalled();
    expect(getCollectionCache(cacheKey(initialQuery))).toMatchObject({
      total: 1,
      pages: 1,
    });
  });

  it("never shows another user's cache even when background refresh fails", async () => {
    setStaleCollectionCache(cacheKey(initialQuery, "other-user"), {
      items: [bookmark("private-old-account")], total: 1, pages: 1,
    });
    readBookmarks.mockResolvedValue({ ok: false, code: "UNKNOWN", message: "刷新失败" });
    const { result } = renderHook(() => usePagedBookmarks({
      userId,
      initialItems: [bookmark("current-ssr")],
      initialTotal: 1,
      initialKey: cacheKey(initialQuery),
      query: initialQuery,
    }));
    await act(async () => { await result.current.reload(); });
    expect(result.current.items.map((item) => item.id)).toEqual(["current-ssr"]);
    expect(readBookmarks).toHaveBeenCalledWith(expect.objectContaining({ expectedUserId: userId }));
  });

  it("clears cached data and displayed items when the session expires during refresh", async () => {
    const key = cacheKey(initialQuery);
    setStaleCollectionCache(key, { items: [bookmark("cached-private")], total: 1, pages: 1 });
    readBookmarks.mockResolvedValue({ ok: false, code: "UNAUTHENTICATED", message: "登录状态已失效，请重新登录" });
    const { result } = renderHook(() => usePagedBookmarks({
      userId, initialItems: [], initialTotal: 0, initialKey: key, query: initialQuery,
    }));
    await waitFor(() => expect(result.current.errorCode).toBe("UNAUTHENTICATED"));
    expect(result.current.items).toEqual([]);
    expect(result.current.total).toBe(0);
    expect(getCollectionCache(key)).toBeUndefined();
  });

  it("prioritizes session expiry over another page's ordinary refresh failure", async () => {
    const key = cacheKey(initialQuery);
    setStaleCollectionCache(key, { items: [bookmark("cached-private")], total: 135, pages: 9 });
    readBookmarks
      .mockResolvedValueOnce({ ok: false, code: "UNKNOWN", message: "加载失败" })
      .mockResolvedValueOnce({ ok: false, code: "UNAUTHENTICATED", message: "账号已切换" });
    const { result } = renderHook(() => usePagedBookmarks({
      userId, initialItems: [], initialTotal: 0, initialKey: key, query: initialQuery,
    }));
    await waitFor(() => expect(result.current.errorCode).toBe("UNAUTHENTICATED"));
    expect(result.current.items).toEqual([]);
    expect(getCollectionCache(key)).toBeUndefined();
  });

  it.each(["loadMore", "loadAllIds"] as const)("clears old items when %s reports a changed account", async (operation) => {
    const failure = { ok: false, code: "UNAUTHENTICATED", message: "账号已切换" };
    readBookmarks.mockResolvedValue(failure);
    readBookmarkIds.mockResolvedValue(failure);
    const { result } = renderHook(() => usePagedBookmarks({
      userId, initialItems: [bookmark("old-private")], initialTotal: 30,
      initialKey: cacheKey(initialQuery), query: initialQuery,
    }));
    await act(async () => { await result.current[operation](); });
    expect(result.current.items).toEqual([]);
    expect(result.current.errorCode).toBe("UNAUTHENTICATED");
    expect(getCollectionCache(cacheKey(initialQuery))).toBeUndefined();
  });

  it("discards a response that arrives after the old account view unmounts", async () => {
    let resolve!: (value: object) => void;
    setStaleCollectionCache(cacheKey(initialQuery), { items: [bookmark("old")], total: 1, pages: 1 });
    readBookmarks.mockImplementation(() => new Promise((done) => { resolve = done; }));
    const { unmount } = renderHook(() => usePagedBookmarks({
      userId, initialItems: [], initialTotal: 0, initialKey: cacheKey(initialQuery), query: initialQuery,
    }));
    unmount();
    await act(async () => { resolve({ ok: true, items: [bookmark("late")], total: 1 }); });
    expect(getCollectionCache(cacheKey(initialQuery))?.items.map((item) => item.id)).toEqual(["old"]);
  });

  it("keeps the previous rows while a new filter is in flight", () => {
    readBookmarks.mockReturnValue(new Promise(() => {}));
    const { result, rerender } = renderHook(({ query }) => usePagedBookmarks({
      userId, initialItems: [bookmark("previous")], initialTotal: 1, initialKey: cacheKey(initialQuery), query,
    }), { initialProps: { query: initialQuery } });
    rerender({ query: { ...initialQuery, q: "next" } });
    expect(result.current.items.map((item) => item.id)).toEqual(["previous"]);
    expect(result.current.total).toBe(1);
  });

  it("loads the first page again when filters change", async () => {
    readBookmarks.mockResolvedValue({
      ok: true,
      items: [bookmark("match")],
      total: 1,
      page: 1,
      pageSize: 15,
    });

    const { result, rerender } = renderHook(
      ({ query }) =>
        usePagedBookmarks({
        userId,
          initialItems: [bookmark("initial")],
          initialTotal: 1,
          initialKey: cacheKey(initialQuery),
          query,
        }),
      { initialProps: { query: initialQuery } },
    );

    rerender({ query: { ...initialQuery, q: "match" } });

    await waitFor(() => expect(result.current.items.map((item) => item.id)).toEqual(["match"]));
    expect(readBookmarks).toHaveBeenCalledWith(
      expect.objectContaining({ q: "match", page: 1 }),
    );
  });

  it("ignores a stale first-page response that resolves after a newer query", async () => {
    type PageResult = { ok: true; items: Bookmark[]; total: number; page: number; pageSize: number };
    let resolveOld!: (value: PageResult) => void;
    let resolveNew!: (value: PageResult) => void;
    readBookmarks
      .mockImplementationOnce(
        () => new Promise<PageResult>((resolve) => { resolveOld = resolve; }),
      )
      .mockImplementationOnce(
        () => new Promise<PageResult>((resolve) => { resolveNew = resolve; }),
      );

    const { result, rerender } = renderHook(
      ({ query }) =>
        usePagedBookmarks({
        userId,
          initialItems: [bookmark("initial")],
          initialTotal: 419,
          initialKey: cacheKey(initialQuery),
          query,
        }),
      { initialProps: { query: initialQuery } },
    );

    rerender({ query: { ...initialQuery, tag: "old" } });
    rerender({ query: { ...initialQuery, unfiled: true } });

    await act(async () => {
      resolveNew({ ok: true, items: [], total: 0, page: 1, pageSize: 15 });
    });
    await waitFor(() => expect(result.current.total).toBe(0));

    await act(async () => {
      resolveOld({
        ok: true,
        items: [bookmark("all")],
        total: 419,
        page: 1,
        pageSize: 15,
      });
    });

    expect(result.current.total).toBe(0);
    expect(result.current.items).toEqual([]);
    expect(getCollectionCache(cacheKey({ ...initialQuery, tag: "old" }))).toBeUndefined();
    expect(getCollectionCache(cacheKey({ ...initialQuery, unfiled: true }))).toMatchObject({
      total: 0,
      pages: 1,
    });
  });

  it("appends the next page on load more", async () => {
    const nextQuery = { ...initialQuery, sort: "oldest" as const };
    readBookmarks
      .mockResolvedValueOnce({
        ok: true,
        items: [bookmark("first")],
        total: 2,
        page: 1,
        pageSize: 15,
      })
      .mockResolvedValueOnce({
        ok: true,
        items: [bookmark("first"), bookmark("second")],
        total: 2,
        page: 2,
        pageSize: 15,
      });

    const { result, rerender } = renderHook(
      ({ query }) =>
        usePagedBookmarks({
        userId,
          initialItems: [],
          initialTotal: 0,
          initialKey: cacheKey(initialQuery),
          query,
        }),
      { initialProps: { query: initialQuery } },
    );

    rerender({ query: nextQuery });
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    expect(result.current.hasMore).toBe(true);

    await act(async () => {
      await result.current.loadMore();
    });

    expect(result.current.items.map((item) => item.id)).toEqual(["first", "second"]);
    expect(result.current.hasMore).toBe(false);
    expect(getCollectionCache(cacheKey(nextQuery))).toMatchObject({
      total: 2,
      pages: 2,
    });
  });

  it("shows a first-page load failure in place without a toast", async () => {
    readBookmarks.mockResolvedValue({
      ok: false,
      message: "加载失败，请稍后重试",
      code: "UNKNOWN",
    });

    const { result, rerender } = renderHook(
      ({ query }) =>
        usePagedBookmarks({
        userId,
          initialItems: [bookmark("initial")],
          initialTotal: 1,
          initialKey: cacheKey(initialQuery),
          query,
        }),
      { initialProps: { query: initialQuery } },
    );

    rerender({ query: { ...initialQuery, q: "fail" } });

    await waitFor(() => {
      expect(result.current.error).toBe("加载失败，请稍后重试");
    });
    expect(result.current.items).toEqual([bookmark("initial")]);
    expect(toastError).not.toHaveBeenCalled();
  });

  it("retries the first page and clears the error on success", async () => {
    readBookmarks
      .mockResolvedValueOnce({
        ok: false,
        message: "加载失败，请稍后重试",
        code: "UNKNOWN",
      })
      .mockResolvedValueOnce({
        ok: true,
        items: [bookmark("retried")],
        total: 1,
        page: 1,
        pageSize: 15,
      });

    const { result, rerender } = renderHook(
      ({ query }) =>
        usePagedBookmarks({
        userId,
          initialItems: [],
          initialTotal: 0,
          initialKey: cacheKey(initialQuery),
          query,
        }),
      { initialProps: { query: initialQuery } },
    );

    rerender({ query: { ...initialQuery, q: "retry" } });
    await waitFor(() => expect(result.current.error).not.toBeNull());

    await act(async () => {
      await result.current.retry();
    });

    expect(result.current.error).toBeNull();
    expect(result.current.items.map((item) => item.id)).toEqual(["retried"]);
    expect(readBookmarks).toHaveBeenCalledTimes(2);
  });

  it("keeps loaded items when loading more fails", async () => {
    readBookmarks.mockResolvedValue({
      ok: false,
      message: "加载更多失败",
      code: "UNKNOWN",
    });

    const { result } = renderHook(() =>
      usePagedBookmarks({
        userId,
        initialItems: [bookmark("existing")],
        initialTotal: 2,
        initialKey: cacheKey(initialQuery),
        query: initialQuery,
      }),
    );

    await act(async () => {
      await result.current.loadMore();
    });

    expect(result.current.items.map((item) => item.id)).toEqual(["existing"]);
    expect(result.current.loadMoreError).toBe(true);
    expect(toastError).toHaveBeenCalledWith("加载更多失败");
  });

  it("hydrates immediately and silently refreshes both site pages in one request", async () => {
    const key = cacheKey(initialQuery);
    setStaleCollectionCache(key, {
      items: [bookmark("cached-1"), bookmark("cached-2")],
      total: 30,
      pages: 2,
    });
    readBookmarks.mockResolvedValue({
      ok: true,
      items: [bookmark("page-1"), bookmark("page-2")],
      total: 30,
      page: 1,
      pageSize: 30,
    });

    const { result } = renderHook(() =>
      usePagedBookmarks({
        userId,
        initialItems: [bookmark("ssr")],
        initialTotal: 30,
        initialKey: key,
        query: initialQuery,
      }),
    );

    expect(result.current.items.map((item) => item.id)).toEqual(["cached-1", "cached-2"]);
    expect(result.current.loading).toBe(false);

    expect(readBookmarks).toHaveBeenCalledTimes(1);
    expect(readBookmarks).toHaveBeenCalledWith({ ...initialQuery, expectedUserId: userId, page: 1, pageSize: 30 });
    await waitFor(() =>
      expect(result.current.items.map((item) => item.id)).toEqual(["page-1", "page-2"]),
    );
    expect(result.current.loading).toBe(false);
    expect(getCollectionCache(key)).toMatchObject({ total: 30, pages: 2 });
  });

  it.each([
    [1, [[1, 15]]],
    [2, [[1, 30]]],
    [7, [[1, 105]]],
    [8, [[1, 120]]],
    [9, [[1, 120], [9, 15]]],
    [11, [[1, 120], [5, 30], [11, 15]]],
    [16, [[1, 120], [2, 120]]],
  ] as const)("reloads exactly %i site pages and continues in 15-row pages", async (pages, requests) => {
    const query = { ...initialQuery, q: "docs", tag: "dev", folderIds: ["child"], sort: "title" as const };
    const key = cacheKey(query);
    const rows = Array.from({ length: pages * 15 + 4 }, (_, i) => bookmark(String(i)));
    setCollectionCache(key, { items: [bookmark("old")], total: 500, pages });
    readBookmarks.mockImplementation(async ({ page, pageSize }) => ({
      ok: true, items: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length, page, pageSize,
    }));
    const { result } = renderHook(() => usePagedBookmarks({
      userId, initialItems: [], initialTotal: 0, initialKey: key, query,
    }));
    await act(() => result.current.reload());
    expect(readBookmarks.mock.calls).toEqual(requests.map(([page, pageSize]) => [
      { ...query, expectedUserId: userId, page, pageSize },
    ]));
    expect(result.current.items).toEqual(rows.slice(0, pages * 15));
    expect(getCollectionCache(key)).toMatchObject({ pages, total: rows.length });
    expect(result.current.hasMore).toBe(true);
    await act(() => result.current.loadMore());
    expect(readBookmarks).toHaveBeenLastCalledWith(expect.objectContaining({ page: pages + 1, pageSize: 15 }));
    expect(result.current.items).toEqual(rows);
    expect(result.current.hasMore).toBe(false);
  });

  it.each(["prompt", "skill"] as const)("preserves single-page refreshes for %s", async (kind) => {
    const query = { ...initialQuery, kind };
    const key = cacheKey(query);
    setCollectionCache(key, { items: [], total: 30, pages: 2 });
    readBookmarks.mockResolvedValue({ ok: true, items: [], total: 0 });
    const { result } = renderHook(() => usePagedBookmarks({
      userId, initialItems: [], initialTotal: 0, initialKey: key, query,
    }));
    await act(() => result.current.reload());
    expect(readBookmarks.mock.calls.map(([input]) => [input.page, input.pageSize])).toEqual([[1, 15], [2, 15]]);
  });

  it("merges out-of-order batches once, deduplicates ids and keeps the first total", async () => {
    const key = cacheKey(initialQuery);
    setStaleCollectionCache(key, { items: [bookmark("old")], total: 135, pages: 9 });
    let finish!: (value: object) => void;
    readBookmarks.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
      .mockResolvedValueOnce({ ok: true, items: [bookmark("b"), bookmark("c")], total: 4 });
    const { result } = renderHook(() => usePagedBookmarks({
      userId, initialItems: [], initialTotal: 0, initialKey: key, query: initialQuery,
    }));
    await act(() => result.current.loadMore());
    expect(readBookmarks).toHaveBeenCalledTimes(2);
    expect(result.current.items).toEqual([bookmark("old")]);
    await act(async () => finish({ ok: true, items: [bookmark("a"), bookmark("b")], total: 3 }));
    expect(result.current.items.map(item => item.id)).toEqual(["a", "b", "c"]);
    expect(getCollectionCache(key)).toMatchObject({ pages: 9, total: 3 });
    expect(result.current.hasMore).toBe(false);
  });

  it.each(["cache clear", "filter change"])("ignores a late merged refresh after %s", async (change) => {
    const key = cacheKey(initialQuery);
    setStaleCollectionCache(key, { items: [bookmark("old")], total: 120, pages: 8 });
    let finish!: (value: object) => void;
    readBookmarks.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
      .mockResolvedValue({ ok: true, items: [bookmark("new")], total: 1 });
    const { result, rerender } = renderHook(({ query }) => usePagedBookmarks({
      userId, initialItems: [], initialTotal: 0, initialKey: key, query,
    }), { initialProps: { query: initialQuery } });
    if (change === "cache clear") clearCollectionCache();
    else rerender({ query: { ...initialQuery, q: "new" } });
    await act(async () => finish({ ok: true, items: [bookmark("late")], total: 1 }));
    expect(result.current.items).toEqual([bookmark(change === "cache clear" ? "old" : "new")]);
    expect(getCollectionCache(key)?.items).toEqual(change === "cache clear" ? undefined : [bookmark("old")]);
  });

  it("keeps all cached items when one refresh batch fails", async () => {
    const key = cacheKey(initialQuery);
    setStaleCollectionCache(key, {
      items: [bookmark("cached")],
      total: 135,
      pages: 9,
    });
    readBookmarks.mockResolvedValueOnce({ ok: true, items: [bookmark("partial")], total: 130 }).mockResolvedValueOnce({
      ok: false,
      message: "后台刷新失败",
      code: "UNKNOWN",
    });

    const { result } = renderHook(() =>
      usePagedBookmarks({
        userId,
        initialItems: [],
        initialTotal: 0,
        initialKey: key,
        query: initialQuery,
      }),
    );

    await waitFor(() => expect(toastError).toHaveBeenCalledWith("后台刷新失败"));
    expect(result.current.items.map((item) => item.id)).toEqual(["cached"]);
    expect(result.current.loading).toBe(false);
    expect(getCollectionCache(key)).toMatchObject({ items: [bookmark("cached")], total: 135, pages: 9 });
  });

  it("shows a cached key immediately when filters change", async () => {
    const cachedQuery = { ...initialQuery, q: "cached" };
    const key = cacheKey(cachedQuery);
    setStaleCollectionCache(key, {
      items: [bookmark("cached")],
      total: 1,
      pages: 1,
    });
    readBookmarks.mockResolvedValue({
      ok: true,
      items: [bookmark("fresh")],
      total: 1,
      page: 1,
      pageSize: 15,
    });

    const { result, rerender } = renderHook(
      ({ query }) =>
        usePagedBookmarks({
        userId,
          initialItems: [bookmark("initial")],
          initialTotal: 1,
          initialKey: cacheKey(initialQuery),
          query,
        }),
      { initialProps: { query: initialQuery } },
    );

    rerender({ query: cachedQuery });

    expect(result.current.items.map((item) => item.id)).toEqual(["cached"]);
    expect(result.current.loading).toBe(false);

    await waitFor(() =>
      expect(result.current.items.map((item) => item.id)).toEqual(["fresh"]),
    );
  });

  it("reuses a cache entry written in the last 30 seconds on remount without revalidating", async () => {
    const key = cacheKey(initialQuery);
    setCollectionCache(key, { items: [bookmark("cached-1"), bookmark("cached-2")], total: 30, pages: 2 });
    const { result } = renderHook(() =>
      usePagedBookmarks({ userId, initialItems: [bookmark("ssr")], initialTotal: 30, initialKey: key, query: initialQuery }),
    );
    expect(result.current.items.map((item) => item.id)).toEqual(["cached-1", "cached-2"]);
    await act(async () => {
      await Promise.resolve();
    });
    expect(readBookmarks).not.toHaveBeenCalled();
    expect(result.current.loading).toBe(false);
  });
});

describe("complete collection", () => {
  beforeEach(() => {
    clearCollectionCache();
    readBookmarks.mockReset();
    readBookmarkIds.mockReset();
  });

  it("filters a 420-row dataset, loads more and selects every match without a read", async () => {
    const dataset = Array.from({ length: 420 }, (_, i) => ({
      ...bookmark(String(i).padStart(3, "0")),
      folderId: i % 2 ? "child" : null, tags: i % 3 ? ["设计"] : [],
    }));
    const { result, rerender } = renderHook(({ query }) => usePagedBookmarks({
      userId, dataset, initialItems: [], initialTotal: 0, initialKey: cacheKey(initialQuery), query,
    }), { initialProps: { query: initialQuery } });
    expect(result.current.total).toBe(420);
    expect(result.current.items).toHaveLength(15);
    expect(result.current.groups?.get("child")).toHaveLength(210);
    await act(() => result.current.loadMore());
    expect(result.current.items).toHaveLength(30);
    rerender({ query: { ...initialQuery, folderIds: ["parent", "child"], tag: "设计" } });
    expect(result.current.total).toBe(140);
    expect(result.current.items).toHaveLength(15);
    const selection = await result.current.loadAllIds();
    expect(selection?.ids).toHaveLength(140);
    expect(selection?.ids[0]).toBe("419");
    rerender({ query: { ...initialQuery, unfiled: true, sort: "oldest" } });
    expect(result.current.items[0].id).toBe("000");
    expect(result.current.total).toBe(210);
    expect(readBookmarks).not.toHaveBeenCalled();
    expect(readBookmarkIds).not.toHaveBeenCalled();
  });

  it("does not re-read fresh pages on same-view filter switches", () => {
    const query = { ...initialQuery, q: "fresh" };
    setCollectionCache(cacheKey(query), { items: [bookmark("fresh")], total: 1, pages: 1 });
    const { result, rerender } = renderHook(({ query }) => usePagedBookmarks({
      userId, initialItems: [], initialTotal: 0, initialKey: cacheKey(initialQuery), query,
    }), { initialProps: { query: initialQuery } });
    rerender({ query });
    expect(result.current.items[0].id).toBe("fresh");
    expect(readBookmarks).not.toHaveBeenCalled();
  });

  it("preserves DB title order and matches SQL fields, wildcards and partial Skills", () => {
    const dataset = [
      { ...bookmark("z"), title: "工具 Z", note: "50% Off", tags: ["书签"], siteName: "Journal", summary: "精选" },
      { ...bookmark("a"), title: "工具 A" },
    ];
    const { result, rerender } = renderHook(({ query }) => usePagedBookmarks({
      userId, dataset, initialItems: [], initialTotal: 0, initialKey: cacheKey(initialQuery), query,
    }), { initialProps: { query: initialQuery } });
    rerender({ query: { ...initialQuery, sort: "title" } });
    expect(result.current.items.map((item) => item.id)).toEqual(["z", "a"]);
    for (const q of ["工具 z", "50\\% off", "J_UR%al", "精选", "书签", "com/z"]) {
      rerender({ query: { ...initialQuery, q } });
      expect(result.current.items.map((item) => item.id)).toEqual(["z"]);
    }
    const skills = [12, 42, 99].map((installs) => ({
      ...bookmark(String(installs)), kind: "skill" as const,
      meta: { source: "org/repo", skillId: "create", partial: installs !== 99, installs },
    }));
    const query = { ...initialQuery, kind: "skill" as const, q: "ORG/", partialOnly: true, sort: "installs" as const };
    const library = renderHook(() => usePagedBookmarks({
      userId, dataset: skills, initialItems: [], initialTotal: 0, initialKey: cacheKey(query), query,
    }));
    expect(library.result.current.items.map((item) => item.id)).toEqual(["42", "12"]);
    expect(readBookmarks).not.toHaveBeenCalled();
  });
});

it("never treats a wall preview as the first all-items page and keeps pagination across warmup", async () => {
  clearCollectionCache();
  readBookmarks.mockReset();
  const all = Array.from({ length: 42 }, (_, i) => bookmark(String(i).padStart(2, "0"))).reverse();
  const key = cacheKey(initialQuery);
  const view = renderHook(({ previewOnly, dataset }: { previewOnly: boolean; dataset?: Bookmark[] }) =>
    usePagedBookmarks({
      userId, query: initialQuery, initialItems: [], initialTotal: 0, initialKey: key, previewOnly, dataset,
    }), { initialProps: { previewOnly: true } as { previewOnly: boolean; dataset?: Bookmark[] } });
  expect(view.result.current.loading).toBe(false);
  expect(getCollectionCache(key)).toBeUndefined();
  expect(readBookmarks).not.toHaveBeenCalled();
  readBookmarks.mockResolvedValueOnce({ ok: true, items: all.slice(0, 15), total: 42 })
    .mockResolvedValueOnce({ ok: true, items: all.slice(15, 30), total: 42 });
  view.rerender({ previewOnly: false });
  await waitFor(() => expect(view.result.current.items).toHaveLength(15));
  await act(() => view.result.current.loadMore());
  expect(getCollectionCache(key)).toMatchObject({ total: 42, pages: 2 });
  view.rerender({ previewOnly: false, dataset: all });
  expect(view.result.current.items).toEqual(all.slice(0, 30));
  expect(readBookmarks).toHaveBeenCalledTimes(2);
});
