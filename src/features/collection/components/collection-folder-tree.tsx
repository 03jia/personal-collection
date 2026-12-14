"use client";

import { useContext, useId, useRef, useState } from "react";
import { ChevronIcon, FolderIcon } from "@/components/icons";
import { COLLECTION_PAGE_SIZE, type CollectionKind } from "@/lib/kinds";
import { cn } from "@/lib/utils";
import { FolderGroups } from "./use-collection-dataset";
import { readBookmarks } from "@/features/collection/reads";
import {
  collectionCacheKey,
  toCollectionQuery,
  type CollectionUrlState,
} from "@/features/collection/url-state";
import type { Bookmark, Folder } from "@/server/db/bookmarks";
import { BookmarkCompactRow } from "@/features/sites/components/bookmark-card";
import {
  clearCollectionCache,
  getCollectionCache,
  isCollectionCacheEpochCurrent,
  requestCollectionPage,
  setCollectionCache,
} from "./collection-cache";

const PREVIEW_PAGES = 2;
const PREVIEW_SIZE = COLLECTION_PAGE_SIZE * PREVIEW_PAGES;

type PreviewState = {
  items: Bookmark[];
  total: number;
  pages: number;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  loadMoreError: boolean;
};

type PreviewData = Pick<PreviewState, "items" | "total" | "pages">;

const EMPTY_PREVIEW: PreviewState = {
  items: [],
  total: 0,
  pages: 0,
  loading: false,
  loadingMore: false,
  error: null,
  loadMoreError: false,
};

type Props = {
  userId: string;
  kind: CollectionKind;
  folders: Folder[];
  parentId: string | null;
  state: CollectionUrlState;
  onOpen: (id: string) => void;
  onEditBookmark: (item: Bookmark) => void;
  onDeleteBookmark: (item: Bookmark) => void;
  depth?: number;
};

function mergeItems(current: Bookmark[], next: Bookmark[]): Bookmark[] {
  const seen = new Set(current.map((item) => item.id));
  return [...current, ...next.filter((item) => !seen.has(item.id))];
}

export function CollectionFolderTree({
  userId,
  kind,
  folders,
  parentId,
  state,
  onOpen,
  onEditBookmark,
  onDeleteBookmark,
  depth = 0,
}: Props) {
  const groups = useContext(FolderGroups);
  const treeId = useId();
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [previews, setPreviews] = useState<Record<string, PreviewState>>({});
  const previewsRef = useRef(previews);
  previewsRef.current = previews;
  const loadingRef = useRef(new Set<string>());

  const foldersByParent = new Map<string | null, Folder[]>();
  for (const item of folders) {
    const list = foldersByParent.get(item.parentId) ?? [];
    list.push(item);
    foldersByParent.set(item.parentId, list);
  }

  function previewOf(id: string): PreviewState {
    if (!groups) return previews[id] ?? EMPTY_PREVIEW;
    const items = groups.get(id) ?? [];
    const pages = previews[id]?.pages || PREVIEW_PAGES;
    return { ...EMPTY_PREVIEW, pages, items: items.slice(0, pages * COLLECTION_PAGE_SIZE), total: items.length };
  }

  function updatePreview(id: string, patch: Partial<PreviewState>) {
    setPreviews((prev) => ({
      ...prev,
      [id]: { ...(prev[id] ?? EMPTY_PREVIEW), ...patch },
    }));
  }

  function queryOf(id: string) {
    return toCollectionQuery({ ...state, folder: id, q: "", tag: null }, folders, kind);
  }

  function expireSession(code: string | undefined) {
    if (code !== "UNAUTHENTICATED") return;
    clearCollectionCache();
    loadingRef.current.clear();
    setPreviews({});
  }

  function toggle(id: string) {
    const open = !expanded.has(id);
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    if (open && !groups) void ensurePreview(id);
  }

  async function ensurePreview(id: string) {
    const key = collectionCacheKey(userId, queryOf(id));
    if (loadingRef.current.has(id)) return;
    const current = previewsRef.current[id];
    if (current?.items.length && getCollectionCache(key)) return;

    const cached = getCollectionCache(key);
    if (cached) {
      updatePreview(id, {
        items: cached.items,
        total: cached.total,
        pages: cached.pages,
        loading: false,
        error: null,
      });
      const target = Math.min(cached.total, PREVIEW_SIZE);
      if (cached.items.length < target) {
        void loadMore(id, cached);
      }
      return;
    }

    loadingRef.current.add(id);
    updatePreview(id, { loading: true, error: null, loadMoreError: false });

    const first = await requestCollectionPage(key, 1, () =>
      readBookmarks({
        expectedUserId: userId,
        ...queryOf(id),
        page: 1,
        pageSize: COLLECTION_PAGE_SIZE,
      }),
    );
    if (!isCollectionCacheEpochCurrent(first.epoch)) {
      loadingRef.current.delete(id);
      return;
    }
    if (!first.result.ok) {
      expireSession(first.result.code);
      loadingRef.current.delete(id);
      updatePreview(id, { loading: false, error: first.result.message });
      return;
    }

    let items = first.result.items;
    let total = first.result.total;
    let pages = 1;
    let loadMoreError = false;

    if (items.length < Math.min(total, PREVIEW_SIZE)) {
      const second = await requestCollectionPage(key, 2, () =>
        readBookmarks({
          expectedUserId: userId,
          ...queryOf(id),
          page: 2,
          pageSize: COLLECTION_PAGE_SIZE,
        }),
      );
      if (!isCollectionCacheEpochCurrent(second.epoch) || second.epoch !== first.epoch) {
        loadingRef.current.delete(id);
        setPreviews((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
        return;
      }
      if (second.result.ok) {
        items = mergeItems(items, second.result.items);
        total = second.result.total;
        pages = 2;
      } else if (second.result.code === "UNAUTHENTICATED") {
        expireSession(second.result.code);
        updatePreview(id, { error: second.result.message });
        return;
      } else {
        loadMoreError = true;
      }
    }

    setCollectionCache(key, { items, total, pages }, first.epoch);
    loadingRef.current.delete(id);
    updatePreview(id, {
      items,
      total,
      pages,
      loading: false,
      error: null,
      loadMoreError,
    });
  }

  async function loadMore(id: string, data?: PreviewData) {
    if (groups) {
      updatePreview(id, { pages: previewOf(id).pages + 1 });
      return;
    }
    const base = data ?? previewsRef.current[id];
    const current = previewsRef.current[id];
    if (!base || current?.loadingMore || current?.loading) return;
    const key = collectionCacheKey(userId, queryOf(id));
    const next = base.pages + 1;
    loadingRef.current.add(id);
    updatePreview(id, { loadingMore: true, loadMoreError: false });

    const response = await requestCollectionPage(key, next, () =>
      readBookmarks({
        expectedUserId: userId,
        ...queryOf(id),
        page: next,
        pageSize: COLLECTION_PAGE_SIZE,
      }),
    );
    loadingRef.current.delete(id);
    if (!isCollectionCacheEpochCurrent(response.epoch)) {
      updatePreview(id, { loadingMore: false });
      return;
    }
    if (!response.result.ok) {
      if (response.result.code === "UNAUTHENTICATED") {
        expireSession(response.result.code);
        updatePreview(id, { error: response.result.message });
        return;
      }
      updatePreview(id, { loadingMore: false, loadMoreError: true });
      return;
    }

    const items = mergeItems(base.items, response.result.items);
    const entry = { items, total: response.result.total, pages: next };
    if (!setCollectionCache(key, entry, response.epoch)) {
      updatePreview(id, { loadingMore: false });
      return;
    }
    updatePreview(id, {
      items,
      total: entry.total,
      pages: next,
      loading: false,
      loadingMore: false,
      loadMoreError: false,
    });
  }

  function renderRows(at: string | null, level: number): React.ReactNode {
    return (foldersByParent.get(at) ?? []).map((item) => {
      const open = expanded.has(item.id);
      const preview = previewOf(item.id);
      const regionId = `${treeId}-${item.id}`;
      const hasMore = preview.items.length < preview.total;

      return (
        <div key={item.id}>
          <div className="collection-tree-row flex min-h-10 items-center gap-1 border-b border-border/70 pr-2 transition-colors hover:bg-subtle/35 focus-within:bg-subtle/35">
            <button
              type="button"
              aria-label={open ? `收起 ${item.name}` : `展开 ${item.name}`}
              aria-expanded={open}
              aria-controls={regionId}
              onClick={() => toggle(item.id)}
              style={{ paddingLeft: 8 + level * 18 }}
              className="collection-tree-toggle flex min-w-0 flex-1 items-center gap-2 py-2 text-left"
            >
              <ChevronIcon
                size={10}
                className={cn(
                  "shrink-0 text-muted transition-transform",
                  open && "rotate-90",
                )}
              />
              <FolderIcon size={14} className="shrink-0 text-muted" />
              <span className="truncate text-[12.5px] font-medium">{item.name}</span>
              <span className="ml-auto shrink-0 pr-1 font-mono text-[10.5px] text-muted/70">
                {item.count} 条
              </span>
            </button>
            <button
              type="button"
              aria-label={`打开 ${item.name}`}
              onClick={() => onOpen(item.id)}
              className="collection-tree-open btn btn-ghost btn-sm shrink-0"
            >
              打开
            </button>
          </div>

          {open && (
            <div id={regionId}>
              {renderRows(item.id, level + 1)}

              {(preview.loading || preview.error || preview.items.length > 0) && (
                <div className="border-b border-border/70 bg-subtle/20">
                  {preview.loading && !preview.items.length ? (
                    <p className="px-4 py-5 text-[12px] text-muted">加载中…</p>
                  ) : preview.error && preview.items.length === 0 ? (
                    <p className="flex items-center gap-3 px-4 py-5 text-[12px] text-muted">
                      <span>{preview.error}</span>
                      <button
                        type="button"
                        onClick={() => {
                          updatePreview(item.id, { error: null });
                          void ensurePreview(item.id);
                        }}
                        className="underline decoration-border underline-offset-4 hover:text-ink"
                      >
                        重试
                      </button>
                    </p>
                  ) : (
                    preview.items.map((entry) => (
                      <BookmarkCompactRow
                        key={entry.id}
                        item={entry}
                        selecting={false}
                        selected={false}
                        onToggleSelect={() => undefined}
                        onEdit={() => onEditBookmark(entry)}
                        onDelete={() => onDeleteBookmark(entry)}
                      />
                    ))
                  )}
                </div>
              )}

              {preview.items.length > 0 && hasMore && (
                <div className="flex items-center justify-end gap-2 py-2 pr-2">
                  <button
                    type="button"
                    onClick={() => void loadMore(item.id)}
                    disabled={preview.loadingMore}
                    className="btn btn-ghost btn-sm mr-auto"
                  >
                    {preview.loadMoreError
                      ? "加载失败，点击重试"
                      : preview.loadingMore
                        ? "加载中…"
                        : "加载更多"}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      );
    });
  }

  return <>{renderRows(parentId, depth)}</>;
}
