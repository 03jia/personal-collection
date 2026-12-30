"use client";

import { startNavigationProgress } from "@/components/navigation-progress";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/modal";
import { navigateTabs } from "@/components/tab-navigation";
import { CloseIcon, GlobeIcon, NotebookPenIcon, SearchIcon, SparklesIcon, ToolCaseIcon } from "@/components/icons";
import { notifyFailure } from "@/lib/action-feedback";
import { SESSION_EXPIRED_EVENT } from "@/lib/read-api";
import type { Memo } from "@/server/db/memos";
import type { Bookmark } from "@/server/db/bookmarks";
import { filterMemos } from "@/features/memos/filter";
import { readMemos } from "@/features/memos/reads";
import { getCachedMemoDataset } from "@/features/memos/components/use-memo-dataset";
import { filterCollection, sortCollection } from "../local-collection";
import { readBookmarks } from "../reads";
import { getCachedCollectionDataset } from "./use-collection-dataset";

const kinds = ["site", "skill", "prompt", "memos"] as const;
type Kind = typeof kinds[number];
type Scope = "all" | Kind;
const scopes: Scope[] = ["all", ...kinds];
const labels = { all: "全部", site: "网站", skill: "Skills", prompt: "Prompts", memos: "随记" };
const icons = { site: GlobeIcon, skill: ToolCaseIcon, prompt: SparklesIcon, memos: NotebookPenIcon };
const paths = { site: "/sites", skill: "/ai/skills", prompt: "/ai/prompts", memos: "/memos" };
type Row = { id: string; title: string; detail: string; url?: string };
type Group = { kind: Kind; rows: Row[]; total: number };

function memoGroup(items: Memo[], total: number, limit: number): Group {
  const rows = items.slice(0, limit).map(item => ({
    id: item.id,
    title: item.title || item.body,
    detail: item.title
      ? [item.body.slice(0, 120), item.sourceUrl, ...item.tags].filter(Boolean).join(" · ")
      : item.sourceUrl || item.tags.join(" · "),
  }));
  return { kind: "memos", rows, total };
}

function bookmarkGroup(kind: Exclude<Kind, "memos">, items: Bookmark[], total: number, limit: number): Group {
  const rows = items.slice(0, limit).map(item => ({
    id: item.id, title: item.title,
    detail: kind === "prompt"
      ? [item.note?.slice(0, 120), ...item.tags].filter(Boolean).join(" · ")
      : item.url,
    url: kind === "site" ? item.url : undefined,
  }));
  return { kind, rows, total };
}

function bookmarkQuery(kind: Exclude<Kind, "memos">, q: string) {
  return { kind, q, sort: kind === "site" ? "recent" : "updated", folderIds: null, unfiled: false, tag: null } as const;
}

function localGroup(userId: string, kind: Kind, q: string, limit: number, sites?: Bookmark[]) {
  if (kind === "memos") {
    const cached = getCachedMemoDataset(userId);
    if (!cached) return;
    const items = filterMemos(cached, { q });
    return memoGroup(items, items.length, limit);
  }
  const cached = kind === "site" ? sites : getCachedCollectionDataset(userId, kind);
  if (!cached) return;
  const query = bookmarkQuery(kind, q);
  const items = filterCollection(sortCollection(cached, query.sort), query);
  return bookmarkGroup(kind, items, items.length, limit);
}

async function remoteGroup(userId: string, kind: Kind, q: string, limit: number) {
  if (kind === "memos") {
    const result = await readMemos({ q, offset: 0 }, userId);
    if (!result.ok) return result;
    return { ok: true as const, group: memoGroup(result.items, result.total, limit) };
  }
  const result = await readBookmarks({ ...bookmarkQuery(kind, q), page: 1, pageSize: 12, expectedUserId: userId });
  if (!result.ok) return result;
  return { ok: true as const, group: bookmarkGroup(kind, result.items, result.total, limit) };
}

export function GlobalSearchModal({ userId, current, onSearch, onClose }: {
  userId: string;
  current: Kind;
  onSearch: (q: string) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const field = useRef<HTMLInputElement>(null);
  const requestId = useRef(0);
  const [scope, setScope] = useState<Scope>(current);
  const [value, setValue] = useState("");
  const [compositionStart, setCompositionStart] = useState<string | null>(null);
  const [selected, setSelected] = useState<Row>();
  const keyboardSelection = useRef(false);
  const immediate = useRef(false);
  // 输入法组词期间保留上一次确认的结果，避免把拼音片段发送到服务端。
  const composing = compositionStart !== null;
  const q = (compositionStart ?? value).trim();
  const target = scope === "all" ? current : scope;
  // 本地命中直接随输入渲染。跨分类查询仅给缺失的数据源发请求。
  // 网站首页可能在输入期间补齐快照，此时取消待发的分页查询。
  const sites = scope === "site" || scope === "all" ? getCachedCollectionDataset(userId, "site") : undefined;
  const plan = useMemo(() => {
    const local: Group[] = [];
    const missing: Kind[] = [];
    const limit = scope === "all" ? 5 : 12;
    if (q) for (const kind of scope === "all" ? kinds : [scope]) {
      const group = localGroup(userId, kind, q, limit, sites);
      if (group) local.push(group);
      else missing.push(kind);
    }
    return { local, missing, limit };
  }, [userId, q, scope, sites]);
  const [remote, setRemote] = useState<{ plan: typeof plan; groups: Group[]; error?: string }>();
  const ready = remote?.plan === plan;
  const loading = plan.missing.length > 0 && !ready;
  const error = ready ? remote.error : undefined;
  const groups = ready ? remote.groups : plan.local;
  // 远端分组可能插入本地结果之前，按选中的行跟踪焦点。
  const rows = useMemo(() => groups.flatMap(group => group.rows), [groups]);
  const count = rows.length;
  const active = selected ? Math.max(0, rows.indexOf(selected)) : 0;

  useEffect(() => {
    if (keyboardSelection.current && selected && rows[active] === selected) {
      document.getElementById("search-item-" + active)?.scrollIntoView?.({ block: "nearest" });
    }
  }, [active, selected, rows]);

  useEffect(() => {
    function expire(event: Event) {
      if ((event as CustomEvent).detail !== userId) return;
      requestId.current++;
      notifyFailure({ code: "UNAUTHENTICATED", message: "请重新登录" });
      onClose();
    }
    window.addEventListener(SESSION_EXPIRED_EVENT, expire);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, expire);
  }, [userId, onClose]);

  useEffect(() => {
    const id = ++requestId.current;
    if (composing || ready) return;
    const delay = immediate.current ? 0 : 220;
    immediate.current = false;
    if (!plan.missing.length) return;
    async function search() {
      const results = await Promise.all(plan.missing.map(kind => remoteGroup(userId, kind, q, plan.limit)));
      if (requestId.current !== id) return;
      const failures = results.filter(result => !result.ok);
      const failure = failures.find(result => result.code === "UNAUTHENTICATED") ?? failures[0];
      if (failure) {
        notifyFailure(failure);
        if (failure.code === "UNAUTHENTICATED") {
          setRemote({ plan, groups: [], error: failure.message });
          return;
        }
      }
      const groups = [...plan.local, ...results.flatMap(result => result.ok ? [result.group] : [])];
      groups.sort((a, b) => kinds.indexOf(a.kind) - kinds.indexOf(b.kind));
      setRemote({ plan, groups, error: failure?.message });
    }
    const timer = delay ? setTimeout(search, delay) : undefined;
    if (!delay) void search();
    return () => {
      clearTimeout(timer);
      requestId.current = id + 1;
    };
  }, [plan, q, userId, composing, ready]);

  function showList(kind: Kind) {
    onClose();
    if (kind === current) onSearch(q);
    else {
      startNavigationProgress();
      router.push(paths[kind] + "?q=" + encodeURIComponent(q) + (kind === "site" ? "&all=1" : ""));
    }
  }

  function choose(next: Scope, returnToInput = true) {
    if (scope !== next) {
      immediate.current = true;
      setScope(next);
    }
    if (returnToInput) field.current?.focus();
  }

  let index = 0;
  return (
    <Modal labelledBy="global-search-title" className="modal-backdrop global-search-backdrop" initialFocus={field} onEscape={onClose}>
      <div className="modal-panel sheet-in global-search-panel">
        <h2 id="global-search-title" className="sr-only">全局搜索</h2>
        <div className="global-search-input">
          <SearchIcon size={19} />
          <input ref={field} type="search" aria-label="搜索关键词" maxLength={120} autoComplete="off"
            placeholder="搜索网站、Skills、Prompts 和随记" value={value} onChange={event => setValue(event.target.value)}
            onCompositionStart={() => setCompositionStart(value)}
            onCompositionEnd={event => {
              setValue(event.currentTarget.value);
              setCompositionStart(null);
            }}
            aria-controls="search-results" aria-activedescendant={count ? "search-item-" + active : undefined}
            onKeyDown={event => {
              if (composing || event.nativeEvent.isComposing || event.keyCode === 229 || !count) return;
              if (event.key === "Enter") {
                event.preventDefault();
                document.getElementById("search-item-" + active)?.click();
              } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                const next = (active + (event.key === "ArrowDown" ? 1 : -1) + count) % count;
                keyboardSelection.current = true;
                setSelected(rows[next]);
              }
            }} />
          {value && <button type="button" className="icon-button" aria-label="清空搜索" onClick={() => {
            setValue("");
            field.current?.focus();
          }}><CloseIcon size={16} /></button>}
          <button type="button" className="btn btn-ghost btn-sm" aria-label="关闭搜索" onClick={onClose}>关闭</button>
        </div>
        <div className="segmented" role="tablist" aria-label="搜索范围">
          {scopes.map(kind => <button key={kind} type="button" role="tab" aria-selected={scope === kind}
            tabIndex={scope === kind ? 0 : -1}
            onKeyDown={event => navigateTabs(event, index => choose(scopes[index], false))}
            data-active={scope === kind} aria-controls="search-results" onClick={() => choose(kind)}>
            {labels[kind]}
          </button>)}
        </div>
        <div id="search-results" className="global-search-results" role="tabpanel" aria-label={labels[scope]} aria-busy={loading}>
          <p role="status" className="text-sm text-muted empty:hidden">
            {!q ? "输入关键词搜索自己的收藏与随记" : loading ? "正在搜索…" : error || (!count ? "没有匹配的结果" : "")}
          </p>
          {groups.map(({ kind, rows, total }) => {
            const Icon = icons[kind];
            return <section key={kind}>
              <div className="global-search-heading">
                <h3>{labels[kind]} · {total}</h3>
                {scope === "all" && total > 0 && <button type="button" onClick={() => showList(kind)}>查看全部 {total} 条</button>}
              </div>
              {rows.map(row => {
                const position = index++;
                const content = <><Icon size={16} /><span className="min-w-0">
                  <span className="block truncate">{row.title}</span>
                  {row.detail && <span className="global-search-detail block truncate text-xs">{row.detail}</span>}
                </span></>;
                const id = "search-item-" + position;
                return <div key={row.id} className="global-search-row" data-active={active === position}
                  onMouseMove={() => {
                    keyboardSelection.current = false;
                    setSelected(row);
                  }}>
                  {row.url ? <>
                    <a id={id} href={row.url} target="_blank" rel="noopener noreferrer">{content}</a>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => showList(kind)}>在列表定位</button>
                  </> : <button type="button" id={id} onClick={() => showList(kind)}>{content}</button>}
                </div>;
              })}
            </section>;
          })}
        </div>
        <div className="global-search-footer">
          <span>↑↓ 选择 · Enter 打开 · Esc 关闭</span>
          <button type="button" disabled={!q} onClick={() => showList(target)}>在{labels[target]}列表查看全部结果</button>
        </div>
      </div>
    </Modal>
  );
}
