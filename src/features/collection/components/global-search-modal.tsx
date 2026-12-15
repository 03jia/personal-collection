"use client";

import { startNavigationProgress } from "@/components/navigation-progress";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/modal";
import { CloseIcon, GlobeIcon, NotebookPenIcon, SearchIcon, SparklesIcon, ToolCaseIcon } from "@/components/icons";
import { notifyFailure } from "@/lib/action-feedback";
import { SESSION_EXPIRED_EVENT } from "@/lib/read-api";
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

async function findGroup(userId: string, kind: Kind, q: string, limit: number) {
  if (kind === "memos") {
    const cached = getCachedMemoDataset(userId);
    const local = cached && filterMemos(cached, { q });
    const result = local ? { ok: true as const, items: local, total: local.length } : await readMemos({ q, offset: 0 }, userId);
    if (!result.ok) return result;
    const rows = result.items.slice(0, limit).map(item => ({
      id: item.id,
      title: item.title || item.body,
      detail: item.title
        ? [item.body.slice(0, 120), item.sourceUrl, ...item.tags].filter(Boolean).join(" · ")
        : item.sourceUrl || item.tags.join(" · "),
    }));
    return { ok: true as const, kind, rows, total: result.total };
  }
  const cached = getCachedCollectionDataset(userId, kind);
  const sort = kind === "site" ? "recent" : "updated";
  const query = { kind, q, sort, folderIds: null, unfiled: false, tag: null } as const;
  const local = cached && filterCollection(sortCollection(cached, sort), query);
  const result = local ? { ok: true as const, items: local, total: local.length }
    : await readBookmarks({ ...query, page: 1, pageSize: 12, expectedUserId: userId });
  if (!result.ok) return result;
  const rows = result.items.slice(0, limit).map(item => ({
    id: item.id, title: item.title,
    detail: kind === "prompt"
      ? [item.note?.slice(0, 120), ...item.tags].filter(Boolean).join(" · ")
      : item.url,
    url: kind === "site" ? item.url : undefined,
  }));
  return { ok: true as const, kind, rows, total: result.total };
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
  const [groups, setGroups] = useState<Group[]>([]);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const immediate = useRef(false);
  const q = value.trim();
  const target = scope === "all" ? current : scope;
  const count = groups.reduce((n, group) => n + group.rows.length, 0);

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
    setGroups([]);
    setActive(0);
    setError("");
    setLoading(Boolean(q));
    const delay = immediate.current ? 0 : 220;
    immediate.current = false;
    if (!q) return;
    const timer = setTimeout(async () => {
      const selected = scope === "all" ? kinds : [scope];
      const results = await Promise.all(selected.map(kind => findGroup(userId, kind, q, scope === "all" ? 5 : 12)));
      if (requestId.current !== id) return;
      setLoading(false);
      const failure = results.find(result => !result.ok && result.code === "UNAUTHENTICATED")
        ?? results.find(result => !result.ok);
      if (failure && !failure.ok) {
        notifyFailure(failure);
        setError(failure.message);
        if (failure.code === "UNAUTHENTICATED") return;
      }
      setGroups(results.filter(result => result.ok));
    }, delay);
    return () => {
      clearTimeout(timer);
      requestId.current = id + 1;
    };
  }, [q, scope, userId]);

  function showList(kind: Kind) {
    onClose();
    if (kind === current) onSearch(q);
    else {
      startNavigationProgress();
      router.push(paths[kind] + "?q=" + encodeURIComponent(q) + (kind === "site" ? "&all=1" : ""));
    }
  }

  function choose(next: Scope) {
    if (scope !== next) {
      immediate.current = true;
      setScope(next);
    }
    field.current?.focus();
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
            aria-controls="search-results" aria-activedescendant={count ? "search-item-" + active : undefined}
            onKeyDown={event => {
              if (event.nativeEvent.isComposing || event.keyCode === 229 || !count) return;
              if (event.key === "Enter") {
                event.preventDefault();
                document.getElementById("search-item-" + active)?.click();
              } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                const next = (active + (event.key === "ArrowDown" ? 1 : -1) + count) % count;
                setActive(next);
                document.getElementById("search-item-" + next)?.scrollIntoView?.({ block: "nearest" });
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
                  {row.detail && <span className="block truncate text-xs text-muted">{row.detail}</span>}
                </span></>;
                const id = "search-item-" + position;
                return <div key={row.id} className="global-search-row" data-active={active === position}
                  onMouseMove={() => setActive(position)}>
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
