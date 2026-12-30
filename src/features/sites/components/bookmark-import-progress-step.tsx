"use client";

import { CheckIcon } from "@/components/icons";
import type { ImportEntry } from "../bookmark-import";
import type { MetaProgress } from "../bookmark-import-meta";

export type Summary = {
  created: number;
  skipped: number;
  foldersCreated: number;
  fetchMeta: boolean;
  failedMeta: number;
  written: number;
  stopped: boolean;
};

const STAT = "rounded-[12px] border border-border bg-bg/45 px-3.5 py-3";

type Props = {
  phase: "confirm" | "writing" | "done";
  summary: Summary | null;
  writingDone: number;
  writingTotal: number;
  step: string;
  onStop: () => void;
  reset: () => void;
  closeDialog: () => void;
  selectedEntries: ImportEntry[];
  failedUrls: string[];
  metaError?: string | null;
  retried: boolean;
  retryProgress: MetaProgress | null;
  handleRetry: () => Promise<void>;
  startWriting: () => Promise<void>;
  onBackToPreview: () => void;
};

export function BookmarkImportProgressStep({
  phase,
  summary,
  writingDone,
  writingTotal,
  step,
  onStop,
  reset,
  closeDialog,
  selectedEntries,
  failedUrls,
  metaError,
  retried,
  retryProgress,
  handleRetry,
  startWriting,
  onBackToPreview,
}: Props) {
  const failed = new Set(failedUrls);
  const failedEntries = selectedEntries.filter((entry) => failed.has(entry.url));
  const selectedTotal = selectedEntries.length;

  return phase === "confirm" ? (
    <>
      <div className="modal-body">
        <div className="rounded-[12px] border border-border bg-bg/45 px-4 py-3">
        <p className="text-[14px] font-medium">页面信息读取完成</p>
        <p className="mt-1 text-[12px] text-muted">
          成功 {selectedTotal - failedUrls.length} 条
          {failedUrls.length > 0 ? `，失败 ${failedUrls.length} 条` : ""}
        </p>
      </div>

      {metaError && (
        <p
          role="alert"
          className="mt-2.5 rounded-[12px] border border-danger/30 bg-danger/5 px-4 py-2.5 text-[12px] leading-[1.6] text-danger"
        >
          失败原因：{metaError}
        </p>
      )}

      {failedUrls.length > 0 && (
        <div className="mt-3 overflow-hidden rounded-[12px] border border-border">
          <div className="border-b border-border bg-bg/45 px-4 py-2.5 text-[12.5px] font-medium">
            未获取到页面信息
          </div>
          <div className="max-h-36 overflow-y-auto">
            {failedEntries.slice(0, 5).map((entry) => (
              <div
                key={entry.url}
                className="border-b border-border px-4 py-2.5 last:border-b-0"
              >
                <p className="truncate text-[12.5px]">{entry.title}</p>
                <p className="mt-0.5 truncate font-mono text-[10.5px] text-muted">
                  {entry.url}
                </p>
              </div>
            ))}
          </div>
          {failedEntries.length > 5 && (
            <p className="border-t border-border px-4 py-2 text-[11px] text-muted">
              另有 {failedEntries.length - 5} 条
            </p>
          )}
        </div>
      )}

      {failedUrls.length > 0 && (
        <p className="mt-2.5 text-[12px] leading-[1.7] text-muted">
          {retried
            ? "重试后仍有部分链接无法读取。可以先按标题和链接导入，稍后在列表中编辑补全摘要。"
            : "这些链接可能超时、拒绝抓取或需要登录。可以先重试，仍失败时再按标题和链接导入。"}
        </p>
      )}

      {retryProgress && (
        <div className="mt-3" role="status">
          <div className="h-1 overflow-hidden rounded-full bg-subtle">
            <div
              className="h-full rounded-full bg-ink transition-[width] duration-300"
              style={{
                width: `${Math.round(
                  (retryProgress.completed / retryProgress.total) * 100,
                )}%`,
              }}
            />
          </div>
          <p className="mt-1.5 font-mono text-[11px] text-muted">
            正在重试 {retryProgress.completed}/{retryProgress.total} 条
          </p>
        </div>
      )}

      </div>

      <div className="modal-footer">
        <button
          type="button"
          onClick={onBackToPreview}
          disabled={Boolean(retryProgress)}
          className="btn btn-secondary btn-sm disabled:opacity-50"
        >
          返回预览
        </button>
        {failedUrls.length > 0 && (
          <button
            type="button"
            onClick={() => void handleRetry()}
            disabled={Boolean(retryProgress)}
            className="btn btn-secondary btn-sm disabled:opacity-50"
          >
            {retryProgress ? "重试中" : retried ? "再次重试" : "重试失败项"}
          </button>
        )}
        <button
          type="button"
          onClick={() => void startWriting()}
          disabled={Boolean(retryProgress)}
          className="btn btn-primary btn-sm disabled:opacity-50"
        >
          确认导入 {selectedTotal} 条
        </button>
      </div>
    </>
  ) : phase === "done" && summary ? (
    <>
      <div className="modal-body">
        <div className="flex items-center gap-2.5 text-[15px] font-medium">
        <span className="grid size-7 place-items-center rounded-full bg-ink text-bg">
          <CheckIcon size={13} />
        </span>
        {summary.stopped ? "导入已停止" : "导入完成"}
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2">
        <div className={STAT}>
          <p className="font-mono text-[22px] tabular-nums">{summary.created}</p>
          <p className="mt-1 text-[11.5px] text-muted">新增</p>
        </div>
        <div className={STAT}>
          <p className="font-mono text-[22px] tabular-nums">{summary.skipped}</p>
          <p className="mt-1 text-[11.5px] text-muted">跳过</p>
        </div>
        <div className={STAT}>
          <p className="font-mono text-[22px] tabular-nums">{summary.foldersCreated}</p>
          <p className="mt-1 text-[11.5px] text-muted">新建文件夹</p>
        </div>
      </div>
      <p className="mt-4 text-[12.5px] leading-[1.7] text-muted">
        {summary.stopped
          ? `已处理 ${summary.written} 条，未写入的条目不会丢失；重新导入同一文件即可继续。`
          : "文件夹按浏览器层级创建，重复网址与无效链接已跳过。"}
        {!summary.stopped && (!summary.fetchMeta
          ? "本次只导入文件中的书签，未读取网页内容。"
          : summary.failedMeta > 0
            ? `其中 ${summary.failedMeta} 条未读取到页面信息，保留了原有标题和链接。`
            : "已保存可读取的页面信息。")}
      </p>
      </div>

      <div className="modal-footer">
        <button type="button" onClick={reset} className="btn btn-secondary btn-sm">
          再导入一份
        </button>
        <button type="button" onClick={closeDialog} className="btn btn-primary btn-sm">
          完成
        </button>
      </div>
    </>
  ) : (
    <>
      <div className="modal-body">
        <div className="rounded-[12px] border border-border bg-bg/45 px-4 py-3">
        <p className="text-[14px] font-medium">正在写入收藏</p>
        <p className="mt-1 text-[12px] text-muted">
          停止后当前批次会完成，已写入的数据会保留。
        </p>
      </div>
      <div className="mt-4" role="status" aria-live="polite">
        <div className="h-1 overflow-hidden rounded-full bg-subtle">
          <div
            className="h-full rounded-full bg-ink transition-[width] duration-300"
            style={{
              width: `${writingTotal ? Math.round((writingDone / writingTotal) * 100) : 0}%`,
            }}
          />
        </div>
        <p className="mt-1.5 flex justify-between gap-3 font-mono text-[11px] text-muted">
          <span>{step}</span>
          <span className="tabular-nums">
            {writingDone}/{writingTotal}
          </span>
        </p>
      </div>
      </div>

      <div className="modal-footer">
        <button type="button" onClick={onStop} className="btn btn-secondary btn-sm">
          停止导入
        </button>
      </div>
    </>
  );
}
