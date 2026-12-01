"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  CornerDownLeftIcon,
  SearchIcon,
  ToolCaseIcon,
} from "@/components/icons";
import { formatCount } from "@/lib/format";
import { notifyFailure } from "@/lib/action-feedback";
import {
  getSkillSaveStateAction,
  loadSkillDetailAction,
  searchSkillsAction,
} from "../actions";
import type { SkillSearchResult } from "../skills";
import type { SkillDetailData, SkillDrawerState } from "./skill-drawer";

const HISTORY_KEY = "collection.skill-search-history";
const HISTORY_LIMIT = 6;

function readHistory(): string[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (value): value is string =>
          typeof value === "string" && value.trim().length > 0,
      )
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
  savedExternalIds: string[];
  onOpenDetail: (drawer: SkillDrawerState) => void;
};

export function SkillDiscovery({ savedExternalIds, onOpenDetail }: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SkillSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searchedKeyword, setSearchedKeyword] = useState<string | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const savedIds = useMemo(() => new Set(savedExternalIds), [savedExternalIds]);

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

    const next = [
      keyword,
      ...readHistory().filter((item) => item !== keyword),
    ].slice(0, HISTORY_LIMIT);
    setHistory(next);
    writeHistory(next);
  }

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void runSearch(query);
  }

  async function handleOpenSearch(result: SkillSearchResult) {
    const key = `${result.source}/${result.skillId}`;
    setLoadingKey(key);
    const [response, state] = await Promise.all([
      loadSkillDetailAction(result.source, result.skillId),
      getSkillSaveStateAction(result.source, result.skillId),
    ]);
    setLoadingKey(null);
    const existing = state.ok ? state.existing : null;

    if (!response.ok) {
      notifyFailure(response);
      if (response.code === "UNAUTHENTICATED") return;
      const detail: SkillDetailData = {
        source: result.source,
        skillId: result.skillId,
        name: result.name,
        summary: null,
        installCommand: null,
        installs: result.installs,
        stars: null,
        firstSeen: null,
        repository: null,
        skillMd: null,
        detailUrl: `https://www.skills.sh/${key}`,
        partial: true,
      };
      onOpenDetail({ detail, existing });
      return;
    }

    onOpenDetail({ detail: response.detail, existing });
  }

  return (
    <section className="discovery-panel enter">
      <div className="discovery-intro">
        <span className="empty-plate size-12 rounded-[15px]">
          <ToolCaseIcon size={21} />
        </span>
        <div className="min-w-0">
          <p className="section-label">skills.sh registry</p>
          <h2 className="discovery-title mt-2">从一个关键词开始</h2>
          <p className="mt-2 max-w-[32rem] text-[15px] leading-[1.7] text-muted">
            搜索公开技能，保存安装命令、仓库与 SKILL.md 快照。
          </p>
        </div>
        <span className="ml-auto hidden shrink-0 self-start rounded-full border border-border px-3 py-1.5 font-mono text-[10.5px] tracking-[0.08em] text-muted md:block">
          最多 100 条
        </span>
      </div>

      <form onSubmit={handleSearch} className="discovery-search">
        <div className="relative min-w-0 flex-1">
          <button
            type="submit"
            aria-label="搜索"
            disabled={loading || query.trim().length < 2}
            className="absolute left-4 top-1/2 -translate-y-1/2 text-muted transition-colors hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
          >
            <SearchIcon size={18} />
          </button>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="输入技能关键词，例如 brainstorming"
            aria-label="搜索 skills.sh"
            className="discovery-input"
          />
          <span
            aria-label="搜索"
            className="absolute flex gap-2 items-center right-4 top-1/2 -translate-y-1/2 text-muted transition-colors"
          >
            <span className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-muted/55">
              Press Enter
            </span>
            <CornerDownLeftIcon size={18} />
          </span>
        </div>
      </form>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12.5px] leading-relaxed text-muted/80">
          {loading
            ? "Searching, please wait..."
            : query.trim().length === 1
              ? "至少输入 2 个字符。"
              : ""}
        </p>
      </div>

      {history.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <span className="shrink-0 font-mono text-[10px] uppercase tracking-[0.14em] text-muted/60">
            最近
          </span>
          {history.map((keyword) => (
            <button
              key={keyword}
              type="button"
              disabled={loading}
              onClick={() => void runSearch(keyword)}
              className="chip max-w-[190px] truncate"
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
            className="ml-1 text-[11.5px] text-muted/70 underline-offset-4 transition-colors hover:text-ink hover:underline"
          >
            清空
          </button>
        </div>
      )}

      {error && (
        <p
          role="alert"
          className="mt-5 rounded-[14px] border border-accent/25 bg-accent/5 px-4 py-3 text-[13px] text-accent"
        >
          {error}
        </p>
      )}

      {!error && searchedKeyword && (
        <div className="mt-8 flex items-end justify-between gap-4 border-b border-border pb-3">
          <div>
            <p className="section-label">Results</p>
            <p className="mt-1 truncate text-[15px] text-muted">
              「{searchedKeyword}」的结果
            </p>
          </div>
          <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted/60">
            {results.length} 条
          </span>
        </div>
      )}

      {!loading && searchedKeyword && !error && results.length === 0 && (
        <div className="discovery-empty">
          <p className="text-[16px] font-medium">没有找到相关技能</p>
          <p className="mt-1.5 text-[13.5px] text-muted">
            换一个更短或更常见的英文关键词试试。
          </p>
        </div>
      )}

      {results.length > 0 && (
        <ul className="discovery-results mt-3 max-h-[calc(100vh-24rem)] min-h-[180px] overflow-y-auto">
          {results.map((result, index) => {
            const key = `${result.source}/${result.skillId}`;
            const saved = savedIds.has(key);
            return (
              <li key={result.id} className="discovery-row group">
                <span className="discovery-index">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <p className="truncate text-[15px] font-medium tracking-[-0.01em]">
                      {result.name}
                    </p>
                    {saved && (
                      <span className="hidden shrink-0 rounded-full border border-border bg-subtle px-2 py-0.5 text-[10px] text-muted sm:inline">
                        已在库中
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate font-mono text-[11px] text-muted">
                    {result.source}
                  </p>
                </div>
                <span className="hidden w-16 shrink-0 text-right font-mono text-[11.5px] tabular-nums text-muted sm:block">
                  {formatCount(result.installs)}
                </span>
                <button
                  type="button"
                  disabled={loadingKey === key}
                  onClick={() => void handleOpenSearch(result)}
                  className="btn btn-secondary btn-sm shrink-0 disabled:opacity-50"
                >
                  {loadingKey === key ? "读取中…" : "查看详情"}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
