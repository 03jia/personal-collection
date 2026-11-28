"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Confirm } from "@/components/confirm";
import { CloseIcon, SearchIcon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { Topbar } from "@/components/topbar";
import {
  deleteMemoAction,
  listMemosAction,
  setMemoStatusAction,
  updateMemoAction,
} from "@/features/memos/actions";
import type { Memo } from "@/server/db/memos";
import type { MemoStatus } from "@/features/memos/schema";
import { notifyFailure } from "@/lib/action-feedback";
import { MemoCapture } from "./memo-capture";
import { MemoItem } from "./memo-item";
import { MemoTagPicker, type MemoTagSuggestion } from "./memo-tag-picker";

type Totals = { inbox: number; done: number };

export function MemosView({
  initialItems,
  initialInboxTotal,
  initialDoneTotal,
  initialTags,
}: {
  initialItems: Memo[];
  initialInboxTotal: number;
  initialDoneTotal: number;
  initialTags: MemoTagSuggestion[];
}) {
  const [status, setStatus] = useState<MemoStatus>("inbox");
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [tag, setTag] = useState<string>();
  const [items, setItems] = useState(initialItems);
  const [total, setTotal] = useState(initialInboxTotal);
  const [totals, setTotals] = useState<Totals>({ inbox: initialInboxTotal, done: initialDoneTotal });
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [editing, setEditing] = useState<Memo | null>(null);
  const [deleting, setDeleting] = useState<Memo | null>(null);
  const [tagSuggestions, setTagSuggestions] = useState(initialTags);
  const requestRef = useRef(0);
  const statusRef = useRef<MemoStatus>("inbox");
  const filtersRef = useRef<{ q: string; tag?: string }>({ q: "" });
  const deletingRef = useRef(false);

  function rememberTag(tag: string) {
    setTagSuggestions((current) =>
      current.some((item) => item.name === tag)
        ? current
        : [...current, { name: tag, count: 0 }],
    );
  }

  function updateTagCounts(previous: string[], next: string[]) {
    setTagSuggestions((current) => {
      const counts = new Map(current.map(({ name, count }) => [name, count]));
      previous.forEach((tag) => counts.set(tag, Math.max(0, (counts.get(tag) ?? 0) - 1)));
      next.forEach((tag) => counts.set(tag, (counts.get(tag) ?? 0) + 1));
      return Array.from(counts, ([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    });
  }

  const load = useCallback(async (nextStatus: MemoStatus, offset = 0, background = false) => {
    const requestId = ++requestRef.current;
    const filters = filtersRef.current;
    setLoading(offset === 0 && !background);
    setLoadingMore(offset > 0);

    const result = await listMemosAction({
      status: nextStatus,
      offset,
      ...(filters.q ? { q: filters.q } : {}),
      ...(filters.tag ? { tag: filters.tag } : {}),
    });
    if (requestId !== requestRef.current) return;
    setLoading(false);
    setLoadingMore(false);
    if (!result.ok) {
      notifyFailure(result);
      return;
    }

    if (offset === 0) setItems(result.items);
    else setItems((current) => [...current, ...result.items.filter((item) => !current.some((old) => old.id === item.id))]);
    setTotal(result.total);
    if (!filters.q && !filters.tag) {
      setTotals((current) => ({ ...current, [nextStatus]: result.total }));
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = query.trim();
      if (next === filtersRef.current.q) return;
      filtersRef.current = { ...filtersRef.current, q: next };
      setAppliedQuery(next);
      void load(statusRef.current);
    }, 300);
    return () => clearTimeout(timer);
  }, [query, load]);

  function selectTag(name?: string) {
    const next = filtersRef.current.tag === name ? undefined : name;
    filtersRef.current = { ...filtersRef.current, tag: next };
    setTag(next);
    void load(statusRef.current);
  }

  function clearFilters() {
    filtersRef.current = { q: "" };
    setQuery("");
    setAppliedQuery("");
    setTag(undefined);
    void load(statusRef.current);
  }

  function selectStatus(nextStatus: MemoStatus) {
    if (nextStatus === status) return;
    statusRef.current = nextStatus;
    setStatus(nextStatus);
    void load(nextStatus);
  }

  function handleSaved(memo: Memo) {
    updateTagCounts([], memo.tags);
    setTotals((current) => ({ ...current, inbox: current.inbox + 1 }));
    if (statusRef.current === "inbox") {
      if (!filtersRef.current.q && !filtersRef.current.tag) {
        setItems((current) => [memo, ...current]);
        setTotal((value) => value + 1);
      }
      void load("inbox", 0, true);
    }
  }

  async function handleStatus(memo: Memo, nextStatus: MemoStatus) {
    const previousStatus = memo.status;
    setItems((current) => current.filter((item) => item.id !== memo.id));
    setTotal((value) => Math.max(0, value - 1));
    setTotals((current) => ({
      ...current,
      [previousStatus]: Math.max(0, current[previousStatus] - 1),
      [nextStatus]: current[nextStatus] + 1,
    }));

    const result = await setMemoStatusAction(memo.id, nextStatus);
    if (!result.ok) {
      notifyFailure(result);
      void load(statusRef.current, 0, true);
      setTotals((current) => ({
        ...current,
        [previousStatus]: current[previousStatus] + 1,
        [nextStatus]: Math.max(0, current[nextStatus] - 1),
      }));
      return;
    }

    if (previousStatus === "inbox" && nextStatus === "done") {
      toast("已处理", {
        description: "这条随记已移出待处理",
        action: {
          label: "撤销",
          onClick: () => void undoStatus(memo),
        },
      });
    }
    void load(statusRef.current, 0, true);
  }

  async function undoStatus(memo: Memo) {
    const result = await setMemoStatusAction(memo.id, "inbox");
    if (!result.ok) {
      notifyFailure(result);
      return;
    }
    setTotals((current) => ({ inbox: current.inbox + 1, done: Math.max(0, current.done - 1) }));
    void load(statusRef.current, 0, true);
  }

  async function saveEdit(input: { body: string; sourceUrl: string | null; tags: string[] }) {
    if (!editing) return { ok: false as const, message: "没有选中随记" };
    const result = await updateMemoAction(editing.id, input);
    if (!result.ok) return result;
    updateTagCounts(editing.tags, result.memo.tags);
    setItems((current) => current.map((item) => (item.id === result.memo.id ? result.memo : item)));
    setEditing(null);
    if (filtersRef.current.q || filtersRef.current.tag) void load(statusRef.current, 0, true);
    return result;
  }

  async function confirmDelete() {
    if (!deleting || deletingRef.current) return;
    deletingRef.current = true;
    const id = deleting.id;
    const result = await deleteMemoAction(id);
    deletingRef.current = false;
    if (!result.ok) {
      notifyFailure(result);
      return;
    }
    updateTagCounts(deleting.tags, []);
    setItems((current) => current.filter((item) => item.id !== id));
    setTotal((value) => Math.max(0, value - 1));
    setTotals((current) => ({ ...current, [deleting.status]: Math.max(0, current[deleting.status] - 1) }));
    setDeleting(null);
    void load(statusRef.current, 0, true);
  }

  const hasMore = !loading && items.length < total;
  const hasFilters = Boolean(appliedQuery || tag);

  return (
    <div className="app-bg min-h-screen">
      <a href="#main" className="skip-link">
        跳到主要内容
      </a>
      <Topbar>
        <div className="topbar-inner">
          <div className="flex min-w-0 items-baseline gap-4">
            <Link href="/memos" className="font-display text-[1.25rem] tracking-[-0.03em]">
              随记
            </Link>
            <span className="hidden text-[12px] text-muted sm:inline">先记下来，之后再处理</span>
          </div>
          <nav aria-label="收藏分类" className="ml-auto flex items-center gap-3 text-[12px] text-muted">
            <Link href="/sites" className="hover:text-ink">网站</Link>
            <Link href="/skills" className="hover:text-ink">Skills</Link>
          </nav>
        </div>
      </Topbar>

      <main id="main" tabIndex={-1} className="memo-page">
        <div className="memo-heading">
          <div>
            <p className="section-label">随记收件箱</p>
            <h1 className="page-title mt-3">记下，再回头看</h1>
            <p className="mt-3 max-w-[34rem] text-[14px] leading-relaxed text-muted">
              临时信息、待办念头和网页来源，都可以先放在这里。
            </p>
          </div>
          <div className="memo-heading-links">
            <Link href="/sites" className="btn btn-secondary btn-sm">回到网站</Link>
            <Link href="/skills" className="btn btn-secondary btn-sm">查看 Skills</Link>
          </div>
        </div>

        <MemoCapture onSaved={handleSaved} tagSuggestions={tagSuggestions} onTagCreated={rememberTag} />

        <div className="memo-toolbar flex-wrap items-center justify-between gap-y-3 pb-3">
          <div className="flex shrink-0" role="tablist" aria-label="随记状态">
            <button
              type="button"
              role="tab"
              aria-selected={status === "inbox"}
              className={status === "inbox" ? "memo-tab is-active" : "memo-tab"}
              onClick={() => selectStatus("inbox")}
            >
              待处理 <span>{totals.inbox}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={status === "done"}
              className={status === "done" ? "memo-tab is-active" : "memo-tab"}
              onClick={() => selectStatus("done")}
            >
              已处理 <span>{totals.done}</span>
            </button>
          </div>
          <div role="search" className="relative min-w-0 basis-full sm:ml-auto sm:basis-64">
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted"><SearchIcon size={15} /></span>
            <input
              type="search"
              aria-label="搜索随记"
              placeholder="搜索正文或来源链接"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="field pl-10"
            />
          </div>
          {tag && (
            <button type="button" className="chip chip-active gap-2 px-3 py-2 text-[12px]" aria-label={`清除标签筛选 ${tag}`} onClick={() => selectTag()}>
              <span className="max-w-48 truncate">{tag}</span><CloseIcon size={12} />
            </button>
          )}
        </div>

        {loading ? (
          <div className="memo-empty" aria-live="polite">加载中…</div>
        ) : items.length === 0 ? (
          <div className="memo-empty">
            <p className="text-[18px] font-medium">{hasFilters ? "没有匹配的随记" : status === "inbox" ? "收件箱清空了" : "还没有已处理的随记"}</p>
            <p className="mt-2 max-w-[26rem] text-[13.5px] leading-relaxed text-muted">
              {hasFilters ? "试试其他关键词，或清除筛选查看全部随记。" : status === "inbox" && totals.inbox === 0
                ? "在手机上把本页添加到主屏幕，随时记一笔。"
                : "处理过的随记会出现在这里。"}
            </p>
            {hasFilters && <button type="button" className="btn btn-secondary btn-sm mt-4" onClick={clearFilters}>清除筛选</button>}
          </div>
        ) : (
          <div className="memo-list" aria-live="polite">
            {items.map((memo) => (
              <MemoItem
                key={memo.id}
                memo={memo}
                onStatus={(id, next) => {
                  const item = items.find((current) => current.id === id);
                  if (item) void handleStatus(item, next);
                }}
                onEdit={setEditing}
                onDelete={setDeleting}
                activeTag={tag}
                onTag={selectTag}
              />
            ))}
          </div>
        )}

        {hasMore && (
          <button
            type="button"
            className="btn btn-secondary mx-auto mt-6"
            disabled={loadingMore}
            onClick={() => void load(status, items.length)}
          >
            {loadingMore ? "加载中…" : "加载更多"}
          </button>
        )}
      </main>

      {editing && (
        <MemoEditDialog
          memo={editing}
          tagSuggestions={tagSuggestions}
          onTagCreated={rememberTag}
          onCancel={() => setEditing(null)}
          onSave={saveEdit}
        />
      )}
      {deleting && (
        <Confirm
          title="删除这条随记？"
          message="删除后无法恢复。"
          onCancel={() => !deletingRef.current && setDeleting(null)}
          onConfirm={() => void confirmDelete()}
        />
      )}
    </div>
  );
}

function MemoEditDialog({
  memo,
  onCancel,
  onSave,
  tagSuggestions,
  onTagCreated,
}: {
  memo: Memo;
  tagSuggestions: MemoTagSuggestion[];
  onTagCreated: (tag: string) => void;
  onCancel: () => void;
  onSave: (input: { body: string; sourceUrl: string | null; tags: string[] }) => Promise<
    { ok: true } | { ok: false; message: string; code?: string }
  >;
}) {
  const [body, setBody] = useState(memo.body);
  const [sourceUrl, setSourceUrl] = useState(memo.sourceUrl ?? "");
  const [tags, setTags] = useState(memo.tags);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submittingRef = useRef(false);
  const titleId = "memo-edit-title";

  async function submit() {
    if (submittingRef.current) return;
    if (!body.trim()) {
      setError("请输入随记正文");
      return;
    }
    submittingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      const result = await onSave({ body, sourceUrl: sourceUrl.trim() || null, tags });
      if (!result.ok) notifyFailure(result);
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <Modal labelledBy={titleId} className="modal-backdrop" onEscape={() => !saving && onCancel()}>
      <div className="modal-panel sheet-in max-w-[34rem]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id={titleId} className="modal-title">编辑随记</h2>
            <p className="modal-hint">正文、来源和标签可以随时修改。</p>
          </div>
          <button type="button" className="icon-button -mr-1 -mt-1" aria-label="关闭" disabled={saving} onClick={onCancel}>
            <CloseIcon size={16} />
          </button>
        </div>
        <label htmlFor="memo-edit-body" className="form-label mt-6">正文</label>
        <textarea
          id="memo-edit-body"
          value={body}
          onChange={(event) => setBody(event.target.value)}
          maxLength={5000}
          rows={7}
          disabled={saving}
          aria-invalid={Boolean(error)}
          className="field memo-edit-body"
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
        <p className="form-label mt-5">标签 <span className="font-normal opacity-60">· 最多 8 个</span></p>
        <MemoTagPicker
          tags={tags}
          suggestions={tagSuggestions}
          onChange={setTags}
          onTagCreated={onTagCreated}
          disabled={saving}
        />
        {error && <p className="mt-3 text-[13px] text-accent" role="alert">{error}</p>}
        <div className="modal-actions mt-7 flex justify-end gap-2 border-t border-border pt-5">
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={saving}>取消</button>
          <button type="button" className="btn btn-primary" onClick={() => void submit()} disabled={saving}>
            {saving ? "保存中" : "保存"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
