"use client";

import { refreshPagesInOrder } from "@/lib/refresh-pages";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { COLLECTION_PAGE_SIZE } from "@/lib/kinds";
import { filterCollection, groupCollection, sortCollection } from "../local-collection";
import { notifyFailure } from "@/lib/action-feedback";
import { readBookmarkIds, readBookmarks } from "@/features/collection/reads";
import type { Failure } from "@/features/collection/action-guard";
import { collectionCacheKey, type CollectionQuery } from "@/features/collection/url-state";
import type { Bookmark } from "@/server/db/bookmarks";
import {
  clearCollectionCache,
  getCollectionCache,
  isCollectionCacheEpochCurrent,
  isCollectionCacheFresh,
  requestCollectionPage,
  setCollectionCache,
  type StoredCollectionCacheEntry,
} from "./collection-cache";

export type { CollectionQuery };

// 网站复查每次最多读取 8 个逻辑页（GET /api/collection 上限 120 条）。
const SITE_REFRESH_PAGES = 8;

function refreshRanges(pages: number, kind: CollectionQuery["kind"]) {
  const maxPages = kind === "site" ? SITE_REFRESH_PAGES : 1;
  const ranges = [];
  for (let offset = 0; offset < pages;) {
    let size = Math.min(maxPages, pages - offset);
    // API 用 (page - 1) * pageSize 定位。尾段必须整除已读页数，才能紧接上一段。
    while (offset % size !== 0) size--;
    ranges.push({ page: offset / size + 1, pageSize: size * COLLECTION_PAGE_SIZE });
    offset += size;
  }
  return ranges;
}

export function usePagedBookmarks({
  userId,
  initialItems,
  initialTotal,
  initialKey: seedKey,
  previewOnly = false,
  dataset,
  refreshDataset,
  query,
}: {
  userId: string;
  initialItems: Bookmark[];
  initialTotal: number;
  /** 全量首屏没有可供分页回退复用的第一页。 */
  initialKey: string | null;
  /** 预览不属于「全部」列表，不能当成已加载的第一页。 */
  previewOnly?: boolean;
  dataset?: Bookmark[];
  refreshDataset?: () => Promise<void>;
  query: CollectionQuery;
}) {
  const initialKey = previewOnly ? null : seedKey;
  const sorted = useMemo(() => dataset && sortCollection(dataset, query.sort), [dataset, query.sort]);
  const groups = useMemo(() => sorted && groupCollection(sorted), [sorted]);
  const filtered = useMemo(() => sorted && filterCollection(sorted, query), [sorted, query]);
  const [windowSize, setWindowSize] = useState({ key: initialKey, count: COLLECTION_PAGE_SIZE });
  const [mountedEntry] = useState<StoredCollectionCacheEntry | null>(
    () => dataset || !initialKey ? null : getCollectionCache(initialKey) ?? null,
  );
  const [items, setItems] = useState<Bookmark[]>(() => mountedEntry?.items ?? initialItems);
  const [total, setTotal] = useState(() => mountedEntry?.total ?? initialTotal);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [selectingAll, setSelectingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  const queryRef = useRef(query);
  queryRef.current = query;

  const itemsRef = useRef(items);
  itemsRef.current = items;

  const pageRef = useRef(mountedEntry?.pages ?? 1);
  const requestRef = useRef(0);
  const keyRef = useRef(dataset ? null : initialKey);
  const revalidatingRef = useRef(false);
  const didInitRef = useRef(false);
  const activeRef = useRef(true);
  const key = collectionCacheKey(userId, query);

  useEffect(() => {
    activeRef.current = true;
    return () => { activeRef.current = false; };
  }, []);

  const expireSession = useCallback((failure: Failure) => {
    if (failure.code !== "UNAUTHENTICATED") return;
    clearCollectionCache();
    requestRef.current += 1;
    itemsRef.current = [];
    pageRef.current = 1;
    revalidatingRef.current = false;
    setItems([]);
    setTotal(0);
    setLoading(false);
    setLoadingMore(false);
    setSelectingAll(false);
    setError(failure.message);
    setErrorCode(failure.code);
  }, []);

  const loadFirstPage = useCallback(async () => {
    const token = ++requestRef.current;
    const cacheKey = keyRef.current;
    if (!cacheKey) return;
    revalidatingRef.current = false;
    pageRef.current = 1;
    setLoading(true);
    setLoadingMore(false);
    setError(null);
    setErrorCode(null);
    setLoadMoreError(false);

    const response = await requestCollectionPage(cacheKey, 1, () =>
      readBookmarks({
        expectedUserId: userId,
        ...queryRef.current,
        page: 1,
        pageSize: COLLECTION_PAGE_SIZE,
      }),
    );
    if (!activeRef.current || token !== requestRef.current) return;
    setLoading(false);
    if (!isCollectionCacheEpochCurrent(response.epoch)) return;

    const result = response.result;
    if (!result.ok) {
      expireSession(result);
      setError(result.message);
      setErrorCode(result.code ?? null);
      return;
    }

    const entry = { items: result.items, total: result.total, pages: 1 };
    if (!setCollectionCache(cacheKey, entry, response.epoch)) return;
    itemsRef.current = result.items;
    setItems(result.items);
    setTotal(result.total);
  }, [userId, expireSession]);

  const refreshPages = useCallback(async (pages: number, silent: boolean) => {
    const token = ++requestRef.current;
    const cacheKey = keyRef.current;
    if (!cacheKey) return;
    revalidatingRef.current = silent;
    if (!silent) {
      setLoading(true);
      setLoadingMore(false);
    }

    const query = queryRef.current;
    const ranges = refreshRanges(pages, query.kind);
    const responses = await refreshPagesInOrder(ranges.length, index => {
      const { page, pageSize } = ranges[index];
      return requestCollectionPage(cacheKey, page,
        () => readBookmarks({ expectedUserId: userId, ...query, page, pageSize }), pageSize);
    }, () => activeRef.current && token === requestRef.current);
    if (!activeRef.current || token !== requestRef.current) return;
    revalidatingRef.current = false;
    if (!silent) setLoading(false);
    if (!responses.every((response) => isCollectionCacheEpochCurrent(response.epoch))) return;

    const failed = responses.find(({ result }) => !result.ok && result.code === "UNAUTHENTICATED")
      ?? responses.find(({ result }) => !result.ok);
    if (failed && !failed.result.ok) {
      expireSession(failed.result);
      notifyFailure(failed.result);
      return;
    }

    const first = responses[0];
    if (!first || !first.result.ok) return;
    const requestEpoch = first.epoch;
    const seen = new Set<string>();
    const nextItems: Bookmark[] = [];
    for (const response of responses) {
      if (!response.result.ok) continue;
      for (const item of response.result.items) {
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        nextItems.push(item);
      }
    }

    const entry = { items: nextItems, total: first.result.total, pages };
    if (!setCollectionCache(cacheKey, entry, requestEpoch)) return;
    itemsRef.current = nextItems;
    setItems(nextItems);
    setTotal(first.result.total);
    pageRef.current = pages;
  }, [userId, expireSession]);

  useEffect(() => {
    if (didInitRef.current || dataset || !initialKey || !keyRef.current) return;
    didInitRef.current = true;
    if (mountedEntry) {
      if (!isCollectionCacheFresh(mountedEntry)) void refreshPages(mountedEntry.pages, true);
      return;
    }
    setCollectionCache(initialKey, {
      items: initialItems,
      total: initialTotal,
      pages: 1,
    });
  }, [initialItems, initialTotal, initialKey, mountedEntry, refreshPages, dataset]);

  useEffect(() => {
    if (dataset || previewOnly) {
      keyRef.current = null;
      requestRef.current += 1;
      return;
    }
    if (key === keyRef.current) return;
    // 新查询即使命中新鲜缓存而不发请求，也必须使上个查询的所有响应失效。
    requestRef.current += 1;
    revalidatingRef.current = false;
    setSelectingAll(false);
    keyRef.current = key;

    const cached = getCollectionCache(key);
    if (cached) {
      pageRef.current = cached.pages;
      itemsRef.current = cached.items;
      setItems(cached.items);
      setWindowSize({ key, count: cached.pages * COLLECTION_PAGE_SIZE });
      setTotal(cached.total);
      setLoading(false);
      setLoadingMore(false);
      setLoadMoreError(false);
      setError(null);
      setErrorCode(null);
      if (!isCollectionCacheFresh(cached)) void refreshPages(cached.pages, true);
      return;
    }
    void loadFirstPage();
  }, [key, loadFirstPage, refreshPages, dataset, previewOnly]);

  const loadMore = useCallback(async () => {
    if (loading || loadingMore || revalidatingRef.current || keyRef.current !== key) return;
    const token = requestRef.current;
    const cacheKey = keyRef.current;
    if (!cacheKey) return;
    const next = pageRef.current + 1;
    setLoadingMore(true);
    setLoadMoreError(false);
    const response = await requestCollectionPage(cacheKey, next, () =>
      readBookmarks({
        expectedUserId: userId,
        ...queryRef.current,
        page: next,
        pageSize: COLLECTION_PAGE_SIZE,
      }),
    );
    if (!activeRef.current || token !== requestRef.current) return;
    setLoadingMore(false);
    if (!isCollectionCacheEpochCurrent(response.epoch)) return;

    const result = response.result;
    if (!result.ok) {
      expireSession(result);
      notifyFailure(result);
      setLoadMoreError(true);
      return;
    }

    const seen = new Set(itemsRef.current.map((item) => item.id));
    const merged = [
      ...itemsRef.current,
      ...result.items.filter((item) => !seen.has(item.id)),
    ];
    const entry = { items: merged, total: result.total, pages: next };
    if (!setCollectionCache(cacheKey, entry, response.epoch)) return;

    itemsRef.current = merged;
    pageRef.current = next;
    setItems(merged);
    setWindowSize({ key, count: next * COLLECTION_PAGE_SIZE });
    setTotal(result.total);
  }, [loading, loadingMore, userId, expireSession, key]);

  const loadAllIds = useCallback(async () => {
    if (loading || keyRef.current !== key) return null;
    const token = requestRef.current;
    setSelectingAll(true);
    const result = await readBookmarkIds({ ...queryRef.current, expectedUserId: userId });
    if (!activeRef.current) return null;
    setSelectingAll(false);
    if (token !== requestRef.current) return null;
    if (!result.ok) {
      expireSession(result);
      notifyFailure(result);
      return null;
    }
    return result;
  }, [userId, expireSession, loading, key]);

  const reload = useCallback(async () => {
    await refreshPages(Math.max(1, pageRef.current), false);
  }, [refreshPages]);

  // 筛选变化时当次 render 就返回新结果，不经过 loading 或上一组筛选。
  if (filtered) {
    const count = key === windowSize.key ? windowSize.count : COLLECTION_PAGE_SIZE;
    return {
      groups,
      items: filtered.slice(0, count),
      total: filtered.length,
      loading: false,
      loadingMore: false,
      loadMoreError: false,
      selectingAll: false,
      error: null,
      errorCode: null,
      hasMore: count < filtered.length,
      loadMore: async () => setWindowSize({ key, count: count + COLLECTION_PAGE_SIZE }),
      loadAllIds: async () => ({ ids: filtered.map((item) => item.id), truncated: false }),
      reload: refreshDataset ?? reload,
      retry: refreshDataset ?? reload,
    };
  }

  return {
    groups,
    items,
    total,
    loading: !previewOnly && (loading || keyRef.current !== key),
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
