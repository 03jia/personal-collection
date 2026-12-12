"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { listBookmarksAction } from "@/features/collection/actions";
import { collectionCacheKey, toCollectionQuery } from "@/features/collection/url-state";
import { COLLECTION_PAGE_SIZE, type CollectionKind } from "@/lib/kinds";
import type { Bookmark, Folder, SortKey } from "@/server/db/bookmarks";
import {
  clearCollectionCache,
  getCollectionCache,
  isCollectionCacheEpochCurrent,
  requestCollectionPage,
  setCollectionCache,
} from "./collection-cache";

export type FolderPreview = {
  items: Bookmark[];
  total: number;
  pages: number;
  loading: boolean;
  error: string | null;
  loadMoreError: boolean;
};

const EMPTY: FolderPreview = { items: [], total: 0, pages: 0, loading: false, error: null, loadMoreError: false };

/**
 * 文件夹浮层里的直属收藏：展开到某个文件夹时才请求，按页加载，结果与列表共用同一份客户端缓存
 * （缓存键与进入该文件夹后的列表一致，进入后直接命中）。不改后端，复用单文件夹查询。
 */
export function useFolderPreview({ userId, kind, folders, sort }: {
  userId?: string;
  kind: CollectionKind;
  folders: Folder[];
  sort: SortKey;
}) {
  const [entries, setEntries] = useState<Record<string, FolderPreview>>({});
  const entriesRef = useRef(entries);
  entriesRef.current = entries;
  const foldersRef = useRef(folders);
  foldersRef.current = folders;
  const inflight = useRef(new Set<string>());

  useEffect(() => {
    setEntries({});
  }, [userId, kind, sort]);

  const patch = useCallback((id: string, next: Partial<FolderPreview>) => {
    setEntries((prev) => ({ ...prev, [id]: { ...(prev[id] ?? EMPTY), ...next } }));
  }, []);

  const queryOf = useCallback(
    (id: string) => toCollectionQuery({ folder: id, tag: null, q: "", sort }, foldersRef.current, kind),
    [kind, sort],
  );

  const loadPage = useCallback(
    async (id: string, page: number) => {
      if (!userId || inflight.current.has(id)) return;
      const query = queryOf(id);
      const key = collectionCacheKey(userId, query);
      inflight.current.add(id);
      patch(id, page === 1 ? { loading: true, error: null, loadMoreError: false } : { loading: true, loadMoreError: false });

      const response = await requestCollectionPage(key, page, () =>
        listBookmarksAction({ expectedUserId: userId, ...query, page, pageSize: COLLECTION_PAGE_SIZE }),
      );
      inflight.current.delete(id);
      if (!isCollectionCacheEpochCurrent(response.epoch)) {
        patch(id, { loading: false });
        return;
      }
      if (!response.result.ok) {
        if (response.result.code === "UNAUTHENTICATED") clearCollectionCache();
        patch(id, page === 1
          ? { loading: false, error: response.result.message }
          : { loading: false, loadMoreError: true });
        return;
      }

      const base = page === 1 ? [] : (entriesRef.current[id]?.items ?? []);
      const seen = new Set(base.map((item) => item.id));
      const items = [...base, ...response.result.items.filter((item) => !seen.has(item.id))];
      const entry = { items, total: response.result.total, pages: page };
      setCollectionCache(key, entry, response.epoch);
      patch(id, { ...entry, loading: false, error: null, loadMoreError: false });
    },
    [userId, queryOf, patch],
  );

  const ensure = useCallback(
    (id: string): Promise<void> => {
      const current = entriesRef.current[id];
      if (current && (current.loading || current.pages > 0)) return Promise.resolve();
      if (userId) {
        const cached = getCollectionCache(collectionCacheKey(userId, queryOf(id)));
        if (cached) {
          patch(id, { items: cached.items, total: cached.total, pages: cached.pages, loading: false, error: null });
          return Promise.resolve();
        }
      }
      return loadPage(id, 1);
    },
    [userId, queryOf, patch, loadPage],
  );

  const loadMore = useCallback(
    (id: string) => {
      const current = entriesRef.current[id];
      if (!current || current.loading) return;
      void loadPage(id, current.pages + 1);
    },
    [loadPage],
  );

  /** 浮层关闭时清掉内存里的预览；下次打开先查缓存（增删改后缓存已清空，会重新请求）。 */
  const reset = useCallback(() => setEntries({}), []);

  const get = useCallback((id: string) => entries[id] ?? EMPTY, [entries]);

  return { get, ensure, loadMore, reset };
}
