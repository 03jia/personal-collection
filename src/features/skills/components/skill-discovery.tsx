"use client";

import { useEffect, useState, type FormEvent } from "react";
import { SearchIcon, SparklesIcon } from "@/components/icons";
import { formatCount } from "@/lib/format";
import { searchSkillsAction } from "../actions";
import type { SkillSearchResult } from "../skills";

const HISTORY_KEY = "collection.skill-search-history";
const HISTORY_LIMIT = 6;

function readHistory(): string[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
      .slice(0, HISTORY_LIMIT);
  } catch {
    return [];
  }
}

function writeHistory(keywords: string[]): void {
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(keywords));
  } catch {
    // 本地存储不可用时忽略，不影响搜索。
  }
}

type Props = {
  savedIds: Set<string>;
  loadingKey: string | null;
  onOpen: (result: SkillSearchResult) => void;
};

export function SkillDiscovery({ savedIds, loadingKey, onOpen }: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SkillSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchedKeyword, setSearchedKeyword] = useState<string | null>(null);
  const [history, setHistory] = useState<string[]>([]);

  useEffect(() => {
    setHistory(readHistory());
  }, []);

  async function runSearch(rawKeyword: string) {
    const keyword = rawKeyword.trim();
    if (keyword.length < 2 || loading) return;

    setQuery(keyword);
    setLoading(true);
    setError(null);
    const response = await searchSkillsAction(keyword);
    setLoading(false);
    setSearchedKeyword(keyword);

    if (response.ok) {
      setResults(response.results);
    } else {
      setResults([]);
      setError(response.message);
    }

    const next = [keyword, ...readHistory().filter((item) => item !== keyword)].slice(
      0,
      HISTORY_LIMIT,
    );
    setHistory(next);
    writeHistory(next);
  }

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void runSearch(query);
  }

  return (
    <section className="enter rounded-card border border-border bg-surface p-4 shadow-card sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="grid size-8 place-items-center rounded-[8px] bg-subtle text-muted">
            <SparklesIcon size={14} />
          </span>
          <div>
            <h2 className="text-[14px] font-semibold">发现 skills.sh</h2>
            <p className="mt-0.5 text-[11px] text-muted">搜索后保存安装命令、仓库与 SKILL.md 快照</p>
          </div>
        </div>
        <span className="hidden font-mono text-[10px] text-muted/70 sm:block">最多 100 条</span>
      </div>

      <form onSubmit={handleSearch} className="mt-4 flex items-center gap-2">
        <div className="relative flex-1">
          <SearchIcon
            size={13}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted/70"
          />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="输入技能关键词，例如 brainstorming"
            aria-label="搜索 skills.sh"
            className="h-9 w-full rounded-control border border-border bg-bg/40 pl-8 pr-3 text-[12.5px] outline-none transition-colors placeholder:text-muted/60 focus:border-ink/30"
          />
        </div>
        <button
          type="submit"
          disabled={loading || query.trim().length < 2}
          className="h-9 shrink-0 rounded-control bg-ink px-3 text-[12px] font-medium text-bg transition-transform hover:-translate-y-px active:translate-y-0 disabled:opacity-50"
        >
          {loading ? "搜索中…" : "搜索"}
        </button>
      </form>

      <p className="mt-2 text-[11px] text-muted/70">
        回车或点击「搜索」后才会请求 skills.sh，输入过程中不会重复请求。
      </p>

      {history.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="shrink-0 font-mono text-[10px] tracking-[0.12em] text-muted/70">最近</span>
          {history.map((keyword) => (
            <button
              key={keyword}
              type="button"
              disabled={loading}
              onClick={() => void runSearch(keyword)}
              className="h-6 max-w-[160px] truncate rounded-full border border-border bg-surface px-2 text-[10.5px] text-muted transition-colors hover:border-ink/30 hover:text-ink disabled:opacity-50"
            >
              {keyword}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setHistory([]);
              writeHistory([]);
            }}
            className="text-[10px] text-muted/70 underline-offset-2 transition-colors hover:text-ink hover:underline"
          >
            清空
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-3 rounded-control border border-accent/25 bg-accent/5 px-3 py-2 text-[11.5px] text-accent">
          {error}
        </p>
      )}

      {!error && searchedKeyword && (
        <div className="mt-4 flex items-center justify-between gap-3 border-b border-border pb-2">
          <p className="truncate text-[11.5px] text-muted">「{searchedKeyword}」的结果</p>
          <span className="shrink-0 font-mono text-[10px] tabular-nums text-muted/60">
            {results.length} 条
          </span>
        </div>
      )}

      {!loading && searchedKeyword && !error && results.length === 0 && (
        <p className="mt-3 text-[11.5px] text-muted">没有找到相关技能，换个关键词试试。</p>
      )}

      {results.length > 0 && (
        <ul className="mt-1 max-h-[calc(100vh-22rem)] min-h-[160px] overflow-y-auto">
          {results.map((result, index) => {
            const key = `${result.source}/${result.skillId}`;
            const saved = savedIds.has(key);
            return (
              <li
                key={result.id}
                className="group flex items-center gap-3 border-b border-border/60 px-1 py-2.5 transition-colors last:border-b-0 hover:bg-subtle/40"
              >
                <span className="w-6 shrink-0 font-mono text-[10px] tabular-nums text-muted/60">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12.5px] font-medium">{result.name}</p>
                  <p className="truncate font-mono text-[10.5px] text-muted">{result.source}</p>
                </div>
                {saved && (
                  <span className="hidden shrink-0 rounded-full border border-border bg-subtle px-1.5 py-0.5 text-[9.5px] text-muted sm:inline">
                    已在库中
                  </span>
                )}
                <span className="w-14 shrink-0 text-right font-mono text-[10.5px] tabular-nums text-muted">
                  {formatCount(result.installs)}
                </span>
                <button
                  type="button"
                  disabled={loadingKey === key}
                  onClick={() => onOpen(result)}
                  className="h-6 shrink-0 rounded-[5px] border border-border px-2 text-[10.5px] text-muted transition-colors hover:border-ink/30 hover:text-ink disabled:opacity-50"
                >
                  {loadingKey === key ? "读取中…" : "详情"}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
