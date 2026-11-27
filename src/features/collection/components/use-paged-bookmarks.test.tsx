import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Bookmark } from "@/server/db/bookmarks";
import {
  clearCollectionCache,
  getCollectionCache,
  setCollectionCache,
} from "./collection-cache";

const { listBookmarksAction, listBookmarkIdsAction, toastError } = vi.hoisted(() => ({
  listBookmarksAction: vi.fn(),
  listBookmarkIdsAction: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@/features/collection/actions", () => ({
  listBookmarksAction,
  listBookmarkIdsAction,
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

const initialQuery: CollectionQuery = {
  kind: "site",
  folderIds: null,
  unfiled: false,
  tag: null,
  q: "",
  sort: "recent",
};

describe("usePagedBookmarks", () => {
  beforeEach(() => {
    clearCollectionCache();
    listBookmarksAction.mockReset();
    listBookmarkIdsAction.mockReset();
    toastError.mockReset();
  });

  it("keeps the server-provided first page until filters change", () => {
    const { result } = renderHook(() =>
      usePagedBookmarks({
        initialItems: [bookmark("initial")],
        initialTotal: 1,
        initialKey: JSON.stringify(initialQuery),
        query: initialQuery,
      }),
    );

    expect(result.current.items.map((item) => item.id)).toEqual(["initial"]);
    expect(result.current.total).toBe(1);
    expect(listBookmarksAction).not.toHaveBeenCalled();
    expect(getCollectionCache(JSON.stringify(initialQuery))).toMatchObject({
      total: 1,
      pages: 1,
    });
  });

  it("loads the first page again when filters change", async () => {
    listBookmarksAction.mockResolvedValue({
      ok: true,
      items: [bookmark("match")],
      total: 1,
      page: 1,
      pageSize: 15,
    });

    const { result, rerender } = renderHook(
      ({ query }) =>
        usePagedBookmarks({
          initialItems: [bookmark("initial")],
          initialTotal: 1,
          initialKey: JSON.stringify(initialQuery),
          query,
        }),
      { initialProps: { query: initialQuery } },
    );

    rerender({ query: { ...initialQuery, q: "match" } });

    await waitFor(() => expect(result.current.items.map((item) => item.id)).toEqual(["match"]));
    expect(listBookmarksAction).toHaveBeenCalledWith(
      expect.objectContaining({ q: "match", page: 1 }),
    );
  });

  it("ignores a stale first-page response that resolves after a newer query", async () => {
    type PageResult = { ok: true; items: Bookmark[]; total: number; page: number; pageSize: number };
    let resolveOld!: (value: PageResult) => void;
    let resolveNew!: (value: PageResult) => void;
    listBookmarksAction
      .mockImplementationOnce(
        () => new Promise<PageResult>((resolve) => { resolveOld = resolve; }),
      )
      .mockImplementationOnce(
        () => new Promise<PageResult>((resolve) => { resolveNew = resolve; }),
      );

    const { result, rerender } = renderHook(
      ({ query }) =>
        usePagedBookmarks({
          initialItems: [bookmark("initial")],
          initialTotal: 419,
          initialKey: JSON.stringify(initialQuery),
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
    expect(getCollectionCache(JSON.stringify({ ...initialQuery, tag: "old" }))).toBeUndefined();
    expect(getCollectionCache(JSON.stringify({ ...initialQuery, unfiled: true }))).toMatchObject({
      total: 0,
      pages: 1,
    });
  });

  it("appends the next page on load more", async () => {
    const nextQuery = { ...initialQuery, sort: "oldest" as const };
    listBookmarksAction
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
          initialItems: [],
          initialTotal: 0,
          initialKey: JSON.stringify(initialQuery),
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
    expect(getCollectionCache(JSON.stringify(nextQuery))).toMatchObject({
      total: 2,
      pages: 2,
    });
  });

  it("shows a first-page load failure in place without a toast", async () => {
    listBookmarksAction.mockResolvedValue({
      ok: false,
      message: "加载失败，请稍后重试",
      code: "UNKNOWN",
    });

    const { result, rerender } = renderHook(
      ({ query }) =>
        usePagedBookmarks({
          initialItems: [bookmark("initial")],
          initialTotal: 1,
          initialKey: JSON.stringify(initialQuery),
          query,
        }),
      { initialProps: { query: initialQuery } },
    );

    rerender({ query: { ...initialQuery, q: "fail" } });

    await waitFor(() => {
      expect(result.current.error).toBe("加载失败，请稍后重试");
    });
    expect(result.current.items).toEqual([]);
    expect(toastError).not.toHaveBeenCalled();
  });

  it("retries the first page and clears the error on success", async () => {
    listBookmarksAction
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
          initialItems: [],
          initialTotal: 0,
          initialKey: JSON.stringify(initialQuery),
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
    expect(listBookmarksAction).toHaveBeenCalledTimes(2);
  });

  it("keeps loaded items when loading more fails", async () => {
    listBookmarksAction.mockResolvedValue({
      ok: false,
      message: "加载更多失败",
      code: "UNKNOWN",
    });

    const { result } = renderHook(() =>
      usePagedBookmarks({
        initialItems: [bookmark("existing")],
        initialTotal: 2,
        initialKey: JSON.stringify(initialQuery),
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
    const key = JSON.stringify(initialQuery);
    setCollectionCache(key, {
      items: [bookmark("cached-1"), bookmark("cached-2")],
      total: 30,
      pages: 2,
    });
    listBookmarksAction.mockImplementation(async (input: { page: number }) => ({
      ok: true,
      items: [bookmark(`page-${input.page}`)],
      total: 30,
      page: input.page,
      pageSize: 15,
    }));

    const { result } = renderHook(() =>
      usePagedBookmarks({
        initialItems: [bookmark("ssr")],
        initialTotal: 30,
        initialKey: key,
        query: initialQuery,
      }),
    );

    expect(result.current.items.map((item) => item.id)).toEqual(["cached-1", "cached-2"]);
    expect(result.current.loading).toBe(false);

    await waitFor(() => expect(listBookmarksAction).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(result.current.items.map((item) => item.id)).toEqual(["page-1", "page-2"]),
    );
    expect(result.current.loading).toBe(false);
    expect(getCollectionCache(key)).toMatchObject({ total: 30, pages: 2 });
  });

  it("keeps cached items when silent revalidation fails", async () => {
    const key = JSON.stringify(initialQuery);
    setCollectionCache(key, {
      items: [bookmark("cached")],
      total: 1,
      pages: 1,
    });
    listBookmarksAction.mockResolvedValue({
      ok: false,
      message: "后台刷新失败",
      code: "UNKNOWN",
    });

    const { result } = renderHook(() =>
      usePagedBookmarks({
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
    const key = JSON.stringify(cachedQuery);
    setCollectionCache(key, {
      items: [bookmark("cached")],
      total: 1,
      pages: 1,
    });
    listBookmarksAction.mockResolvedValue({
      ok: true,
      items: [bookmark("fresh")],
      total: 1,
      page: 1,
      pageSize: 15,
    });

    const { result, rerender } = renderHook(
      ({ query }) =>
        usePagedBookmarks({
          initialItems: [bookmark("initial")],
          initialTotal: 1,
          initialKey: JSON.stringify(initialQuery),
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
});
