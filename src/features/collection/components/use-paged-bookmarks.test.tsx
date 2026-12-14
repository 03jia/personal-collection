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
    setStaleCollectionCache(key, { items: [bookmark("cached-private")], total: 30, pages: 2 });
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

  it("hydrates from cache and silently revalidates every cached page", async () => {
    const key = cacheKey(initialQuery);
    setStaleCollectionCache(key, {
      items: [bookmark("cached-1"), bookmark("cached-2")],
      total: 30,
      pages: 2,
    });
    readBookmarks.mockImplementation(async (input: { page: number }) => ({
      ok: true,
      items: [bookmark(`page-${input.page}`)],
      total: 30,
      page: input.page,
      pageSize: 15,
    }));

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

    await waitFor(() => expect(readBookmarks).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(result.current.items.map((item) => item.id)).toEqual(["page-1", "page-2"]),
    );
    expect(result.current.loading).toBe(false);
    expect(getCollectionCache(key)).toMatchObject({ total: 30, pages: 2 });
  });

  it("keeps cached items when silent revalidation fails", async () => {
    const key = cacheKey(initialQuery);
    setStaleCollectionCache(key, {
      items: [bookmark("cached")],
      total: 1,
      pages: 1,
    });
    readBookmarks.mockResolvedValue({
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
    expect(getCollectionCache(key)).toMatchObject({ total: 1, pages: 1 });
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
