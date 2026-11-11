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

type Phase = "idle" | "preview" | "meta" | "confirm" | "writing" | "done";

type Meta = {
  title: string;
  summary: string | null;
  siteName: string | null;
  faviconUrl: string | null;
  coverUrl: string | null;
};

type ImportEntryWithMeta = ImportEntry & Partial<Meta>;

type Summary = {
  created: number;
  skipped: number;
  foldersCreated: number;
  failedMeta: number;
  written: number;
  stopped: boolean;
};

type Source = { id: string; browser: string; profile: string };

type MetaProgress = {
  completed: number;
  total: number;
  batchesDone: number;
  batchesTotal: number;
};

const META_BATCH_SIZE = 25;
const META_BATCH_CONCURRENCY = 2;
const META_TOTAL_DEADLINE_MS = 60_000;
const META_RETRY_DEADLINE_MS = 45_000;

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
  const cancelledRef = useRef(false);
  const writingRef = useRef(false);
  const metaRunRef = useRef(0);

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
  const [metaByUrl, setMetaByUrl] = useState<Map<string, Meta>>(new Map());
  const [failedUrls, setFailedUrls] = useState<string[]>([]);
  const [metaProgress, setMetaProgress] = useState<MetaProgress | null>(null);
  const [retryProgress, setRetryProgress] = useState<MetaProgress | null>(null);
  const [retried, setRetried] = useState(false);
  const [writingDone, setWritingDone] = useState(0);
  const [writingTotal, setWritingTotal] = useState(0);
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
      if (event.key === "Escape" && phase !== "writing") {
        cancelledRef.current = true;
        metaRunRef.current += 1;
        onClose();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, onClose]);

  const importable = preview?.entries.length ?? 0;
  const skippedTotal = useMemo(
    () => (preview ? preview.duplicates + preview.invalid + existing : 0),
    [preview, existing],
  );

  const importEntries = useMemo<ImportEntryWithMeta[]>(() => {
    if (!preview) return [];
    return preview.entries.map((entry) => {
      const meta = metaByUrl.get(entry.url);
      return meta ? { ...entry, ...meta, title: meta.title || entry.title } : entry;
    });
  }, [preview, metaByUrl]);

  const failedEntries = useMemo(() => {
    if (!preview) return [];
    const failed = new Set(failedUrls);
    return preview.entries.filter((entry) => failed.has(entry.url));
  }, [preview, failedUrls]);

  function closeDialog() {
    cancelledRef.current = true;
    metaRunRef.current += 1;
    onClose();
  }

  function reset() {
    if (phase === "writing") return;
    cancelledRef.current = false;
    metaRunRef.current += 1;
    setPhase("idle");
    setFileName("");
    setFileSize(0);
    setPreview(null);
    setExisting(0);
    setMetaByUrl(new Map());
    setFailedUrls([]);
    setMetaProgress(null);
    setRetryProgress(null);
    setRetried(false);
    setWritingDone(0);
    setWritingTotal(0);
    setSummary(null);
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
      setMetaByUrl(new Map());
      setFailedUrls([]);
      setMetaProgress(null);
      setRetryProgress(null);
      setRetried(false);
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
    runId: number,
    onBatch: (progress: MetaProgress) => void,
  ): Promise<{ meta: Map<string, Meta>; failed: string[] } | null> {
    const chunks: ImportEntry[][] = [];
    for (let index = 0; index < entries.length; index += META_BATCH_SIZE) {
      chunks.push(entries.slice(index, index + META_BATCH_SIZE));
    }

    const meta = new Map<string, Meta>();
    const failed: string[] = [];
    let cursor = 0;
    let completed = 0;
    let batchesDone = 0;

    async function worker() {
      while (cursor < chunks.length) {
        if (metaRunRef.current !== runId || Date.now() >= deadline) return;
        const chunk = chunks[cursor++];
        const result = await fetchImportMetaAction(
          chunk.map((entry) => ({ url: entry.url, title: entry.title })),
        );
        if (metaRunRef.current !== runId) return;

        if (!result.ok) {
          failed.push(...chunk.map((entry) => entry.url));
        } else {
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
        }

        completed += chunk.length;
        batchesDone += 1;
        onBatch({
          completed,
          total: entries.length,
          batchesDone,
          batchesTotal: chunks.length,
        });
      }
    }

    await Promise.all(
      Array.from(
        { length: Math.min(META_BATCH_CONCURRENCY, chunks.length) },
        () => worker(),
      ),
    );
    if (metaRunRef.current !== runId || cancelledRef.current) return null;

    for (let index = cursor; index < chunks.length; index += 1) {
      failed.push(...chunks[index].map((entry) => entry.url));
    }
    return { meta, failed };
  }

  async function handleFetchMeta() {
    if (!preview || phase === "meta" || preview.entries.length === 0) return;
    cancelledRef.current = false;
    const runId = ++metaRunRef.current;
    setPhase("meta");
    setMetaByUrl(new Map());
    setFailedUrls([]);
    setRetried(false);
    setSummary(null);
    setStep("");
    setMetaProgress({
      completed: 0,
      total: preview.entries.length,
      batchesDone: 0,
      batchesTotal: Math.ceil(preview.entries.length / META_BATCH_SIZE),
    });

    let result: Awaited<ReturnType<typeof fetchMetaFor>>;
    try {
      result = await fetchMetaFor(
        preview.entries,
        Date.now() + META_TOTAL_DEADLINE_MS,
        runId,
        (progress) => {
          if (metaRunRef.current === runId) setMetaProgress(progress);
        },
      );
    } catch (error) {
      console.error("[bookmark metadata]", error);
      if (metaRunRef.current === runId) {
        setPhase("preview");
        setMetaProgress(null);
        toast.error("获取页面信息失败，请重试，或关闭该选项后直接导入");
      }
      return;
    }
    if (!result || metaRunRef.current !== runId) return;

    setMetaByUrl(result.meta);
    setFailedUrls(result.failed);
    setPhase("confirm");
  }

  async function handleRetry() {
    if (!preview || failedUrls.length === 0 || phase !== "confirm") return;
    cancelledRef.current = false;
    const runId = ++metaRunRef.current;
    setRetried(true);
    setRetryProgress({
      completed: 0,
      total: failedUrls.length,
      batchesDone: 0,
      batchesTotal: Math.ceil(failedUrls.length / META_BATCH_SIZE),
    });

    const failed = new Set(failedUrls);
    const entries = preview.entries.filter((entry) => failed.has(entry.url));
    let result: Awaited<ReturnType<typeof fetchMetaFor>>;
    try {
      result = await fetchMetaFor(
        entries,
        Date.now() + META_RETRY_DEADLINE_MS,
        runId,
        (progress) => {
          if (metaRunRef.current === runId) setRetryProgress(progress);
        },
      );
    } catch (error) {
      console.error("[bookmark metadata retry]", error);
      if (metaRunRef.current === runId) {
        setRetryProgress(null);
        toast.error("重试失败，请稍后再试或直接确认导入");
      }
      return;
    }
    if (!result || metaRunRef.current !== runId) return;

    setMetaByUrl((current) => {
      const next = new Map(current);
      for (const [url, value] of result.meta) next.set(url, value);
      return next;
    });
    setFailedUrls(result.failed);
    setRetryProgress(null);
  }

  function cancelMeta() {
    cancelledRef.current = true;
    metaRunRef.current += 1;
    setPhase("preview");
    setMetaProgress(null);
    setStep("");
  }

  async function startWriting(
    entries: ImportEntryWithMeta[] = importEntries,
    failedMeta = failedUrls.length,
  ) {
    if (!preview || entries.length === 0 || writingRef.current) return;
    writingRef.current = true;
    cancelledRef.current = false;
    setPhase("writing");
    setWritingDone(0);
    setWritingTotal(entries.length);
    setStep(`准备写入 ${entries.length} 条`);
    setSummary(null);

    const total: Summary = {
      created: 0,
      skipped: skippedTotal,
      foldersCreated: 0,
      failedMeta,
      written: 0,
      stopped: false,
    };
    let written = 0;

    try {
      for (let index = 0; index < entries.length; index += IMPORT_CHUNK_SIZE) {
        if (cancelledRef.current) break;
        const end = Math.min(index + IMPORT_CHUNK_SIZE, entries.length);
        setStep(`正在写入 ${end}/${entries.length} 条`);
        const result = await importBookmarksAction(entries.slice(index, end));
        if (!result.ok) {
          total.stopped = true;
          setSummary(total);
          setPhase("done");
          toast.error(`导入中断，已写入 ${written} 条；可重新导入剩余条目`);
          router.refresh();
          return;
        }
        total.created += result.created;
        total.skipped += result.skipped;
        total.foldersCreated += result.foldersCreated;
        written += end - index;
        total.written = written;
        setWritingDone(written);
      }

      total.stopped = cancelledRef.current && written < entries.length;
      setSummary(total);
      setPhase("done");
      router.refresh();
    } catch (error) {
      console.error("[bookmark import]", error);
      total.stopped = true;
      setSummary(total);
      setPhase("done");
      toast.error(`导入中断，已写入 ${written} 条；可重新导入剩余条目`);
      router.refresh();
    } finally {
      writingRef.current = false;
    }
  }

  function handlePrimary() {
    if (!preview) return;
    if (!fetchMeta) {
      void startWriting(preview.entries, 0);
      return;
    }
    void handleFetchMeta();
  }

  const closeDisabled = phase === "writing";
  const filePanel = (phase === "preview" || phase === "meta") && preview;
  const confirmPanel = phase === "confirm" && preview;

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
            onClick={closeDialog}
            disabled={closeDisabled}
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
              {summary.stopped ? "导入已停止" : "导入完成"}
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
              {summary.stopped
                ? `已处理 ${summary.written} 条，未写入的条目不会丢失；重新导入同一文件即可继续。`
                : "文件夹按浏览器层级创建，重复网址与无效链接已跳过。"}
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
                onClick={closeDialog}
                className="h-8 rounded-control bg-ink px-3 text-[12.5px] font-medium text-bg"
              >
                完成
              </button>
            </div>
          </div>
        ) : confirmPanel ? (
          <div className="mt-5">
            <div className="rounded-control border border-border bg-bg/40 px-3 py-2.5">
              <p className="text-[12.5px] font-medium">页面信息读取完成</p>
              <p className="mt-0.5 text-[11px] text-muted">
                成功 {preview.entries.length - failedUrls.length} 条
                {failedUrls.length > 0 ? `，失败 ${failedUrls.length} 条` : ""}
              </p>
            </div>

            {failedUrls.length > 0 && (
              <div className="mt-3 rounded-control border border-border">
                <div className="border-b border-border px-3 py-2 text-[11.5px] font-medium">
                  未获取到页面信息
                </div>
                <div className="max-h-36 overflow-y-auto">
                  {failedEntries.slice(0, 5).map((entry) => (
                    <div
                      key={entry.url}
                      className="border-b border-border px-3 py-2 last:border-b-0"
                    >
                      <p className="truncate text-[11.5px]">{entry.title}</p>
                      <p className="mt-0.5 truncate font-mono text-[10px] text-muted">
                        {entry.url}
                      </p>
                    </div>
                  ))}
                </div>
                {failedEntries.length > 5 && (
                  <p className="border-t border-border px-3 py-1.5 text-[10.5px] text-muted">
                    另有 {failedEntries.length - 5} 条
                  </p>
                )}
              </div>
            )}

            {failedUrls.length > 0 && (
              <p className="mt-2 text-[11px] leading-relaxed text-muted">
                {retried
                  ? "重试后仍有部分链接无法读取。你可以先按标题和链接导入，再在列表中编辑补全摘要与封面；也可以稍后再次重试。"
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
                <p className="mt-1.5 font-mono text-[10.5px] text-muted">
                  正在重试 {retryProgress.completed}/{retryProgress.total} 条
                </p>
              </div>
            )}

            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setPhase("preview");
                  setRetryProgress(null);
                }}
                disabled={Boolean(retryProgress)}
                className="h-8 rounded-control border border-border px-3 text-[12.5px] text-muted transition-colors hover:text-ink disabled:opacity-50"
              >
                返回预览
              </button>
              {failedUrls.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleRetry()}
                  disabled={Boolean(retryProgress)}
                  className="h-8 rounded-control border border-border px-3 text-[12.5px] text-ink transition-colors hover:bg-subtle disabled:opacity-50"
                >
                  {retryProgress ? "重试中" : retried ? "再次重试" : "重试失败项"}
                </button>
              )}
              <button
                type="button"
                onClick={() => void startWriting()}
                disabled={Boolean(retryProgress)}
                className="h-8 rounded-control bg-ink px-3 text-[12.5px] font-medium text-bg transition-opacity disabled:opacity-50"
              >
                确认导入 {preview.entries.length} 条
              </button>
            </div>
          </div>
        ) : filePanel ? (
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
                disabled={phase === "meta"}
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

            {phase === "preview" && (
              <label className="mt-3 flex cursor-pointer items-start gap-2 rounded-control border border-border bg-bg/40 px-3 py-2.5">
                <input
                  type="checkbox"
                  checked={fetchMeta}
                  onChange={(event) => setFetchMeta(event.target.checked)}
                  className="mt-0.5 size-3.5 accent-[var(--ink)]"
                />
                <span className="min-w-0">
                  <span className="block text-[12px] font-medium">读取页面信息</span>
                  <span className="mt-0.5 block text-[11px] leading-relaxed text-muted">
                    批量抓取标题、摘要与图标。抓取完成后可以先检查结果，再决定是否导入。
                  </span>
                </span>
              </label>
            )}

            {phase === "preview" && (
              <p className="mt-3 text-[11px] leading-relaxed text-muted">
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
                <p className="mt-1.5 flex justify-between gap-3 font-mono text-[10.5px] text-muted">
                  <span>
                    已完成 {metaProgress.completed}/{metaProgress.total} 条 · 批次{" "}
                    {metaProgress.batchesDone}/{metaProgress.batchesTotal}
                  </span>
                  <span className="tabular-nums">
                    {Math.round((metaProgress.completed / metaProgress.total) * 100)}%
                  </span>
                </p>
                <p className="mt-1 text-[11px] text-muted">
                  正在获取页面信息，还没有写入数据库。可以随时取消。
                </p>
              </div>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={phase === "meta" ? cancelMeta : closeDialog}
                className="h-8 rounded-control border border-border px-3 text-[12.5px] text-muted transition-colors hover:text-ink"
              >
                {phase === "meta" ? "取消获取" : "取消"}
              </button>
              {phase === "preview" ? (
                <button
                  type="button"
                  onClick={handlePrimary}
                  disabled={importable === 0}
                  className="h-8 rounded-control bg-ink px-3 text-[12.5px] font-medium text-bg transition-opacity disabled:opacity-50"
                >
                  {fetchMeta ? `获取 ${importable} 条页面信息` : `导入 ${importable} 条`}
                </button>
              ) : (
                <span className="inline-flex h-8 items-center px-1 font-mono text-[11px] text-muted">
                  获取中…
                </span>
              )}
            </div>
          </div>
        ) : phase === "writing" ? (
          <div className="mt-5">
            <div className="rounded-control border border-border bg-bg/40 px-3 py-2.5">
              <p className="text-[12.5px] font-medium">正在写入收藏</p>
              <p className="mt-0.5 text-[11px] text-muted">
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
              <p className="mt-1.5 flex justify-between gap-3 font-mono text-[10.5px] text-muted">
                <span>{step}</span>
                <span className="tabular-nums">
                  {writingDone}/{writingTotal}
                </span>
              </p>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  cancelledRef.current = true;
                  setStep("正在停止…");
                }}
                className="h-8 rounded-control border border-border px-3 text-[12.5px] text-muted transition-colors hover:text-ink"
              >
                停止导入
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
