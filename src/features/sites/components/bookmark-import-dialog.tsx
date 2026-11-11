"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckIcon, CloseIcon, FolderIcon, UploadIcon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { cn } from "@/lib/utils";
import {
  IMPORT_CHUNK_SIZE,
  MAX_IMPORT_ENTRIES,
  MAX_IMPORT_FILE_BYTES,
  parseBookmarkFile,
  type ImportEntry,
  type ImportPreview,
} from "../bookmark-import";
import {
  checkExistingUrlsAction,
  fetchImportMetaAction,
  importBookmarksAction,
  listLocalBookmarkSourcesAction,
  readLocalBookmarksAction,
} from "../actions";

type Phase = "idle" | "preview" | "importing" | "done";

type Meta = {
  title: string;
  summary: string | null;
  siteName: string | null;
  faviconUrl: string | null;
  coverUrl: string | null;
};

type Summary = {
  created: number;
  skipped: number;
  foldersCreated: number;
  failedMeta: number;
};

type Source = { id: string; browser: string; profile: string };

const META_BATCH_SIZE = 25;
const META_TOTAL_DEADLINE_MS = 60_000;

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
  const importingRef = useRef(false);

  const [tab, setTab] = useState<"file" | "local">("file");
  const [sources, setSources] = useState<Source[]>([]);
  const [dragging, setDragging] = useState(false);
  const [reading, setReading] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [fileName, setFileName] = useState("");
  const [fileSize, setFileSize] = useState(0);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [existing, setExisting] = useState(0);
  const [fetchMeta, setFetchMeta] = useState(true);
  const [progress, setProgress] = useState(0);
  const [step, setStep] = useState("");
  const [summary, setSummary] = useState<Summary | null>(null);

  useEffect(() => {
    let active = true;
    void listLocalBookmarkSourcesAction().then((result) => {
      if (active && result.ok) setSources(result.sources);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !importingRef.current) onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const importable = preview?.entries.length ?? 0;
  const skippedTotal = useMemo(
    () => (preview ? preview.duplicates + preview.invalid + existing : 0),
    [preview, existing],
  );

  function reset() {
    if (importingRef.current) return;
    setPhase("idle");
    setFileName("");
    setFileSize(0);
    setPreview(null);
    setExisting(0);
    setSummary(null);
    setProgress(0);
    setStep("");
    if (inputRef.current) inputRef.current.value = "";
  }

  async function load(name: string, size: number, text: string) {
    setReading(true);
    try {
      const parsed = parseBookmarkFile(name, text);
      const result = await checkExistingUrlsAction(parsed.entries.map((entry) => entry.url));
      if (!result.ok) {
        toast.error(result.message);
        return;
      }

      const seen = new Set(result.existing);
      const entries = parsed.entries.filter((entry) => !seen.has(entry.url));
      setFileName(name);
      setFileSize(size);
      setExisting(parsed.entries.length - entries.length);
      setPreview({ ...parsed, entries, valid: entries.length });
      setSummary(null);
      setPhase("preview");
    } catch (error) {
      if (inputRef.current) inputRef.current.value = "";
      toast.error(error instanceof Error ? error.message : "读取文件失败");
    } finally {
      setReading(false);
    }
  }

  async function handleFile(file: File | null) {
    if (!file) return;
    reset();
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      toast.error("文件超过 5MB，请先精简书签后再导入");
      if (inputRef.current) inputRef.current.value = "";
      return;
    }
    await load(file.name, file.size, await file.text());
  }

  async function handleLocal(source: Source) {
    reset();
    setReading(true);
    try {
      const result = await readLocalBookmarksAction(source.id);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      setReading(false);
      await load(result.name, result.text.length, result.text);
    } finally {
      setReading(false);
    }
  }

  async function fetchMetaFor(
    entries: ImportEntry[],
    deadline: number,
    progressRange: [number, number],
  ): Promise<{
    meta: Map<string, Meta>;
    failed: string[];
  }> {
    const meta = new Map<string, Meta>();
    const failed: string[] = [];
    const batches = Math.ceil(entries.length / META_BATCH_SIZE);

    for (let index = 0; index < batches; index += 1) {
      const chunk = entries.slice(index * META_BATCH_SIZE, (index + 1) * META_BATCH_SIZE);
      if (Date.now() >= deadline) {
        failed.push(...chunk.map((entry) => entry.url));
        continue;
      }
      setStep(`读取页面信息 ${index + 1}/${batches}`);
      const result = await fetchImportMetaAction(
        chunk.map((entry) => ({ url: entry.url, title: entry.title })),
      );
      if (!result.ok) {
        failed.push(...chunk.map((entry) => entry.url));
        continue;
      }
      const requested = new Set(chunk.map((entry) => entry.url));
      for (const item of result.results) {
        if (!requested.has(item.url)) continue;
        if (item.failed) {
          failed.push(item.url);
          continue;
        }
        meta.set(item.url, {
          title: item.title,
          summary: item.summary,
          siteName: item.siteName,
          faviconUrl: item.faviconUrl,
          coverUrl: item.coverUrl,
        });
      }
      const [from, to] = progressRange;
      setProgress(Math.round(from + ((index + 1) / batches) * (to - from)));
    }

    return { meta, failed };
  }

  async function handleImport() {
    if (!preview || importingRef.current || preview.entries.length === 0) return;
    importingRef.current = true;
    setPhase("importing");
    setProgress(0);
    setStep("");

    try {
      let entries = preview.entries;
      let failedMeta = 0;

      if (fetchMeta) {
        const deadline = Date.now() + META_TOTAL_DEADLINE_MS;
        const first = await fetchMetaFor(entries, deadline, [0, 45]);
        const retryUrls = new Set(first.failed);
        const meta = first.meta;
        let stillFailed = first.failed;

        if (stillFailed.length > 0) {
          setStep(`重试 ${stillFailed.length} 条`);
          const retry = await fetchMetaFor(
            entries.filter((entry) => retryUrls.has(entry.url)),
            deadline,
            [45, 55],
          );
          for (const [url, value] of retry.meta) meta.set(url, value);
          stillFailed = retry.failed;
        }

        failedMeta = stillFailed.length;
        entries = entries.map((entry) => {
          const item = meta.get(entry.url);
          return item
            ? {
                ...entry,
                title: item.title || entry.title,
                summary: item.summary,
                siteName: item.siteName,
                faviconUrl: item.faviconUrl,
                coverUrl: item.coverUrl,
              }
            : entry;
        });
        if (failedMeta > 0) {
          toast.warning(
            `${failedMeta} 条未能读取页面信息，已按原标题导入，可稍后逐条补全`,
          );
        }
      }

      const total: Summary = {
        created: 0,
        skipped: skippedTotal,
        foldersCreated: 0,
        failedMeta,
      };

      for (let index = 0; index < entries.length; index += IMPORT_CHUNK_SIZE) {
        setStep(`写入收藏 ${Math.min(index + IMPORT_CHUNK_SIZE, entries.length)}/${entries.length}`);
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
          55 +
            Math.round(
              (Math.min(index + IMPORT_CHUNK_SIZE, entries.length) / entries.length) * 45,
            ),
        );
      }

      setProgress(100);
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

  return (
    <Modal
      labelledBy={titleId}
      className="fixed inset-0 z-[70] flex items-end justify-center bg-ink/25 backdrop-blur-[2px] sm:items-center sm:px-4"
    >
      <div
        className="max-h-[92vh] w-full max-w-[33rem] overflow-y-auto rounded-t-card border border-border bg-surface p-5 shadow-float sm:rounded-card"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id={titleId} className="text-[16px] font-semibold tracking-[-0.015em]">
              导入浏览器书签
            </h2>
            <p className="mt-1 text-[12px] leading-relaxed text-muted">
              读取本机 Chrome / Edge 书签，或导入导出的 HTML / JSON 文件，保留文件夹层级。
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
              文件夹按浏览器层级创建，重复网址与无效链接已跳过。
              {summary.failedMeta > 0
                ? `其中 ${summary.failedMeta} 条未读取到页面信息，只保留了标题，可在列表中逐条补全。`
                : "已为可访问的条目补全标题、摘要与图标。"}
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
                <p className="mt-0.5 font-mono text-[10.5px] text-muted">
                  {formatBytes(fileSize)}
                </p>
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
            {existing > 0 && (
              <p className="mt-2 text-[11px] text-muted">
                其中 {existing} 条已存在于当前收藏，已自动剔除。
              </p>
            )}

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

            <label className="mt-3 flex cursor-pointer items-start gap-2 rounded-control border border-border bg-bg/40 px-3 py-2.5">
              <input
                type="checkbox"
                checked={fetchMeta}
                disabled={phase === "importing"}
                onChange={(event) => setFetchMeta(event.target.checked)}
                className="mt-0.5 size-3.5 accent-[var(--ink)]"
              />
              <span className="min-w-0">
                <span className="block text-[12px] font-medium">读取页面信息</span>
                <span className="mt-0.5 block text-[11px] leading-relaxed text-muted">
                  批量抓取标题、摘要与图标；失败会自动重试一次，仍失败的按原标题导入。条数多时会稍慢。
                </span>
              </span>
            </label>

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
                <p className="mt-1.5 flex justify-between font-mono text-[10.5px] text-muted">
                  <span className="truncate">{step}</span>
                  <span className="tabular-nums">{progress}%</span>
                </p>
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
                disabled={phase === "importing" || importable === 0}
                className="h-8 rounded-control bg-ink px-3 text-[12.5px] font-medium text-bg transition-opacity disabled:opacity-50"
              >
                {phase === "importing" ? "导入中" : `导入 ${importable} 条`}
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

            {sources.length > 0 && (
              <div
                role="tablist"
                aria-label="书签来源"
                className="mb-3 inline-flex items-center gap-0.5 rounded-control border border-border bg-bg/40 p-0.5"
              >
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
                    className={cn(
                      "h-7 rounded-[6px] px-2.5 text-[11.5px] transition-colors",
                      tab === key
                        ? "bg-surface font-medium text-ink shadow-card"
                        : "text-muted hover:text-ink",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {tab === "local" && sources.length > 0 ? (
              <div className="space-y-1.5">
                {sources.map((source) => (
                  <button
                    key={source.id}
                    type="button"
                    disabled={reading}
                    onClick={() => void handleLocal(source)}
                    className="flex w-full items-center gap-2.5 rounded-control border border-border bg-bg/30 px-3 py-2.5 text-left transition-colors hover:border-ink/25 hover:bg-subtle/40 disabled:opacity-60"
                  >
                    <span className="grid size-8 shrink-0 place-items-center rounded-[7px] bg-subtle text-muted">
                      <FolderIcon size={14} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[12.5px] font-medium">{source.browser}</span>
                      <span className="mt-0.5 block font-mono text-[10.5px] text-muted">
                        {source.profile}
                      </span>
                    </span>
                    <span className="shrink-0 text-[11px] text-muted">读取</span>
                  </button>
                ))}
                <p className="pt-1 text-[11px] leading-relaxed text-muted">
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
                  Chromium 的 Bookmarks 文件没有扩展名，也可以直接选择。文件只在当前浏览器解析，确认前不会上传或写入数据库。
                </p>
              </>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
