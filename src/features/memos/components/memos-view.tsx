"use client";

import { refreshPagesInOrder } from "@/lib/refresh-pages";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Confirm } from "@/components/confirm";
import { CalendarIcon, CloseIcon, NotebookPenIcon, PinIcon, SparklesIcon } from "@/components/icons";
import { MarkdownEditor } from "@/components/markdown-editor";
import { Modal } from "@/components/modal";
import { CollectionShell } from "@/features/collection/components/collection-shell";
import { CollectionLoadError } from "@/features/collection/components/collection-parts";
import type { PublicSettings } from "@/features/settings/types";
import {
  deleteMemoAction,
  setMemoStatusAction,
  setMemoPinnedAction,
  updateMemoAction,
  renameMemoTagAction,
} from "@/features/memos/actions";
import { readMemos, readMemoSummary } from "@/features/memos/reads";
import type { Memo, MemoTag, MemoTagType } from "@/server/db/memos";
import type { MemoDateRange, MemoTotals, MemoViewFilter } from "@/features/memos/schema";
import { MEMO_PAGE_SIZE, MEMO_TITLE_MAX } from "@/features/memos/schema";
import { generateTitleAction } from "@/features/settings/actions";
import { notifyFailure } from "@/lib/action-feedback";
import { actionFailure } from "@/lib/action-failure";
import { titleContentError } from "@/lib/title-content";
import { computeMemoTags, computeMemoTotals, filterMemos } from "../filter";
import { broadcastChange } from "@/lib/cache-sync";
import { setMemosInbox } from "./memos-inbox-store";
import { useMemoDataset } from "./use-memo-dataset";
import { MemoComposeDialog } from "./memo-compose-dialog";
import { MemoReaderDialog } from "./memo-reader-dialog";
import { MemoItem, type SyncState } from "./memo-item";
import { MemoDatePicker } from "./memo-date-picker";
import { memoDayRange } from "../dates";
import { MemoTagPicker, type MemoTagSuggestion } from "./memo-tag-picker";
import { clearMemoCache, getMemoCache, isMemoCacheEpochCurrent, isMemoCacheFresh, memoCacheKey, requestMemoPage, setMemoCache } from "./memo-cache";
import { DEFAULT_MEMO_URL_STATE, serializeMemoUrlState, toMemoQuery, type MemoUrlState } from "../url-state";
import { useMemoUrlState } from "../use-url-state";
import { useMemoOutbox } from "./use-memo-outbox";
import { MemoSyncStatus } from "./memo-sync-panel";
import { MemoTagManagerDialog } from "./memo-tag-manager-dialog";
import { listLocalMemos } from "../local-outbox";

type MemoDayGroup = { dateKey: string; label: string; weekday: string; items: Memo[] };
const viewLabels = { all: "全部随记", note: "笔记", inbox: "待处理", done: "已完成", today: "今日记录" };

function groupByCreatedDate(items: Memo[], timeZone: string): MemoDayGroup[] {
  const dateKeyFormatter = new Intl.DateTimeFormat("sv-SE", { timeZone });
  const dateLabelFormatter = new Intl.DateTimeFormat("zh-CN", {
    timeZone, year: "numeric", month: "long", day: "numeric",
  });
  const grouped = new Map<string, MemoDayGroup>();
  const sorted = [...items].sort(
    (a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id),
  );
  for (const item of sorted) {
    const createdAt = new Date(item.createdAt);
    const dateKey = dateKeyFormatter.format(createdAt);
    let group = grouped.get(dateKey);
    if (!group) {
      group = { dateKey, label: dateLabelFormatter.format(createdAt), weekday: new Intl.DateTimeFormat("zh-CN", { timeZone, weekday: "long" }).format(createdAt), items: [] };
      grouped.set(dateKey, group);
    }
    group.items.push(item);
  }
  return Array.from(grouped.values());
}

export function MemosView({
  userId,
  email,
  settings,
  initialDataset,
  initialFetchedAt,
  initialItems,
  initialInboxTotal,
  initialDoneTotal,
  initialNoteTotal = 0,
  initialTags,
  initialState = DEFAULT_MEMO_URL_STATE,
  initialTotal = initialState.view === "inbox" ? initialInboxTotal : initialState.view === "done" ? initialDoneTotal : initialState.view === "note" ? initialNoteTotal : initialInboxTotal + initialDoneTotal + initialNoteTotal,
  initialReady = true,
  initialToday,
  isDemo = false,
}: {
  userId: string;
  email: string;
  settings: PublicSettings;
  initialDataset?: Memo[];
  initialFetchedAt?: number;
  initialItems: Memo[];
  initialInboxTotal: number;
  initialDoneTotal: number;
  initialNoteTotal?: number;
  initialTags: MemoTag[];
  initialState?: MemoUrlState;
  initialTotal?: number;
  initialReady?: boolean;
  /** 服务端按 Asia/Shanghai 算出的“今日”区间和计数；与设备当天一致时，挂载时不再请求汇总。 */
  initialToday?: { range: MemoDateRange; total: number };
  isDemo?: boolean;
}) {
  const { dataset, patch, refresh, expired: sessionExpired, fresh } = useMemoDataset({ userId, initialDataset, initialFetchedAt });
  const local = dataset !== undefined;
  const overflow = fresh?.items === null;
  const { state, update } = useMemoUrlState(initialState);
  const { view, tag, tagType, date: selectedDate } = state;
  const [readingId, setReadingId] = useState<string | null>(null);
  const [captureEntry, setCaptureEntry] = useState<"note" | "inbox">("note");
  const activeCapture = view === "note" ? "note" : view === "inbox" || view === "done" ? "inbox" : captureEntry;
  const appliedQuery = state.q;
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [composing, setComposing] = useState(false);
  const [pageItems, setItems] = useState(initialItems);
  const [pageTotal, setTotal] = useState(initialTotal);
  const [pageTotals, setTotals] = useState<MemoTotals>({ note: initialNoteTotal, inbox: initialInboxTotal, done: initialDoneTotal });
  const [pendingStatuses, setPendingStatuses] = useState<string[]>([]);
  const pendingStatusesRef = useRef(new Set<string>());
  const [pendingPins, setPendingPins] = useState<string[]>([]);
  const pendingPinsRef = useRef(new Set<string>());
  const pinFocusRef = useRef<string | null>(null);
  const [loading, setLoading] = useState(!initialReady);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [editing, setEditing] = useState<Memo | null>(null);
  const [deleting, setDeleting] = useState<Memo | null>(null);
  const [pageTagSuggestions, setTagSuggestions] = useState(initialTags);
  const [managingTags, setManagingTags] = useState<MemoTagType | null>(null);
  const [timeZone, setTimeZone] = useState("UTC");
  const [dayRange, setDayRange] = useState<MemoDateRange>();
  const [visibleCount, setVisibleCount] = useState(MEMO_PAGE_SIZE);
  const filterKey = serializeMemoUrlState(state);
  useEffect(() => { setVisibleCount(MEMO_PAGE_SIZE); }, [filterKey]);

  // 日期筛选等挂载后拿到设备时区再计算，首帧沿用服务端结果。
  const filtered = useMemo(() => {
    if (!dataset || (!dayRange && (state.view === "today" || state.date))) return;
    return filterMemos(dataset, toMemoQuery(state, dayRange));
  }, [dataset, state, dayRange]);
  const items = useMemo(() => filtered?.slice(0, visibleCount) ?? pageItems, [filtered, visibleCount, pageItems]);
  const total = filtered?.length ?? pageTotal;
  const totals = useMemo(() => {
    const range = dayRange ?? initialToday?.range;
    return dataset && range ? computeMemoTotals(dataset, range) : pageTotals;
  }, [dataset, dayRange, initialToday, pageTotals]);
  useEffect(() => {
    if (!sessionExpired && !expiredRef.current) setMemosInbox(userId, totals.inbox);
  }, [sessionExpired, userId, totals.inbox, dataset]);

  const tagSuggestions = useMemo(() => {
    if (!dataset) return pageTagSuggestions;
    const tags = computeMemoTags(dataset);
    for (const tag of pageTagSuggestions) {
      if (!tag.count && !tags.some((saved) => saved.name === tag.name && saved.type === tag.type)) tags.push(tag);
    }
    return tags;
  }, [dataset, pageTagSuggestions]);
  // 后台跨过上限时，分页请求完成前继续显示当前筛选结果。
  const lastLocal = useRef<{ items: Memo[]; total: number; totals: MemoTotals; tags: MemoTag[] } | null>(null);
  useEffect(() => {
    if (local) lastLocal.current = { items, total, totals, tags: tagSuggestions };
    else if (sessionExpired) lastLocal.current = null;
  }, [local, items, total, totals, tagSuggestions, sessionExpired]);
  const requestRef = useRef(0);
  const viewRef = useRef<MemoViewFilter>(initialState.view);
  const dayRangeRef = useRef<MemoDateRange | null>(null);
  const summaryRequestRef = useRef(0);
  const filtersRef = useRef<Omit<MemoUrlState, "view">>(initialState);
  const appliedStateRef = useRef(serializeMemoUrlState(initialState));
  const initialPageRef = useRef({ items: initialItems, total: initialTotal, ready: initialReady });
  const initialTodayRef = useRef(initialToday);
  const deletingRef = useRef(false);
  const loadedPagesRef = useRef(1);
  const loadedQueryRef = useRef<string | null>(initialReady ? memoCacheKey(userId, toMemoQuery(initialState)) : null);
  const pendingRequestRef = useRef(false);
  const expiredRef = useRef(false);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  useEffect(() => {
    const id = pinFocusRef.current;
    if (!id || pendingPins.includes(id)) return;
    pinFocusRef.current = null;
    document.getElementById(`memo-pin-${id}`)?.focus();
  }, [items, pendingPins]);

  const expire = useCallback(() => {
    if (expiredRef.current) return;
    expiredRef.current = true;
    clearMemoCache();
    requestRef.current += 1;
    summaryRequestRef.current += 1;
    pendingRequestRef.current = false;
    setItems([]);
    setTotal(0);
    setTotals({ note: 0, inbox: 0, done: 0 });
    setTagSuggestions([]);
    setLoading(false);
    setLoadingMore(false);
    setRefreshing(false);
    setError({ code: "UNAUTHENTICATED", message: "登录状态已失效，请重新登录" });
  }, []);

  useEffect(() => {
    if (sessionExpired) expire();
  }, [expire, sessionExpired]);

  const refreshSummary = useCallback(async () => {
    if (expiredRef.current) return;
    const requestId = ++summaryRequestRef.current;
    const result = await readMemoSummary(dayRangeRef.current ?? memoDayRange(), userId);
    if (requestId !== summaryRequestRef.current) return;
    if (!result.ok) return result.code === "UNAUTHENTICATED" ? expire() : notifyFailure(result);
    setTotals(result.totals);
    setTagSuggestions(result.tags);
  }, [expire, userId]);

  function rememberTag(tag: string, type: MemoTagType) {
    setTagSuggestions((current) =>
      current.some((item) => item.name === tag && item.type === type)
        ? current
        : [...current, { type, name: tag, count: 0 }],
    );
  }

  function updateTagCounts(previous: string[], next: string[], type: MemoTagType) {
    setTagSuggestions((current) => {
      const counts = new Map(current.filter((item) => item.type === type).map(({ name, count }) => [name, count]));
      previous.forEach((tag) => counts.set(tag, Math.max(0, (counts.get(tag) ?? 0) - 1)));
      next.forEach((tag) => counts.set(tag, (counts.get(tag) ?? 0) + 1));
      return [...current.filter((item) => item.type !== type), ...Array.from(counts, ([name, count]) => ({ type, name, count }))]
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    });
  }

  const load = useCallback(async (nextView: MemoViewFilter, offset = 0, background = false) => {
    if (expiredRef.current || (offset > 0 && pendingRequestRef.current)) return;
    const filters = filtersRef.current;
    const query = toMemoQuery({ ...filters, view: nextView }, dayRangeRef.current ?? undefined);
    const key = memoCacheKey(userId, query);
    const cached = offset === 0 && !background ? getMemoCache(key) : undefined;
    if (cached) {
      loadedQueryRef.current = key;
      loadedPagesRef.current = cached.pages;
      setItems(cached.items);
      setTotal(cached.total);
    }
    const silent = Boolean(cached) || (background && loadedQueryRef.current === key);
    const pages = silent ? loadedPagesRef.current : 1;
    const requestId = ++requestRef.current;
    pendingRequestRef.current = true;
    setLoading(offset === 0 && !silent);
    setLoadingMore(offset > 0);
    setRefreshing(silent);
    setError(null);
    setLoadMoreError(false);
    if (offset === 0 && !silent) {
      loadedQueryRef.current = null;
      loadedPagesRef.current = 1;
    }

    let responses: { result: Awaited<ReturnType<typeof readMemos>>; epoch: number }[];
    try {
      responses = await refreshPagesInOrder(offset > 0 ? 1 : pages, index => {
        const pageOffset = offset > 0 ? offset : index * MEMO_PAGE_SIZE;
        return requestMemoPage(key, pageOffset, () => readMemos({ ...query, offset: pageOffset }, userId));
      }, () => requestId === requestRef.current);
    } catch {
      responses = [{ result: { ok: false, message: "随记暂时无法加载，请重试" }, epoch: -1 }];
    }
    if (requestId !== requestRef.current) return;
    pendingRequestRef.current = false;
    setLoading(false);
    setLoadingMore(false);
    setRefreshing(false);
    const results = responses.map((response) => response.result);
    const failure = results.find((result) => !result.ok);
    if (failure && !failure.ok) {
      if (failure.code === "UNAUTHENTICATED") return expire();
      if (offset === 0 && !silent) setError(failure);
      else {
        notifyFailure(failure);
        if (offset > 0) setLoadMoreError(true);
      }
      return;
    }

    const result = results[0];
    if (!result?.ok) return;
    const epoch = responses[0].epoch;
    if (!responses.every((response) => response.epoch === epoch) || !isMemoCacheEpochCurrent(epoch)) return;
    const nextItems = Array.from(new Map(
      [...(offset > 0 ? itemsRef.current : []), ...results.flatMap((page) => page.ok ? page.items : [])]
        .map((item) => [item.id, item]),
    ).values());
    setItems(nextItems);
    loadedQueryRef.current = key;
    loadedPagesRef.current = Math.max(1, Math.min(
      offset > 0 ? Math.ceil((offset + MEMO_PAGE_SIZE) / MEMO_PAGE_SIZE) : pages,
      Math.ceil(result.total / MEMO_PAGE_SIZE),
    ));
    setTotal(result.total);
    setMemoCache(key, { items: nextItems, total: result.total, pages: loadedPagesRef.current }, epoch);
  }, [expire, userId]);

  useEffect(() => {
    if (local || sessionExpired) return;
    if (overflow) {
      const previous = lastLocal.current;
      if (previous) {
        setItems(previous.items);
        setTotal(previous.total);
        setTotals(previous.totals);
        setTagSuggestions(previous.tags);
        lastLocal.current = null;
      }
      loadedQueryRef.current = null;
      void load(viewRef.current, 0, true);
      return;
    }
    const key = memoCacheKey(userId, toMemoQuery({ ...filtersRef.current, view: viewRef.current }));
    const first = initialPageRef.current;
    const cached = getMemoCache(key);
    if (cached && isMemoCacheFresh(cached)) {
      // 30 秒内写入的缓存：重新挂载时直接使用，不发读取请求，避免切走时被丢弃而清空路由缓存。
      loadedQueryRef.current = key;
      loadedPagesRef.current = cached.pages;
      setItems(cached.items);
      setTotal(cached.total);
      setLoading(false);
    } else if (!first.ready || cached) void load(viewRef.current);
    else setMemoCache(key, { items: first.items, total: first.total, pages: 1 });
    return () => { requestRef.current += 1; summaryRequestRef.current += 1; };
  }, [userId, load, local, overflow, sessionExpired]);

  useEffect(() => {
    const key = serializeMemoUrlState(state);
    if (key === appliedStateRef.current) return;
    appliedStateRef.current = key;
    viewRef.current = state.view;
    filtersRef.current = state;
    if (!local) void load(state.view);
  }, [state, load, local]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function updateDay() {
      setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
      const range = memoDayRange();
      dayRangeRef.current = range;
      const first = initialTodayRef.current;
      initialTodayRef.current = undefined;
      setDayRange(range);
      if (!local) {
        if (!overflow && first && first.range.createdFrom === range.createdFrom && first.range.createdBefore === range.createdBefore) {
          setTotals((current) => ({ ...current, today: first.total }));
        } else {
          void refreshSummary();
        }
      }
      if (!local && viewRef.current === "today" && loadedQueryRef.current !== null) void load("today", 0, true);
      timer = setTimeout(updateDay, Date.parse(dayRangeRef.current.createdBefore) - Date.now() + 50);
    }
    updateDay();
    return () => clearTimeout(timer);
  }, [load, refreshSummary, local, overflow]);

  function selectTag(name?: string, type?: MemoTagType) {
    const currentType = viewRef.current === "note" ? "note" : viewRef.current === "inbox" || viewRef.current === "done" ? "todo" : filtersRef.current.tagType;
    const next = filtersRef.current.tag === name && currentType === type ? undefined : name;
    update({ tag: next, tagType: next ? type : undefined }, "push");
  }

  function clearFilters() {
    update({ q: "", tag: undefined, tagType: undefined, date: undefined }, "push");
  }

  function selectView(nextView: MemoViewFilter) {
    if (nextView === viewRef.current) return;
    const currentType = viewRef.current === "note" ? "note" : viewRef.current === "inbox" || viewRef.current === "done" ? "todo" : filtersRef.current.tagType;
    const nextType = nextView === "note" ? "note" : nextView === "inbox" || nextView === "done" ? "todo" : undefined;
    update({ view: nextView, tagType: currentType, ...(nextType && currentType && nextType !== currentType ? { tag: undefined, tagType: undefined } : {}), ...(nextView === "today" ? { date: undefined } : {}) }, "push");
  }

  function selectDate(date?: string) {
    setCalendarOpen(false);
    update({ date, ...(date && viewRef.current === "today" ? { view: "all" } : {}) }, "push");
  }

  function finishWrite(memo?: Memo) {
    broadcastChange(userId, "memos");
    if (expiredRef.current) return;
    if (local) {
      if (memo) patch(items => [memo, ...items.filter(item => item.id !== memo.id)]);
      return;
    }
    void load(viewRef.current, 0, true);
    void refreshSummary();
  }

  function handleSaved(memo: Memo) {
    if (expiredRef.current) return;
    if (!local) clearMemoCache();
    requestRef.current += 1;
    summaryRequestRef.current += 1;
    const exists = itemsRef.current.some((item) => item.id === memo.id);
    if (!local && !exists) {
      updateTagCounts([], memo.tags, memo.status === "note" ? "note" : "todo");
      setTotals((current) => ({ ...current, [memo.status]: current[memo.status] + 1 }));
    }
    const matchesView = viewRef.current === "all" || viewRef.current === "today" || viewRef.current === memo.status;
    if (!local && matchesView && !filtersRef.current.q && !filtersRef.current.tag && !filtersRef.current.date) {
      setItems((current) => [memo, ...current.filter((item) => item.id !== memo.id)]);
      if (!exists) setTotal((value) => value + 1);
    }
    if (!matchesView) toast(memo.status === "note" ? "笔记已保存" : "已加入待办", {
      action: { label: "查看", onClick: () => update({ view: memo.status, q: "", tag: undefined, date: undefined }, "push") },
    });

    finishWrite(memo);
  }

  const outbox = useMemoOutbox(userId, handleSaved, { readOnly: isDemo });

  async function handleStatus(memo: Memo, nextStatus: "inbox" | "done") {
    if (memo.status === "note" || memo.status === nextStatus || pendingStatusesRef.current.has(memo.id) || pendingPinsRef.current.has(memo.id)) return;
    pendingStatusesRef.current.add(memo.id);
    setPendingStatuses([...pendingStatusesRef.current]);
    if (!local) clearMemoCache();
    const previousStatus = memo.status;
    const previousView = viewRef.current;
    const previousFilters = filtersRef.current;
    const statusView = viewRef.current !== "all" && viewRef.current !== "today";
    requestRef.current += 1;
    summaryRequestRef.current += 1;
    pendingRequestRef.current = false;
    setLoadingMore(false);
    setRefreshing(false);
    if (!local) {
      setItems((current) => statusView
        ? current.filter((item) => item.id !== memo.id)
        : current.map((item) => item.id === memo.id ? {
          ...item, status: nextStatus, doneAt: nextStatus === "done" ? new Date().toISOString() : null,
        } : item));
      if (statusView) setTotal((value) => Math.max(0, value - 1));
      setTotals((current) => ({
        ...current,
        [previousStatus]: Math.max(0, current[previousStatus] - 1),
        [nextStatus]: current[nextStatus] + 1,
      }));
    }

    const change = local ? patch(items => items.map(item => item.id === memo.id ? {
      ...item, status: nextStatus, doneAt: nextStatus === "done" ? new Date().toISOString() : null,
    } : item), true) : undefined;
    const result = await setMemoStatusAction(userId, memo.id, nextStatus).catch(() => ({
      ok: false as const, message: "待办状态暂时无法保存，请重试",
    }));
    pendingStatusesRef.current.delete(memo.id);
    setPendingStatuses([...pendingStatusesRef.current]);
    if (!local) clearMemoCache();
    if (!result.ok) {
      change?.rollback();
      notifyFailure(result);
      if (local) return;
      if (viewRef.current === previousView && filtersRef.current === previousFilters) {
        const missing = !itemsRef.current.some((item) => item.id === memo.id);
        setItems((current) => missing ? [...current, memo] : current.map((item) => item.id === memo.id ? memo : item));
        if (statusView && missing) setTotal((value) => value + 1);
      }
      setTotals((current) => ({
        ...current,
        [previousStatus]: current[previousStatus] + 1,
        [nextStatus]: Math.max(0, current[nextStatus] - 1),
      }));
      void load(viewRef.current, 0, true);
      return;
    }

    if (previousStatus === "inbox" && nextStatus === "done") {
      toast("已完成", {
        description: "已移至已完成，原文继续保留",
        action: {
          label: "撤销",
          onClick: () => void undoStatus(result.memo),
        },
      });
    }
    finishWrite(result.memo);
    change?.commit();
  }

  async function undoStatus(memo: Memo) {
    if (local) return handleStatus(memo, "inbox");
    const result = await setMemoStatusAction(userId, memo.id, "inbox").catch(() => ({
      ok: false as const, message: "待办状态暂时无法保存，请重试",
    }));
    if (!result.ok) {
      notifyFailure(result);
      return;
    }
    clearMemoCache();
    setTotals((current) => ({ ...current, inbox: current.inbox + 1, done: Math.max(0, current.done - 1) }));
    finishWrite();
  }

  async function handlePin(memo: Memo) {
    if (memo.status !== "note" || pendingPinsRef.current.has(memo.id) || pendingStatusesRef.current.has(memo.id)) return;
    const button = document.getElementById(`memo-pin-${memo.id}`);
    const hadFocus = document.activeElement === button;
    pendingPinsRef.current.add(memo.id);
    setPendingPins([...pendingPinsRef.current]);
    if (!local) clearMemoCache();
    requestRef.current += 1;
    pendingRequestRef.current = false;
    setLoadingMore(false);
    setRefreshing(false);
    const change = local ? patch(items => items.map(item => item.id === memo.id
      ? { ...item, pinnedAt: item.pinnedAt ? null : new Date().toISOString() } : item), true) : undefined;
    const result = await setMemoPinnedAction(userId, memo.id, !memo.pinnedAt).catch(() => ({
      ok: false as const, message: "置顶暂时无法保存，请重试",
    }));
    if (hadFocus && (document.activeElement === button || document.activeElement === document.body)) pinFocusRef.current = memo.id;
    pendingPinsRef.current.delete(memo.id);
    setPendingPins([...pendingPinsRef.current]);
    if (!local) clearMemoCache();
    if (local) {
      if (result.ok) {
        finishWrite(result.memo);
        change?.commit();
      } else {
        change?.rollback();
        notifyFailure(result);
      }
      return;
    }
    if (!result.ok) notifyFailure(result);
    else {
      broadcastChange(userId, "memos");
      setItems((current) => current.map((item) => item.id === memo.id
        ? { ...item, pinnedAt: result.memo.pinnedAt, updatedAt: result.memo.updatedAt } : item));
    }
    void load(viewRef.current, 0, true);
  }

  async function saveEdit(input: { title: string | null; body: string; sourceUrl: string | null; tags: string[] }): Promise<{ ok: boolean; message?: string }> {
    if (!editing) return { ok: true };
    const { title, body, sourceUrl, tags } = editing;
    const result = await withTimeout(
      updateMemoAction(userId, editing.id, { ...input, original: { title, body, sourceUrl, tags } })
        .catch(() => ({ ok: false as const, message: "随记暂时无法保存，请重试" })),
      MEMO_SAVE_TIMEOUT_MS,
      { ok: false as const, message: "保存超时，请检查网络后重试" },
    );
    if (!result.ok) {
      if ("conflict" in result) {
        if (local) void refresh(true);
        else {
          clearMemoCache();
          void load(viewRef.current, 0, true);
          void refreshSummary();
        }
      }
      notifyFailure(result);
      return { ok: false, message: result.message };
    }
    if (!local) {
      clearMemoCache();
      updateTagCounts(editing.tags, result.memo.tags, editing.status === "note" ? "note" : "todo");
      const matchesView = viewRef.current === "all" || viewRef.current === "today" || viewRef.current === result.memo.status;
      setItems((current) => matchesView
        ? current.map((item) => (item.id === result.memo.id ? result.memo : item))
        : current.filter((item) => item.id !== result.memo.id));
      if (!matchesView) setTotal((value) => Math.max(0, value - 1));
    }
    setEditing(null);
    finishWrite(result.memo);
    return { ok: true };
  }

  async function confirmDelete() {
    if (!deleting || deletingRef.current) return;
    deletingRef.current = true;
    const id = deleting.id;
    const change = local ? patch(items => items.filter(item => item.id !== id), true) : undefined;
    if (local) setDeleting(null);
    const result = await deleteMemoAction(userId, id).catch(() => ({
      ok: false as const, message: "删除失败，请重试",
    }));
    deletingRef.current = false;
    if (!result.ok) {
      change?.rollback();
      notifyFailure(result);
      return;
    }
    if (!local) {
      clearMemoCache();
      updateTagCounts(deleting.tags, [], deleting.status === "note" ? "note" : "todo");
      setItems((current) => current.filter((item) => item.id !== id));
      setTotal((value) => Math.max(0, value - 1));
      setTotals((current) => ({ ...current, [deleting.status]: Math.max(0, current[deleting.status] - 1) }));
    }
    if (!local) setDeleting(null);
    change?.commit();
    finishWrite();
  }

  const changingQuery = serializeMemoUrlState(state) !== appliedStateRef.current;
  const busy = local ? !filtered : loading || changingQuery;
  const expired = sessionExpired || error?.code === "UNAUTHENTICATED";
  const hasMore = !busy && !error && items.length < total;
  const hasFilters = Boolean(appliedQuery || tag || selectedDate);
  const localIds = new Set(outbox.records.map((row) => row.memo.id));
  function syncStateFor(row: typeof outbox.records[number]): SyncState {
    if (outbox.syncingId === row.memo.id) return "syncing";
    return row.error ? "failed" : "pending";
  }

  const readingLocal = outbox.records.find(row => row.memo.id === readingId);
  const readingMemo = expired ? undefined : readingLocal?.memo ?? items.find(item => item.id === readingId);
  useEffect(() => {
    if (readingId && !readingMemo) setReadingId(null);
  }, [readingId, readingMemo]);

  const openReader = (memo: Memo) => setReadingId(memo.id);
  const visibleItems = items.filter((memo) => !localIds.has(memo.id));
  const pinnedItems = visibleItems.filter((memo) => memo.status === "note" && memo.pinnedAt)
    .sort((a, b) => b.pinnedAt!.localeCompare(a.pinnedAt!) || b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
  const dayGroups = groupByCreatedDate(visibleItems.filter((memo) => !(memo.status === "note" && memo.pinnedAt)), timeZone);
  const todayKey = new Intl.DateTimeFormat("sv-SE", { timeZone }).format(new Date(dayRange?.createdFrom ?? initialFetchedAt ?? 0));
  const suggestionsFor = (type: MemoTagType) => tagSuggestions.filter((item) => item.type === type);

  async function renameTag(from: string, to: string) {
    if (!managingTags) return { ok: false as const, message: "请重新打开标签管理后重试" };
    if (!isDemo) {
      try {
        const pending = await listLocalMemos(userId);
        if (pending.some((row) => (row.memo.status === "note" ? "note" : "todo") === managingTags)) {
          return { ok: false as const, message: `还有待同步${managingTags === "note" ? "笔记" : "待办"}，请先完成云端同步后重试` };
        }
      } catch { return { ok: false as const, message: "本机队列暂时无法读取，请保留输入，恢复后重试" }; }
    }
    const result = await renameMemoTagAction(userId, { type: managingTags, from, to }).catch(actionFailure);
    if (!result.ok) return result;
    broadcastChange(userId, "memos");
    if (!local) clearMemoCache();
    requestRef.current += 1;
    summaryRequestRef.current += 1;
    const currentType = viewRef.current === "note" ? "note" : viewRef.current === "inbox" || viewRef.current === "done" ? "todo" : filtersRef.current.tagType;
    // Legacy unscoped tag links are narrowed to the renamed category.
    if (filtersRef.current.tag === from && (!currentType || currentType === managingTags)) update({ tag: to, tagType: managingTags }, "replace");
    else if (!local) void load(viewRef.current, 0, true);
    if (local) void refresh();
    else void refreshSummary();
    return result;
  }

  const renderItem = (memo: Memo) => (
    <MemoItem onOpen={openReader} key={memo.id} memo={memo} statusPending={pendingStatuses.includes(memo.id)} pinPending={pendingPins.includes(memo.id)}
      onStatus={(_id, next) => void handleStatus(memo, next)} onPin={(item) => void handlePin(item)}
      onEdit={setEditing} onDelete={(item) => { if (!deletingRef.current) setDeleting(item); }} activeTag={!tagType || tagType === (memo.status === "note" ? "note" : "todo") ? tag : undefined} onTag={(name) => selectTag(name, memo.status === "note" ? "note" : "todo")} />
  );

  return (
    <CollectionShell
      initialFetchedAt={initialFetchedAt}
      isDemo={isDemo}
      sidebar={{
        kind: "memos", userId, email, settings, tags: [], memoTags: tagSuggestions, memoTagType: tagType,
        tag: tag ?? null, memosInbox: totals.inbox, memoTotals: totals, memoView: view,
        onMemoView: selectView, onTag: (name) => selectTag(name ?? undefined),
        onMemoTag: selectTag, onManageMemoTags: setManagingTags,
      }}
      path={[{ id: view, name: viewLabels[view] }]}
      onRoot={() => { update({ ...DEFAULT_MEMO_URL_STATE, tag: undefined, date: undefined }, "push"); }}
      count={busy || expired ? null : total}
      onSearch={(q) => update({ q }, "replace")}
      primary={{
        label: "写随记",
        icon: <NotebookPenIcon size={14} />,
        onClick: () => { if (!expired) setComposing(true); },
      }}
      tools={<>
        <button type="button" aria-label={selectedDate ?? "选择日期"} title={selectedDate ?? "选择日期"}
          className={selectedDate ? "btn btn-secondary btn-sm memo-date-trigger memo-date-active" : "icon-button memo-date-trigger"}
          aria-haspopup="dialog" aria-expanded={calendarOpen && !expired} disabled={expired} onClick={() => setCalendarOpen(true)}>
          <CalendarIcon size={17} />
          {selectedDate && <>
            <span className="memo-date-full">{selectedDate}</span>
            <span className="memo-date-short">{selectedDate.slice(5)}</span>
          </>}
        </button>
        {!expired && <MemoSyncStatus userId={userId} {...outbox} onRetry={outbox.retry} />}
      </>}
      contentClassName="memo-page"
    >
        {(view === "inbox" || view === "done") && (
          <div className="memo-toolbar">
            <div className="segmented" role="group" aria-label="待办状态">
              {(["inbox", "done"] as const).map(status => (
                <button key={status} type="button" className="text-sm" aria-label={viewLabels[status]} aria-pressed={view === status}
                  data-active={view === status} onClick={() => selectView(status)}>
                  <span>{viewLabels[status]} <span className="font-mono text-xs opacity-80">{totals[status]}</span></span>
                </button>
              ))}
            </div>
          </div>
        )}
        {!expired && outbox.records.length > 0 && (
          <section className="memo-day-group memo-local" aria-labelledby="memo-local-heading">
            <div className="memo-day-heading">
              <h2 id="memo-local-heading">仅保存在此设备 · 等待同步</h2>
            </div>
            <div className="memo-compact-list">
              {[...outbox.records].reverse().map((row) => (
                <MemoItem onOpen={openReader} key={row.memo.id} memo={row.memo}
                  syncState={syncStateFor(row)}
                  syncError={row.error} onRetry={() => outbox.retry(row.memo.id)}
                  onStatus={() => {}} onEdit={() => {}} onDelete={() => {}} onPin={() => {}} onTag={() => {}} />
              ))}
            </div>
          </section>
        )}

        {hasFilters && (
          <div className="memo-filter-summary" aria-label="当前筛选">
            {tag && <button type="button" className="chip chip-active max-w-full" aria-label="清除标签筛选" onClick={() => selectTag()}>
              <span className="min-w-0 truncate">{tagType ? `${tagType === "note" ? "笔记" : "待办"} · ` : ""}{tag}</span><CloseIcon size={12} className="shrink-0" />
            </button>}
            {selectedDate && <button type="button" className="chip chip-active" aria-label="清除日期筛选" onClick={() => selectDate()}><CalendarIcon size={12} />{selectedDate}<CloseIcon size={12} /></button>}
            {appliedQuery && <button type="button" aria-label="清除搜索筛选" className="chip chip-active max-w-full" onClick={() => update({ q: "" }, "replace")}>
              <span className="truncate">搜索：{appliedQuery}</span><CloseIcon size={12} />
            </button>}
            <button type="button" className="shrink-0 text-[12px] text-muted hover:text-ink" onClick={clearFilters}>清除全部</button>
          </div>
        )}

        {error ? (
          <CollectionLoadError message={error.message} code={error.code ?? null} onRetry={() => void load(viewRef.current)} />
        ) : busy && items.length === 0 ? (
          <div className="memo-empty" aria-live="polite">加载中…</div>
        ) : items.length === 0 ? (
          <div className="memo-empty">
            <p className="text-[18px] font-medium">{hasFilters ? "没有匹配的随记" : view === "inbox" ? "暂时没有待办" : view === "note" ? "还没有笔记" : view === "done" ? "还没有已完成的待办" : view === "today" ? "今天还没有记录" : "还没有随记"}</p>
            <p className="mt-2 max-w-[26rem] text-[13.5px] leading-relaxed text-muted">
              {hasFilters ? "试试其他关键词，或清除筛选查看全部随记。" : view !== "done"
                ? view === "inbox" ? "点底部「写随记」添加一件需要做的事，完成后记录仍会保留。" : "点底部「写随记」写下笔记，或切换到待办记下要做的事。"
                : "完成的待办会出现在这里，正文和标签继续保留。"}
            </p>
            {hasFilters && <button type="button" className="btn btn-secondary btn-sm mt-4" onClick={clearFilters}>清除筛选</button>}
          </div>
        ) : (
          <div className="memo-days" aria-live="polite" aria-busy={busy} inert={busy || undefined}>
            {pinnedItems.length > 0 && (
              <section className="memo-day-group memo-pinned" aria-labelledby="memo-pinned-heading">
                <div className="memo-day-heading memo-pinned-heading">
                  <h2 id="memo-pinned-heading"><PinIcon size={15} />置顶笔记</h2>
                  <span className="memo-tag-count">{pinnedItems.length} 条</span>
                </div>
                <div className="memo-compact-list">{pinnedItems.map(renderItem)}</div>
              </section>
            )}
            {dayGroups.map((group) => (
              <section
                key={group.dateKey}
                className="memo-day-group"
                data-date={group.dateKey}
                aria-labelledby={`memo-day-${group.dateKey}`}
              >
                <div className="memo-day-heading">
                  <h2 id={`memo-day-${group.dateKey}`}>
                    <time dateTime={group.dateKey} aria-label={group.label}>
                      <span className="memo-day-number">{group.dateKey.slice(-2)}</span>
                      <span className="memo-day-detail">
                        <span>{group.dateKey === todayKey ? "今天" : group.weekday}</span>
                        <span>{group.dateKey.slice(0, 4)}年{Number(group.dateKey.slice(5, 7))}月</span>
                      </span>
                    </time>
                  </h2>
                </div>
                <div className="memo-compact-list">{group.items.map(renderItem)}</div>
              </section>
            ))}
          </div>
        )}

        {hasMore && (
          <button
            type="button"
            className="btn btn-secondary mx-auto mt-6"
            disabled={loadingMore || refreshing}
            onClick={() => local ? setVisibleCount((count) => count + MEMO_PAGE_SIZE) : void load(view, items.length)}
          >
            {loadMoreError ? "加载失败，点击重试" : loadingMore ? "加载中…" : "加载更多"}
          </button>
        )}

      {!expired && composing && (
        <MemoComposeDialog
          key={userId}
          userId={userId}
          entry={activeCapture}
          switchable={view === "all" || view === "today"}
          onEntryChange={setCaptureEntry}
          saveLocal={outbox.enqueue}
          noteSuggestions={suggestionsFor("note")}
          todoSuggestions={suggestionsFor("todo")}
          onTagCreated={rememberTag}
          onClose={() => setComposing(false)}
        />
      )}
      {!expired && calendarOpen && <MemoDatePicker dataset={dataset} userId={userId} value={selectedDate} onSelect={selectDate} onClose={() => setCalendarOpen(false)} />}
      {!expired && managingTags && <MemoTagManagerDialog type={managingTags} tags={suggestionsFor(managingTags).filter((item) => item.count > 0)} onRename={renameTag} onClose={() => setManagingTags(null)} />}
      {readingMemo && (
        <MemoReaderDialog
          memo={readingMemo}
          syncState={readingLocal && syncStateFor(readingLocal)}
          pending={pendingPins.includes(readingMemo.id) || pendingStatuses.includes(readingMemo.id)}
          onClose={() => setReadingId(null)}
          onToggle={() => readingMemo.status === "note"
            ? void handlePin(readingMemo)
            : void handleStatus(readingMemo, readingMemo.status === "done" ? "inbox" : "done")}
          onEdit={() => { setReadingId(null); setEditing(readingMemo); }}
          onDelete={() => { if (!deletingRef.current) setDeleting(readingMemo); }}
          onTag={(name) => {
            setReadingId(null);
            selectTag(name, readingMemo.status === "note" ? "note" : "todo");
          }}
        />
      )}
      {editing && (
        <MemoEditDialog
          userId={userId}
          memo={editing}
          expired={expired}
          tagSuggestions={suggestionsFor(editing.status === "note" ? "note" : "todo")}
          onTagCreated={(name) => rememberTag(name, editing.status === "note" ? "note" : "todo")}
          onCancel={() => setEditing(null)}
          onSave={saveEdit}
        />
      )}
      {!expired && deleting && (
        <Confirm
          title="删除这条随记？"
          message="删除后无法恢复。"
          onCancel={() => !deletingRef.current && setDeleting(null)}
          onConfirm={() => void confirmDelete()}
        />
      )}
    </CollectionShell>
  );
}

export const MEMO_SAVE_TIMEOUT_MS = 15_000;

function withTimeout<T>(promise: Promise<T>, ms: number, timeoutResult: T): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(timeoutResult), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function MemoEditDialog({
  userId,
  memo,
  expired = false,
  onCancel,
  onSave,
  tagSuggestions,
  onTagCreated,
}: {
  userId: string;
  memo: Memo;
  expired?: boolean;
  tagSuggestions: MemoTagSuggestion[];
  onTagCreated: (tag: string) => void;
  onCancel: () => void;
  onSave: (input: { title: string | null; body: string; sourceUrl: string | null; tags: string[] }) => Promise<{ ok: boolean; message?: string }>;
}) {
  const initialTitle = memo.title ?? "";
  const initialBody = memo.body;
  const initialSourceUrl = memo.sourceUrl ?? "";
  const initialTags = memo.tags;
  const [title, setTitle] = useState(initialTitle);
  const [body, setBody] = useState(initialBody);
  const [sourceUrl, setSourceUrl] = useState(initialSourceUrl);
  const [tags, setTags] = useState(initialTags);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [confirmTitle, setConfirmTitle] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submittingRef = useRef(false);
  const mounted = useRef(false);
  const titleId = "memo-edit-title";

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const isDirty =
    title !== initialTitle ||
    body !== initialBody ||
    sourceUrl !== initialSourceUrl ||
    tags.length !== initialTags.length ||
    tags.some((item, index) => item !== initialTags[index]);

  function requestClose() {
    if (saving) return;
    if (isDirty) {
      setConfirmDiscard(true);
      return;
    }
    onCancel();
  }

  async function extractTitle() {
    if (generating || saving) return;
    setGenerating(true);
    setError(null);
    try {
      const result = await generateTitleAction(userId, { kind: "memo", content: body });
      if (!mounted.current) return;
      if (!result.ok) return notifyFailure(result);
      if (!result.value) return notifyFailure({ message: "未提取到标题，请手动填写" });
      setTitle(result.value);
      toast.success("已提取标题");
    } catch {
      if (mounted.current) notifyFailure({ message: "标题提取失败，请稍后重试" });
    } finally {
      if (mounted.current) setGenerating(false);
    }
  }

  function requestTitle() {
    const message = titleContentError(body);
    if (message) return notifyFailure({ message });
    if (title.trim()) setConfirmTitle(true);
    else void extractTitle();
  }

  async function submit() {
    if (submittingRef.current || generating || expired) return;
    if (!body.trim()) {
      setError("请输入随记正文");
      return;
    }
    submittingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      const outcome = await onSave({ title: title.trim() || null, body, sourceUrl: sourceUrl.trim() || null, tags });
      if (mounted.current && !outcome.ok && outcome.message) {
        setError(outcome.message);
      }
    } finally {
      submittingRef.current = false;
      if (mounted.current) setSaving(false);
    }
  }

  return (
    <Modal
      labelledBy={titleId}
      className="modal-backdrop"
      dismissOnBackdrop={!saving}
      onEscape={saving ? undefined : requestClose}
      onBackdropClick={saving ? undefined : requestClose}
    >
      <div className="modal-panel sheet-in memo-edit-dialog" aria-busy={saving || generating}>
        <header role="presentation" className="memo-edit-header">
          <div>
            <h2 id={titleId} className="modal-title">编辑随记</h2>
            <p className="modal-hint">标题、正文、来源和标签可以随时修改。</p>
          </div>
          <button type="button" className="icon-button -mr-1 -mt-1" aria-label="关闭" disabled={saving} onClick={requestClose}>
            <CloseIcon size={16} />
          </button>
        </header>

        <div className="memo-edit-scroll">
          {expired && (
            <p className="mb-4 rounded-[10px] border border-accent/40 bg-accent/10 px-3.5 py-2.5 text-[13px] text-accent" role="alert">
              登录状态已失效，请先复制正在编辑的内容，重新登录后再保存。
            </p>
          )}
          <label htmlFor="memo-edit-title-input" className="form-label">标题（可选）</label>
          <div className="flex items-center gap-2">
            <input
              id="memo-edit-title-input"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={MEMO_TITLE_MAX}
              disabled={saving || generating}
              placeholder="标题（可选）"
              className="field min-w-0 flex-1"
            />
            <button
              type="button"
              className="btn btn-secondary btn-sm min-h-11 shrink-0"
              title="根据随记正文提取标题"
              disabled={saving || generating || expired}
              onClick={requestTitle}
            >
              <SparklesIcon size={15} className={generating ? "animate-pulse" : undefined} />
              {generating ? "提取中…" : "AI 提取"}
            </button>
          </div>
          <label htmlFor="memo-edit-body" className="form-label mt-5">正文</label>
          <MarkdownEditor
            id="memo-edit-body"
            value={body}
            onChange={setBody}
            maxLength={5000}
            rows={7}
            disabled={saving}
            readOnly={generating}
            ariaInvalid={Boolean(error)}
            textareaClassName="field memo-edit-body"
          />
          <label htmlFor="memo-edit-source" className="form-label mt-5">来源链接</label>
          <input
            id="memo-edit-source"
            value={sourceUrl}
            onChange={(event) => setSourceUrl(event.target.value)}
            maxLength={2000}
            disabled={saving}
            placeholder="可选，http:// 或 https://"
            className="field"
          />
          <label htmlFor="memo-edit-tag" className="form-label mt-5">标签 <span className="font-normal opacity-60">· 最多 8 个</span></label>
          <MemoTagPicker
            id="memo-edit-tag"
            tags={tags}
            suggestions={tagSuggestions}
            onChange={setTags}
            onTagCreated={onTagCreated}
            disabled={saving || generating}
          />
          {error && <p className="mt-3 text-[13px] text-accent" role="alert">{error}</p>}
        </div>

        <footer role="presentation" className="memo-edit-footer">
          <button type="button" className="btn btn-secondary" onClick={requestClose} disabled={saving}>取消</button>
          <button type="button" className="btn btn-primary" onClick={() => void submit()} disabled={saving || generating || expired}>
            {saving ? "保存中" : "保存"}
          </button>
        </footer>
      </div>
      {confirmTitle && (
        <Confirm
          title="覆盖当前标题"
          danger={false}
          confirmLabel="覆盖"
          message="提取成功后，AI 生成的标题会替换当前标题。"
          onCancel={() => setConfirmTitle(false)}
          onConfirm={() => {
            setConfirmTitle(false);
            void extractTitle();
          }}
        />
      )}
      {confirmDiscard && (
        <Confirm
          title="放弃未保存的修改？"
          danger
          cancelLabel="继续编辑"
          confirmLabel="放弃"
          message="关闭后，当前尚未保存的更改将会丢失。"
          onCancel={() => setConfirmDiscard(false)}
          onConfirm={() => {
            setConfirmDiscard(false);
            onCancel();
          }}
        />
      )}
    </Modal>
  );
}
