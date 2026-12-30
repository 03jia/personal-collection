"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ToolCaseIcon } from "@/components/icons";
import { formatCount } from "@/lib/format";
import { notifyFailure } from "@/lib/action-feedback";
import { clearCollectionCache } from "@/features/collection/components/collection-cache";
import { readSkillDetail, readSkillSaveState, readSkillSearch } from "../read-skills";
import { SKILL_SEARCH_MAX, validSkillQuery } from "../search";
import type { Bookmark } from "@/server/db/bookmarks";
import type { SkillSearchResult } from "../skills";
import type { SkillDetailData, SkillDrawerState } from "./skill-drawer";

// The old shared key has no reliable owner, so never import it into an account.
const historyKey = (userId: string) => `collection.skill-search-history:${userId}`;
const HISTORY_LIMIT = 6;

function readHistory(userId: string): string[] {
  try {
    const raw = window.localStorage.getItem(historyKey(userId));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (value): value is string =>
          typeof value === "string" && validSkillQuery(value),
      )
      .slice(0, HISTORY_LIMIT);
  } catch {
    return [];
  }
}

function writeHistory(userId: string, keywords: string[]): void {
  try {
    window.localStorage.setItem(historyKey(userId), JSON.stringify(keywords));
  } catch {
    // 本地存储不可用时忽略，不影响搜索。
  }
}

type Props = {
  userId: string;
  library?: Bookmark[];
  savedExternalIds: string[];
  /** 顶栏提交的关键词；id 每次提交都变化，用来触发搜索。 */
  request: { keyword: string; id: number } | null;
  /** 顶栏搜索框当前输入，用于提示“至少 2 个字符”。 */
  draft: string;
  onPickKeyword: (keyword: string) => void;
  onOpenDetail: (drawer: SkillDrawerState) => void;
};

export function SkillDiscovery({ userId, library, savedExternalIds, request, draft, onPickKeyword, onOpenDetail }: Props) {
  const [results, setResults] = useState<SkillSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searchedKeyword, setSearchedKeyword] = useState<string | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const detailRequest = useRef(0);
  const savedIds = useMemo(() => new Set(savedExternalIds), [savedExternalIds]);

  useEffect(() => {
    setHistory(readHistory(userId));
    return () => { detailRequest.current += 1; };
  }, [userId]);

  useEffect(() => {
    if (!request) return;
    const { keyword } = request;
    let active = true;
    detailRequest.current += 1;
    setLoadingKey(null);
    setLoading(true);
    setError(null);
    void readSkillSearch(userId, keyword).then((response) => {
      if (!active) return;
      setLoading(false);

      if (response.ok) {
        setResults(response.results);
        setSearchedKeyword(keyword);
      } else {
        setError(response.message);
        if (response.code === "UNAUTHENTICATED") {
          setResults([]);
          setSearchedKeyword(null);
          clearCollectionCache();
          notifyFailure(response);
          return;
        }
      }

      const next = [
        keyword,
        ...readHistory(userId).filter((item) => item !== keyword),
      ].slice(0, HISTORY_LIMIT);
      setHistory(next);
      writeHistory(userId, next);
    });
    return () => { active = false; };
  }, [request, userId]);

  async function handleOpenSearch(result: SkillSearchResult) {
    const key = `${result.source}/${result.skillId}`;
    const requestId = ++detailRequest.current;
    setLoadingKey(key);
    const saved = library?.find((item) => item.externalId === key);
    const [response, state] = await Promise.all([
      readSkillDetail(userId, result.source, result.skillId),
      library
        ? { ok: true as const, existing: saved ? { id: saved.id, folderId: saved.folderId, tags: saved.tags, note: saved.note } : null }
        : readSkillSaveState(userId, result.source, result.skillId),
    ]);
    if (requestId !== detailRequest.current) return;
    setLoadingKey(null);
    const expired = [response, state].find(
      (result) => !result.ok && result.code === "UNAUTHENTICATED",
    );
    if (expired && !expired.ok) {
      clearCollectionCache();
      notifyFailure(expired);
      return;
    }

    if (!state.ok) {
      notifyFailure(state);
      return;
    }
    const existing = state.existing;

    if (!response.ok) {
      notifyFailure(response);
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
            输入关键词后回车搜索，保存安装命令、仓库与 SKILL.md 快照。
          </p>
        </div>
        <span className="ml-auto hidden shrink-0 self-start rounded-full border border-border px-3 py-1.5 font-mono text-[10.5px] tracking-[0.08em] text-muted md:block">
          最多 100 条
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p role="status" className="text-[12.5px] leading-relaxed text-muted">
          {loading
            ? "正在搜索…"
            : draft.trim().length > SKILL_SEARCH_MAX
              ? `最多输入 ${SKILL_SEARCH_MAX} 个字符。`
              : draft.trim().length === 1 ? "至少输入 2 个字符。" : ""}
        </p>
      </div>

      {history.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <span className="shrink-0 font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
            最近
          </span>
          {history.map((keyword) => (
            <button
              key={keyword}
              type="button"
              disabled={loading}
              onClick={() => onPickKeyword(keyword)}
              className="chip max-w-[190px] truncate"
            >
              {keyword}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setHistory([]);
              writeHistory(userId, []);
            }}
            className="ml-1 text-[11.5px] text-muted underline-offset-4 transition-colors hover:text-ink hover:underline"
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

      {searchedKeyword && (
        <div className="mt-8 flex items-end justify-between gap-4 border-b border-border pb-3">
          <div className="min-w-0">
            <p className="section-label">Results</p>
            <p className="mt-1 truncate text-[15px] text-muted">
              「{searchedKeyword}」的结果
            </p>
          </div>
          <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted">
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
                      <span className="shrink-0 rounded-full border border-border bg-subtle px-2 py-0.5 text-[10px] text-muted">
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
