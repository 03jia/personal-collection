"use client";

import type { Dispatch, RefObject, SetStateAction } from "react";
import { FolderIcon, UploadIcon } from "@/components/icons";
import { cn } from "@/lib/utils";
import {
  MAX_IMPORT_ENTRIES,
  type ImportEntry,
  type ImportPreview,
} from "../bookmark-import";
import type { MetaProgress } from "../bookmark-import-meta";
import type { Source } from "../bookmark-import-parse";
import { ImportFilter } from "./import-filter";

const STAT = "rounded-[12px] border border-border bg-bg/45 px-3.5 py-3";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

type Props = {
  phase: "idle" | "preview" | "meta";
  tab: "file" | "local";
  setTab: (tab: "file" | "local") => void;
  sources: Source[];
  dragging: boolean;
  setDragging: (value: boolean) => void;
  reading: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  fileName: string;
  fileSize: number;
  preview: ImportPreview | null;
  selected: Set<string>;
  setSelected: Dispatch<SetStateAction<Set<string>>>;
  existing: number;
  fetchMeta: boolean;
  setFetchMeta: (value: boolean) => void;
  metaProgress: MetaProgress | null;
  selectedEntries: ImportEntry[];
  handleFile: (file: File | null) => Promise<void>;
  handleLocal: (source: Source) => Promise<void>;
  handleFetchMeta: () => Promise<void>;
  startWriting: (entries: ImportEntry[], failedMeta: number) => Promise<void>;
  cancelMeta: () => void;
  closeDialog: () => void;
  reset: () => void;
};

export function BookmarkImportSelectStep({
  phase,
  tab,
  setTab,
  sources,
  dragging,
  setDragging,
  reading,
  inputRef,
  fileName,
  fileSize,
  preview,
  selected,
  setSelected,
  existing,
  fetchMeta,
  setFetchMeta,
  metaProgress,
  selectedEntries,
  handleFile,
  handleLocal,
  handleFetchMeta,
  startWriting,
  cancelMeta,
  closeDialog,
  reset,
}: Props) {
  const filePanel = (phase === "preview" || phase === "meta") && preview;
  const selectedTotal = selectedEntries.length;

  return preview && filePanel ? (
    <div className="mt-5">
      <div className="flex items-center justify-between gap-3 rounded-[12px] border border-border bg-bg/45 px-4 py-3">
        <div className="min-w-0">
          <p className="truncate text-[13.5px] font-medium">{fileName}</p>
          <p className="mt-0.5 font-mono text-[11px] text-muted">
            {formatBytes(fileSize)}
          </p>
        </div>
        <button
          type="button"
          onClick={reset}
          disabled={phase === "meta"}
          className="shrink-0 text-[12px] text-muted underline-offset-4 transition-colors hover:text-ink hover:underline disabled:opacity-50"
        >
          重新选择
        </button>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ["可导入", preview.valid],
          ["重复", preview.duplicates],
          ["无效", preview.invalid],
          ["文件夹", preview.folders],
        ].map(([label, value]) => (
          <div key={label} className={STAT}>
            <p className="font-mono text-[19px] tabular-nums">{value}</p>
            <p className="mt-1 text-[11.5px] text-muted">{label}</p>
          </div>
        ))}
      </div>
      {existing > 0 && (
        <p className="mt-2 text-[12px] text-muted">
          其中 {existing} 条已存在于当前收藏，已自动剔除。
        </p>
      )}

      {phase === "preview" && preview.entries.length > 0 && (
        <ImportFilter
          key={fileName}
          entries={preview.entries}
          selected={selected}
          onChange={setSelected}
        />
      )}

      {phase === "preview" && (
        <label className="mt-3 flex cursor-pointer items-start gap-2.5 rounded-[12px] border border-border bg-bg/45 px-4 py-3 transition-colors hover:border-ink/20">
          <input
            type="checkbox"
            checked={fetchMeta}
            onChange={(event) => setFetchMeta(event.target.checked)}
            className="mt-0.5 size-3.5 accent-[var(--ink)]"
          />
          <span className="min-w-0">
            <span className="block text-[13px] font-medium">读取页面信息</span>
            <span className="mt-0.5 block text-[11.5px] leading-[1.65] text-muted">
              批量抓取标题、摘要与图标。抓取完成后可以先检查结果，再决定是否导入。
            </span>
          </span>
        </label>
      )}

      {phase === "preview" && (
        <p className="mt-3 text-[12px] leading-[1.7] text-muted">
          预览不会写入数据。确认后最多导入 {MAX_IMPORT_ENTRIES} 条，重复网址会自动跳过。
        </p>
      )}

      {phase === "meta" && metaProgress && (
        <div className="mt-4" role="status" aria-live="polite">
          <div className="h-1 overflow-hidden rounded-full bg-subtle">
            <div
              className="h-full rounded-full bg-ink transition-[width] duration-300"
              style={{
                width: `${Math.round(
                  (metaProgress.completed / metaProgress.total) * 100,
                )}%`,
              }}
            />
          </div>
          <p className="mt-1.5 flex justify-between gap-3 font-mono text-[11px] text-muted">
            <span>
              已完成 {metaProgress.completed}/{metaProgress.total} 条 · 批次{" "}
              {metaProgress.batchesDone}/{metaProgress.batchesTotal}
            </span>
            <span className="tabular-nums">
              {Math.round((metaProgress.completed / metaProgress.total) * 100)}%
            </span>
          </p>
          <p className="mt-1 text-[11.5px] text-muted">
            正在获取页面信息，还没有写入数据库。可以随时取消。
          </p>
        </div>
      )}

      <div className="mt-5 flex justify-end gap-2">
        <button
          type="button"
          onClick={phase === "meta" ? cancelMeta : closeDialog}
          className="btn btn-secondary btn-sm"
        >
          {phase === "meta" ? "取消获取" : "取消"}
        </button>
        {phase === "preview" ? (
          <button
            type="button"
            onClick={() => {
              if (!preview) return;
              if (!fetchMeta) {
                void startWriting(selectedEntries, 0);
                return;
              }
              void handleFetchMeta();
            }}
            disabled={selectedTotal === 0}
            className="btn btn-primary btn-sm disabled:opacity-50"
          >
            {fetchMeta ? `获取 ${selectedTotal} 条页面信息` : `导入 ${selectedTotal} 条`}
          </button>
        ) : (
          <span className="inline-flex h-8 items-center px-1 font-mono text-[11.5px] text-muted">
            获取中…
          </span>
        )}
      </div>
    </div>
  ) : (
    <div className="mt-5">
      <input
        ref={inputRef}
        type="file"
        className="sr-only"
        disabled={reading}
        onChange={(event) => void handleFile(event.target.files?.[0] ?? null)}
      />

      {sources.length > 0 && (
        <div role="tablist" aria-label="书签来源" className="segmented mb-4">
          {(
            [
              ["file", "从文件导入"],
              ["local", "本机浏览器"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              data-active={tab === key}
              className="px-3.5 text-[12.5px]"
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {tab === "local" && sources.length > 0 ? (
        <div className="space-y-2">
          {sources.map((source) => (
            <button
              key={source.id}
              type="button"
              disabled={reading}
              onClick={() => void handleLocal(source)}
              className="flex w-full items-center gap-3 rounded-[12px] border border-border bg-bg/35 px-4 py-3 text-left transition-colors hover:border-ink/25 hover:bg-subtle/40 disabled:opacity-60"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-[9px] bg-subtle text-muted">
                <FolderIcon size={16} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13.5px] font-medium">{source.browser}</span>
                <span className="mt-0.5 block font-mono text-[11px] text-muted">
                  {source.profile}
                </span>
              </span>
              <span className="shrink-0 text-[11.5px] text-muted">读取</span>
            </button>
          ))}
          <p className="pt-1 text-[11.5px] leading-[1.7] text-muted">
            仅在本地开发时可用；部署到 Vercel 后无法读取你电脑上的书签文件，请改用导出文件。
          </p>
        </div>
      ) : (
        <>
          <button
            type="button"
            autoFocus
            disabled={reading}
            onClick={() => inputRef.current?.click()}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              void handleFile(event.dataTransfer.files[0] ?? null);
            }}
            className={cn(
              "flex w-full flex-col items-center justify-center rounded-[16px] border border-dashed px-6 py-14 text-center transition-colors",
              dragging
                ? "border-ink/40 bg-subtle/70"
                : "border-border bg-bg/30 hover:border-ink/30 hover:bg-subtle/40",
              reading && "opacity-60",
            )}
          >
            <span className="grid size-12 place-items-center rounded-[13px] bg-subtle text-muted">
              <UploadIcon size={19} />
            </span>
            <span className="mt-4 text-[14.5px] font-medium">
              {reading ? "正在解析…" : "选择文件或拖到这里"}
            </span>
            <span className="mt-1.5 text-[12px] text-muted">
              HTML、JSON 或 Chromium Bookmarks，最大 5MB / 5000 条
            </span>
          </button>
          <p className="mt-3.5 text-[11.5px] leading-[1.75] text-muted">
            浏览器书签导出：Chrome / Edge 在「书签管理器 → 导出书签」，Safari 在「文件 → 导出 → 书签」。
            Chromium 的 Bookmarks 文件没有扩展名，也可以直接选择。文件只在当前浏览器解析，确认前不会上传或写入数据库。
          </p>
        </>
      )}
    </div>
  );
}
