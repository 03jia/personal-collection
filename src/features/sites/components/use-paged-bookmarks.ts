"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { COLLECTION_PAGE_SIZE, type CollectionKind } from "@/lib/kinds";
import { notifyFailure } from "@/lib/action-feedback";
import { listBookmarkIdsAction, listBookmarksAction } from "@/features/collection/actions";
import type { Bookmark, SortKey } from "@/server/db/bookmarks";

export type CollectionQuery = {
  kind: CollectionKind;
  folderIds: string[] | null;
  unfiled: boolean;
  tag: string | null;
  q: string;
  sort: SortKey;
  partialOnly?: boolean;
};

export function usePagedBookmarks({
  initialItems,
  initialTotal,
  initialKey,
  query,
}: {
  initialItems: Bookmark[];
  initialTotal: number;
  initialKey: string;
  query: CollectionQuery;
}) {
  const [items, setItems] = useState(initialItems);
  const [total, setTotal] = useState(initialTotal);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [selectingAll, setSelectingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  const queryRef = useRef(query);
  queryRef.current = query;

  const pageRef = useRef(1);
  const requestRef = useRef(0);
  const keyRef = useRef(initialKey);
  const key = JSON.stringify(query);

  const loadFirstPage = useCallback(async () => {
    const token = ++requestRef.current;
    pageRef.current = 1;
    setItems([]);
    setTotal(0);
    setLoading(true);
    setError(null);
    setErrorCode(null);
    setLoadMoreError(false);

    const result = await listBookmarksAction({
      ...queryRef.current,
      page: 1,
      pageSize: COLLECTION_PAGE_SIZE,
    });
    if (token !== requestRef.current) return;
    setLoading(false);
    if (!result.ok) {
      setError(result.message);
      setErrorCode(result.code ?? null);
      return;
    }
    setItems(result.items);
    setTotal(result.total);
  }, []);

  useEffect(() => {
    if (key === keyRef.current) return;
    keyRef.current = key;
    void loadFirstPage();
  }, [key, loadFirstPage]);

  const loadMore = useCallback(async () => {
    if (loading || loadingMore) return;
    const token = requestRef.current;
    const next = pageRef.current + 1;
    setLoadingMore(true);
    setLoadMoreError(false);
    const result = await listBookmarksAction({
      ...queryRef.current,
      page: next,
      pageSize: COLLECTION_PAGE_SIZE,
    });
    if (token !== requestRef.current) return;
    setLoadingMore(false);
    if (!result.ok) {
      notifyFailure(result);
      setLoadMoreError(true);
      return;
    }
    pageRef.current = next;
    setItems((prev) => {
      const seen = new Set(prev.map((item) => item.id));
      return [...prev, ...result.items.filter((item) => !seen.has(item.id))];
    });
    setTotal(result.total);
  }, [loading, loadingMore]);

  const loadAllIds = useCallback(async () => {
    setSelectingAll(true);
    const result = await listBookmarkIdsAction(queryRef.current);
    setSelectingAll(false);
    if (!result.ok) {
      notifyFailure(result);
      return null;
    }
    return result;
  }, []);

  const reload = useCallback(async () => {
    const token = ++requestRef.current;
    const pages = pageRef.current;
    setLoading(true);
    const results = await Promise.all(
      Array.from({ length: pages }, (_, index) =>
        listBookmarksAction({
          ...queryRef.current,
          page: index + 1,
          pageSize: COLLECTION_PAGE_SIZE,
        }),
      ),
    );
    if (token !== requestRef.current) return;
    setLoading(false);
    const failed = results.find((result) => !result.ok);
    if (failed && !failed.ok) {
      notifyFailure(failed);
      return;
    }
    const first = results[0];
    setItems(results.flatMap((result) => (result.ok ? result.items : [])));
    if (first.ok) setTotal(first.total);
  }, []);

  return {
    items,
    total,
    loading,
    loadingMore,
    loadMoreError,
    selectingAll,
    error,
    errorCode,
    hasMore: items.length < total,
    loadMore,
    loadAllIds,
    reload,
    retry: loadFirstPage,
  };
}
