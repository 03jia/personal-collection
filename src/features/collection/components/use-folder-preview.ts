"use client";

import { useCallback, useContext, useLayoutEffect, useRef, useState } from "react";
import { FolderGroups } from "./use-collection-dataset";
import { readBookmarks } from "@/features/collection/reads";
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
 * 浮层直接切片展示本地分组。超出内存上限时按需请求，并与进入文件夹后的列表共用分页缓存。
 */
export function useFolderPreview({ userId, kind, folders, sort }: {
  userId?: string;
  kind: CollectionKind;
  folders: Folder[];
  sort: SortKey;
}) {
  const groups = useContext(FolderGroups);
  const [entries, setEntries] = useState<Record<string, FolderPreview>>({});
  const entriesRef = useRef(entries);
  entriesRef.current = entries;
  const foldersRef = useRef(folders);
  foldersRef.current = folders;
  const inflight = useRef(new Set<string>());

  const reset = useCallback(() => {
    inflight.current = new Set();
    setEntries({});
  }, []);

  useLayoutEffect(() => {
    setEntries(entries => Object.keys(entries).length ? {} : entries);
    return () => { inflight.current = new Set(); };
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
      const batch = inflight.current;
      batch.add(id);
      patch(id, page === 1 ? { loading: true, error: null, loadMoreError: false } : { loading: true, loadMoreError: false });

      const response = await requestCollectionPage(key, page, () =>
        readBookmarks({ expectedUserId: userId, ...query, page, pageSize: COLLECTION_PAGE_SIZE }),
      );
      if (batch !== inflight.current) return;
      batch.delete(id);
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
      if (groups) return Promise.resolve();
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
    [groups, userId, queryOf, patch, loadPage],
  );

  const loadMore = useCallback(
    (id: string) => {
      if (groups) {
        patch(id, { pages: (entriesRef.current[id]?.pages ?? 1) + 1 });
        return;
      }
      const current = entriesRef.current[id];
      if (!current || current.loading) return;
      void loadPage(id, current.pages + 1);
    },
    [groups, loadPage, patch],
  );

  const get = useCallback((id: string) => {
    if (!groups) return entries[id] ?? EMPTY;
    const items = groups.get(id) ?? [];
    const pages = entries[id]?.pages ?? 1;
    return { ...EMPTY, items: items.slice(0, pages * COLLECTION_PAGE_SIZE), total: items.length, pages };
  }, [groups, entries]);

  return { get, ensure, loadMore, reset, local: Boolean(groups) };
}
