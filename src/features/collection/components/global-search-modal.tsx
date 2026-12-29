"use client";

import { startNavigationProgress } from "@/components/navigation-progress";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Modal } from "@/components/modal";
import { TagPill } from "@/components/tag-pill";
import {
  ArrowUpRightIcon, BookmarkIcon, ChevronIcon, CloseIcon, CornerDownLeftIcon,
  GlobeIcon, NotebookPenIcon, SearchIcon, SparklesIcon, ToolCaseIcon,
} from "@/components/icons";
import { notifyFailure } from "@/lib/action-feedback";
import { keywordMatcher } from "@/lib/keyword-matcher";
import { SESSION_EXPIRED_EVENT } from "@/lib/read-api";
import { parseTermMeta } from "@/lib/term-meta";
import type { Memo } from "@/server/db/memos";
import type { Bookmark } from "@/server/db/bookmarks";
import { filterMemos } from "@/features/memos/filter";
import { readMemos } from "@/features/memos/reads";
import { getCachedMemoDataset } from "@/features/memos/components/use-memo-dataset";
import { termMatchHint } from "@/features/terms/match-hint";
import { filterCollection, sortCollection } from "../local-collection";
import { readBookmarks } from "../reads";
import { getCachedCollectionDataset } from "./use-collection-dataset";

const kinds = ["site", "skill", "prompt", "term", "memos"] as const;
type Kind = typeof kinds[number];
type Scope = "all" | Kind;
const scopes: Scope[] = ["all", ...kinds];
const labels = { all: "全部", site: "网站", skill: "Skills", prompt: "Prompts", term: "术语", memos: "随记" };
const placeholders = {
  all: "搜索所有收藏和随记",
  site: "搜索网站名称、网址或标签",
  skill: "搜索已收藏的 Skills",
  prompt: "搜索提示词标题、正文或标签",
  term: "搜索术语、缩写或使用场景",
  memos: "搜索随记标题、正文或链接",
};
const icons = { site: GlobeIcon, skill: ToolCaseIcon, prompt: SparklesIcon, term: BookmarkIcon, memos: NotebookPenIcon };
const paths = { site: "/sites", skill: "/ai/skills", prompt: "/ai/prompts", term: "/ai/terms", memos: "/memos" };
type Row = { id: string; title: string; detail: string; url?: string };
type Group = { kind: Kind; rows: Row[]; total: number };

function Highlight({ text, query }: { text: string; query: string }) {
  const at = text.toLowerCase().indexOf(query.toLowerCase());
  if (at < 0 || !query) return text;
  const end = at + query.length;
  return <>{text.slice(0, at)}<mark>{text.slice(at, end)}</mark>{text.slice(end)}</>;
}

// 单行摘要从命中位置附近开始，避免较长的英文名或正文把关键词挤到省略号后面。
function excerpt(text: string, q: string) {
  const at = text.toLowerCase().indexOf(q.toLowerCase());
  if (at <= 12) return text.slice(0, 160);
  const separator = text.lastIndexOf(" · ", at);
  const start = at - 12;
  if (separator >= 0 && separator + 3 >= start) return text.slice(separator + 3, start + 160);
  return "…" + text.slice(start, start + 160);
}

function memoGroup(items: Memo[], total: number, limit: number, q: string): Group {
  const rows = items.slice(0, limit).map(item => ({
    id: item.id,
    title: item.title || excerpt(item.body, q),
    detail: item.title
      ? excerpt([item.body, item.sourceUrl, ...item.tags].filter(Boolean).join(" · "), q)
      : excerpt(item.sourceUrl || item.tags.join(" · "), q),
  }));
  return { kind: "memos", rows, total };
}

function bookmarkGroup(kind: Exclude<Kind, "memos">, items: Bookmark[], total: number, limit: number, q: string): Group {
  const matches = keywordMatcher(q);
  const rows = items.slice(0, limit).map(item => {
    let detail: string;
    if (kind === "term") {
      const meta = parseTermMeta(item.meta);
      const en = matches(meta.en) || !item.summary ? meta.en : undefined;
      detail = termMatchHint(item, meta, matches) ?? [en, item.summary, ...item.tags].filter(Boolean).join(" · ");
    } else if (kind === "prompt") {
      detail = [item.note, ...item.tags].filter(Boolean).join(" · ");
    } else {
      detail = [item.url, item.summary, item.note, item.siteName, ...item.tags].find(matches) || item.url;
    }
    return { id: item.id, title: item.title, detail: excerpt(detail, q), url: kind === "site" ? item.url : undefined };
  });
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
    return memoGroup(items, items.length, limit, q);
  }
  const cached = kind === "site" ? sites : getCachedCollectionDataset(userId, kind);
  if (!cached) return;
  const query = bookmarkQuery(kind, q);
  const items = filterCollection(sortCollection(cached, query.sort), query);
  return bookmarkGroup(kind, items, items.length, limit, q);
}

async function remoteGroup(userId: string, kind: Kind, q: string, limit: number) {
  if (kind === "memos") {
    const result = await readMemos({ q, offset: 0 }, userId);
    if (!result.ok) return result;
    return { ok: true as const, group: memoGroup(result.items, result.total, limit, q) };
  }
  const result = await readBookmarks({ ...bookmarkQuery(kind, q), page: 1, pageSize: 12, expectedUserId: userId });
  if (!result.ok) return result;
  return { ok: true as const, group: bookmarkGroup(kind, result.items, result.total, limit, q) };
}

export function GlobalSearchModal({ userId, current, tags, onSearch, onClose }: {
  userId: string;
  current: Kind;
  tags?: { name: string; count: number }[];
  onSearch: (q: string) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const field = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const [viewportHeight, setViewportHeight] = useState<string>();
  const requestId = useRef(0);
  const [scope, setScope] = useState<Scope>(current);
  const [value, setValue] = useState(() => params.get("q")?.slice(0, 120) ?? "");
  const [compositionStart, setCompositionStart] = useState<string | null>(null);
  const [selected, setSelected] = useState<Row>();
  const keyboardSelection = useRef(false);
  const immediate = useRef(false);
  // 输入法组词期间保留上一次确认的结果，避免把拼音片段发送到服务端。
  const composing = compositionStart !== null;
  const q = (compositionStart ?? value).trim();
  const suggestions = useMemo(() => [...(tags ?? [])].sort((a, b) => b.count - a.count).slice(0, 5), [tags]);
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

  // 手机软键盘有时只缩小可视视口，列表末项也要能滚动到键盘上方。
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const resize = () => setViewportHeight(viewport.height + "px");
    resize();
    viewport.addEventListener("resize", resize);
    return () => viewport.removeEventListener("resize", resize);
  }, []);

  useEffect(() => {
    if (resultsRef.current) resultsRef.current.scrollTop = 0;
  }, [scope, q]);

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
      router.push(paths[kind] + "?q=" + encodeURIComponent(q) + (kind === "site" || kind === "term" ? "&all=1" : ""));
    }
  }

  function choose(next: Scope, focusInput = true) {
    if (scope !== next) {
      immediate.current = true;
      setScope(next);
    }
    if (focusInput) field.current?.focus();
  }

  function fill(text: string) {
    setValue(text);
    field.current?.focus();
  }

  const showSuggestions = !q && scope === current && suggestions.length > 0;
  const noResults = !!q && !loading && !error && !count;
  const total = groups.reduce((n, group) => n + group.total, 0);
  const status = loading ? "正在搜索…" : error || (noResults ? "没有匹配的结果" : "");
  let index = 0;
  return (
    <Modal labelledBy="global-search-title" className="modal-backdrop global-search-backdrop" initialFocus={field} onEscape={onClose}>
      <div className="modal-panel sheet-in global-search-panel" style={{ "--search-height": viewportHeight } as CSSProperties}>
        <h2 id="global-search-title" className="sr-only">全局搜索</h2>
        <div className="global-search-input">
          <SearchIcon size={21} />
          <input ref={field} type="search" aria-label="搜索关键词" maxLength={120} autoComplete="off"
            placeholder={placeholders[scope]} value={value} onChange={event => setValue(event.target.value)}
            onCompositionStart={() => setCompositionStart(value)}
            onCompositionEnd={event => {
              setValue(event.currentTarget.value);
              setCompositionStart(null);
            }}
            aria-controls="search-results" aria-activedescendant={count ? "search-item-" + active : undefined}
            onKeyDown={event => {
              if (composing || event.nativeEvent.isComposing || event.keyCode === 229) return;
              if (event.key === "Enter" && q) {
                event.preventDefault();
                if (count) document.getElementById("search-item-" + active)?.click();
                else if (scope !== "all" && loading) showList(scope);
              } else if (count && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
                event.preventDefault();
                const next = (active + (event.key === "ArrowDown" ? 1 : -1) + count) % count;
                keyboardSelection.current = true;
                setSelected(rows[next]);
              }
            }} />
          {value && <button type="button" className="icon-button" aria-label="清空搜索" onClick={() => fill("")}>
            <CloseIcon size={17} />
          </button>}
          <button type="button" className="global-search-close" aria-label="关闭搜索" onClick={onClose}>
            <kbd className="topbar-kbd">Esc</kbd><span>取消</span>
          </button>
        </div>
        <div className="global-search-tabs" role="tablist" aria-label="搜索范围">
          {scopes.map((kind, i) => <button key={kind} type="button" role="tab" aria-selected={scope === kind}
            tabIndex={scope === kind ? 0 : -1} aria-controls="search-results" onClick={() => choose(kind)}
            onKeyDown={event => {
              const n = scopes.length;
              const next = { ArrowLeft: (i + n - 1) % n, ArrowRight: (i + 1) % n, Home: 0, End: n - 1 };
              if (!Object.hasOwn(next, event.key)) return;
              event.preventDefault();
              const target = next[event.key as keyof typeof next];
              choose(scopes[target], false);
              event.currentTarget.parentElement?.querySelectorAll("button")[target].focus();
            }}>
            {labels[kind]}
          </button>)}
        </div>
        <div id="search-results" ref={resultsRef} className="global-search-results" role="tabpanel"
          aria-label={labels[scope]} aria-busy={loading} data-open={!!q || showSuggestions}>
          {showSuggestions && <div className="global-search-suggestions">
            <h3>常用标签</h3>
            <div>{suggestions.map(({ name }) => <TagPill variant="filter" label={name} key={name}
              ariaLabel={`搜索 ${name}`} onClick={() => fill(name)} />)}</div>
          </div>}
          <p role="status" className={status ? "global-search-status" : "sr-only"}>
            {status || (count ? `找到 ${total} 条结果` : "")}
          </p>
          {noResults && <div className="global-search-empty">
            {scope === "all" ? "试试更短的关键词" :
              <button type="button" onClick={() => choose("all")}>在全部分类中搜索<ChevronIcon /></button>}
          </div>}
          {groups.map(({ kind, rows, total }) => {
            if (!total) return null;
            const Icon = icons[kind];
            return <section key={kind} data-kind={kind}>
              <div className="global-search-heading">
                <h3>{labels[kind]} <span>{total}</span></h3>
                <button type="button" aria-label={`在${labels[kind]}列表查看全部结果`} onClick={() => showList(kind)}>
                  {total > rows.length ? "查看全部" : "在列表查看"}<ChevronIcon />
                </button>
              </div>
              {rows.map(row => {
                const position = index++;
                const content = <>
                  <span className="global-search-icon"><Icon size={17} /></span>
                  <span className="min-w-0">
                    <span className="global-search-name truncate"><Highlight text={row.title} query={q} /></span>
                    {row.detail && <span className="global-search-detail truncate"><Highlight text={row.detail} query={q} /></span>}
                  </span>
                  {row.url ? <ArrowUpRightIcon size={16} /> : <CornerDownLeftIcon size={16} />}
                </>;
                const props = {
                  id: "search-item-" + position,
                  className: "global-search-row",
                  "aria-label": [row.title, row.detail].filter(Boolean).join("，"),
                  "data-active": active === position,
                  onMouseMove: () => {
                    keyboardSelection.current = false;
                    setSelected(row);
                  },
                };
                return row.url
                  ? <a key={row.id} {...props} href={row.url} target="_blank" rel="noopener noreferrer">{content}</a>
                  : <button key={row.id} type="button" {...props} onClick={() => showList(kind)}>{content}</button>;
              })}
            </section>;
          })}
        </div>
        {!!count && <div className="global-search-footer" aria-hidden>
          <span><kbd className="topbar-kbd">↑</kbd><kbd className="topbar-kbd">↓</kbd>选择</span>
          <span><kbd className="topbar-kbd">Enter</kbd>{rows[active].url ? "打开网站" : "查看列表"}</span>
        </div>}
      </div>
    </Modal>
  );
}
