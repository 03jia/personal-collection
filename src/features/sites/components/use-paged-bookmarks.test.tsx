import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Bookmark } from "@/server/db/bookmarks";

const { listBookmarksAction, listBookmarkIdsAction } = vi.hoisted(() => ({
  listBookmarksAction: vi.fn(),
  listBookmarkIdsAction: vi.fn(),
}));

vi.mock("@/features/collection/actions", () => ({
  listBookmarksAction,
  listBookmarkIdsAction,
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
    archived: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

const initialQuery: CollectionQuery = {
  kind: "site",
  archived: false,
  folderIds: null,
  unfiled: false,
  tag: null,
  q: "",
  sort: "recent",
};

describe("usePagedBookmarks", () => {
  beforeEach(() => {
    listBookmarksAction.mockReset();
    listBookmarkIdsAction.mockReset();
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

  it("appends the next page on load more", async () => {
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
        items: [bookmark("second")],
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

    rerender({ query: { ...initialQuery, sort: "oldest" } });
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    expect(result.current.hasMore).toBe(true);

    await act(async () => {
      await result.current.loadMore();
    });

    expect(result.current.items.map((item) => item.id)).toEqual(["first", "second"]);
    expect(result.current.hasMore).toBe(false);
  });
});
