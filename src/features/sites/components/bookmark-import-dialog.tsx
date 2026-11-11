"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckIcon, CloseIcon, UploadIcon } from "@/components/icons";
import { cn } from "@/lib/utils";
import {
  IMPORT_CHUNK_SIZE,
  MAX_IMPORT_FILE_BYTES,
  MAX_IMPORT_ENTRIES,
  parseBookmarkFile,
  type ImportEntry,
  type ImportPreview,
} from "../bookmark-import";
import { importBookmarksAction } from "../actions";

type Phase = "idle" | "preview" | "importing" | "done";

type Summary = {
  created: number;
  skipped: number;
  foldersCreated: number;
};

const STAT = "rounded-control border border-border bg-bg/40 px-3 py-2.5";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function BookmarkImportDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [fileName, setFileName] = useState("");
  const [fileSize, setFileSize] = useState(0);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [progress, setProgress] = useState(0);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [reading, setReading] = useState(false);
  const importingRef = useRef(false);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !importingRef.current) onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function handleFile(file: File | null) {
    if (!file) return;
    setFileName("");
    setFileSize(0);
    setPreview(null);
    setSummary(null);
    setPhase("idle");
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      toast.error("文件超过 5MB，请先精简书签后再导入");
      if (inputRef.current) inputRef.current.value = "";
      return;
    }

    try {
      setReading(true);
      const result = parseBookmarkFile(file.name, await file.text());
      setFileName(file.name);
      setFileSize(file.size);
      setPreview(result);
      setSummary(null);
      setPhase("preview");
    } catch (error) {
      if (inputRef.current) inputRef.current.value = "";
      toast.error(error instanceof Error ? error.message : "读取文件失败");
    } finally {
      setReading(false);
    }
  }

  async function handleImport() {
    if (!preview || importingRef.current) return;
    importingRef.current = true;
    setPhase("importing");
    setProgress(0);

    try {
      const entries: ImportEntry[] = preview.entries;
      const total = { created: 0, skipped: preview.duplicates + preview.invalid, foldersCreated: 0 };

      for (let index = 0; index < entries.length; index += IMPORT_CHUNK_SIZE) {
        const result = await importBookmarksAction(entries.slice(index, index + IMPORT_CHUNK_SIZE));
        if (!result.ok) {
          toast.error(result.message);
          setPhase("preview");
          return;
        }
        total.created += result.created;
        total.skipped += result.skipped;
        total.foldersCreated += result.foldersCreated;
        setProgress(
          Math.round(
            (Math.min(index + IMPORT_CHUNK_SIZE, entries.length) / entries.length) * 100,
          ),
        );
      }

      setSummary(total);
      setPhase("done");
      router.refresh();
    } catch (error) {
      console.error("[bookmark import]", error);
      toast.error("导入中断，请重试；已导入的条目会保留");
      setPhase("preview");
    } finally {
      importingRef.current = false;
    }
  }

  function reset() {
    if (importingRef.current) return;
    setPhase("idle");
    setFileName("");
    setFileSize(0);
    setPreview(null);
    setSummary(null);
    setProgress(0);
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/25 backdrop-blur-[2px] sm:items-center sm:px-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !importingRef.current) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="max-h-[92vh] w-full max-w-[31rem] overflow-y-auto rounded-t-card border border-border bg-surface p-5 shadow-float sm:rounded-card"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id={titleId} className="text-[16px] font-semibold tracking-[-0.015em]">
              导入浏览器书签
            </h2>
            <p className="mt-1 text-[12px] leading-relaxed text-muted">
              支持 Chrome、Edge、Safari、Firefox 导出的 HTML，或 Chromium 的 Bookmarks JSON。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={phase === "importing"}
            aria-label="关闭"
            className="grid size-7 shrink-0 place-items-center rounded-[6px] text-muted transition-colors hover:bg-subtle hover:text-ink disabled:opacity-50"
          >
            <CloseIcon size={13} />
          </button>
        </div>

        {phase === "done" && summary ? (
          <div className="mt-5">
            <div className="flex items-center gap-2 text-[13px] font-medium">
              <span className="grid size-6 place-items-center rounded-full bg-ink text-bg">
                <CheckIcon size={11} />
              </span>
              导入完成
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2">
              <div className={STAT}>
                <p className="font-mono text-[18px] tabular-nums">{summary.created}</p>
                <p className="mt-0.5 text-[10.5px] text-muted">新增</p>
              </div>
              <div className={STAT}>
                <p className="font-mono text-[18px] tabular-nums">{summary.skipped}</p>
                <p className="mt-0.5 text-[10.5px] text-muted">跳过</p>
              </div>
              <div className={STAT}>
                <p className="font-mono text-[18px] tabular-nums">{summary.foldersCreated}</p>
                <p className="mt-0.5 text-[10.5px] text-muted">新建文件夹</p>
              </div>
            </div>
            <p className="mt-4 text-[11.5px] leading-relaxed text-muted">
              文件夹按浏览器层级创建，重复网址与无效链接已跳过。导入的条目只保留标题，可稍后逐条补全摘要与封面。
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={reset}
                className="h-8 rounded-control border border-border px-3 text-[12.5px] text-muted transition-colors hover:text-ink"
              >
                再导入一份
              </button>
              <button
                type="button"
                onClick={onClose}
                className="h-8 rounded-control bg-ink px-3 text-[12.5px] font-medium text-bg"
              >
                完成
              </button>
            </div>
          </div>
        ) : (phase === "preview" || phase === "importing") && preview ? (
          <div className="mt-5">
            <div className="flex items-center justify-between gap-3 rounded-control border border-border bg-bg/40 px-3 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-[12.5px] font-medium">{fileName}</p>
                <p className="mt-0.5 font-mono text-[10.5px] text-muted">{formatBytes(fileSize)}</p>
              </div>
              <button
                type="button"
                onClick={reset}
                disabled={phase === "importing"}
                className="shrink-0 text-[11.5px] text-muted underline-offset-2 hover:text-ink hover:underline disabled:opacity-50"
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
                  <p className="font-mono text-[16px] tabular-nums">{value}</p>
                  <p className="mt-0.5 text-[10.5px] text-muted">{label}</p>
                </div>
              ))}
            </div>

            {preview.entries.length > 0 && (
              <div className="mt-3 overflow-hidden rounded-control border border-border">
                {preview.entries.slice(0, 3).map((entry) => (
                  <div
                    key={entry.url}
                    className="flex items-center gap-2 border-b border-border px-3 py-2 last:border-b-0"
                  >
                    <span className="min-w-0 flex-1 truncate text-[12px]">{entry.title}</span>
                    <span className="max-w-[9rem] shrink-0 truncate font-mono text-[10px] text-muted">
                      {entry.folderPath.join(" / ") || "未归档"}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <p className="mt-3 text-[11px] leading-relaxed text-muted">
              预览不会写入数据。确认后最多导入 {MAX_IMPORT_ENTRIES} 条，重复网址会自动跳过。
            </p>

            {phase === "importing" && (
              <div className="mt-4">
                <div className="h-1 overflow-hidden rounded-full bg-subtle">
                  <div
                    className="h-full rounded-full bg-ink transition-[width] duration-300"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <p className="mt-1.5 text-right font-mono text-[10.5px] text-muted">{progress}%</p>
              </div>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={phase === "importing"}
                className="h-8 rounded-control border border-border px-3 text-[12.5px] text-muted transition-colors hover:text-ink disabled:opacity-50"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleImport}
                disabled={phase === "importing" || preview.valid === 0}
                className="h-8 rounded-control bg-ink px-3 text-[12.5px] font-medium text-bg transition-opacity disabled:opacity-50"
              >
                {phase === "importing" ? "导入中" : `导入 ${preview.valid} 条`}
              </button>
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
                "flex w-full flex-col items-center justify-center rounded-card border border-dashed px-6 py-12 text-center transition-colors",
                dragging
                  ? "border-ink/40 bg-subtle/70"
                  : "border-border bg-bg/30 hover:border-ink/30 hover:bg-subtle/40",
                reading && "opacity-60",
              )}
            >
              <span className="grid size-10 place-items-center rounded-[10px] bg-subtle text-muted">
                <UploadIcon size={16} />
              </span>
              <span className="mt-3 text-[13px] font-medium">
                {reading ? "正在解析…" : "选择文件或拖到这里"}
              </span>
              <span className="mt-1.5 text-[11.5px] text-muted">
                HTML、JSON 或 Chromium Bookmarks，最大 5MB / 5000 条
              </span>
            </button>
            <p className="mt-3 text-[11px] leading-relaxed text-muted">
              浏览器书签导出：Chrome / Edge 在「书签管理器 → 导出书签」，Safari 在「文件 → 导出 → 书签」。
              Chromium 的 Bookmarks 文件没有扩展名，也可以直接选择。文件只在当前浏览器解析，确认前不会上传或写入数据库；库中已存在的网址会在导入时跳过。
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
