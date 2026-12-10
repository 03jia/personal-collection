"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { notifyFailure } from "@/lib/action-feedback";
import {
  IMPORT_CHUNK_SIZE,
  type ImportEntry,
  type ImportPreview,
} from "../bookmark-import";
import {
  META_BATCH_SIZE,
  fetchMetaFor,
  type Meta,
  type MetaProgress,
} from "../bookmark-import-meta";
import { useBookmarkImportFile, type Source } from "../bookmark-import-parse";
import { importBookmarksAction, listLocalBookmarkSourcesAction } from "../actions";
import { clearCollectionCache } from "@/features/collection/components/collection-cache";
import { BookmarkImportProgressStep } from "./bookmark-import-progress-step";
import type { Summary } from "./bookmark-import-progress-step";
import { BookmarkImportSelectStep } from "./bookmark-import-select-step";
import { BookmarkImportShell } from "./bookmark-import-shell";

type Phase = "idle" | "preview" | "meta" | "confirm" | "writing" | "done";

type ImportEntryWithMeta = ImportEntry & Partial<Meta>;

const META_TOTAL_DEADLINE_MS = 60_000;
const META_RETRY_DEADLINE_MS = 45_000;

export function BookmarkImportDialog({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported?: () => void;
}) {
  const router = useRouter();
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelledRef = useRef(false);
  const writingRef = useRef(false);
  const metaRunRef = useRef(0);

  const [tab, setTab] = useState<"file" | "local">("file");
  const [sources, setSources] = useState<Source[]>([]);
  const [dragging, setDragging] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [fileName, setFileName] = useState("");
  const [fileSize, setFileSize] = useState(0);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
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

  const selectedEntries = useMemo<ImportEntry[]>(
    () => (preview ? preview.entries.filter((entry) => selected.has(entry.url)) : []),
    [preview, selected],
  );

  const importEntries = useMemo<ImportEntryWithMeta[]>(
    () =>
      selectedEntries.map((entry) => {
        const meta = metaByUrl.get(entry.url);
        return meta ? { ...entry, ...meta, title: meta.title || entry.title } : entry;
      }),
    [selectedEntries, metaByUrl],
  );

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
    setSelected(new Set());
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

  const { reading, handleFile, handleLocal } = useBookmarkImportFile({
    reset,
    inputRef,
    setFileName,
    setFileSize,
    setExisting,
    setPreview,
    setSelected,
    setPhase,
  });

  async function handleFetchMeta() {
    if (!preview || phase === "meta" || selectedEntries.length === 0) return;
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
      total: selectedEntries.length,
      batchesDone: 0,
      batchesTotal: Math.ceil(selectedEntries.length / META_BATCH_SIZE),
    });

    let result: Awaited<ReturnType<typeof fetchMetaFor>>;
    try {
      result = await fetchMetaFor(
        selectedEntries,
        Date.now() + META_TOTAL_DEADLINE_MS,
        runId,
        metaRunRef,
        cancelledRef,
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
    const entries = selectedEntries.filter((entry) => failed.has(entry.url));
    let result: Awaited<ReturnType<typeof fetchMetaFor>>;
    try {
      result = await fetchMetaFor(
        entries,
        Date.now() + META_RETRY_DEADLINE_MS,
        runId,
        metaRunRef,
        cancelledRef,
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
      skipped: preview.duplicates + preview.invalid + existing,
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
          if (result.code === "UNAUTHENTICATED") {
            notifyFailure(result);
          } else {
            toast.error(`导入中断，已写入 ${written} 条；可重新导入剩余条目`);
          }
          clearCollectionCache();
          onImported?.();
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
      clearCollectionCache();
      onImported?.();
    } catch (error) {
      console.error("[bookmark import]", error);
      total.stopped = true;
      setSummary(total);
      setPhase("done");
      toast.error(`导入中断，已写入 ${written} 条；可重新导入剩余条目`);
      clearCollectionCache();
      router.refresh();
      onImported?.();
    } finally {
      writingRef.current = false;
    }
  }

  function stopWriting() {
    cancelledRef.current = true;
    setStep("正在停止…");
  }

  function backToPreview() {
    setPhase("preview");
    setRetryProgress(null);
  }

  const closeDisabled = phase === "writing";

  return (
    <BookmarkImportShell
      titleId={titleId}
      closeDisabled={closeDisabled}
      onClose={closeDialog}
      onEscape={phase === "writing" ? undefined : closeDialog}
    >
      {phase === "idle" || phase === "preview" || phase === "meta" ? (
        <BookmarkImportSelectStep
          phase={phase}
          tab={tab}
          setTab={setTab}
          sources={sources}
          dragging={dragging}
          setDragging={setDragging}
          reading={reading}
          inputRef={inputRef}
          fileName={fileName}
          fileSize={fileSize}
          preview={preview}
          selected={selected}
          setSelected={setSelected}
          existing={existing}
          fetchMeta={fetchMeta}
          setFetchMeta={setFetchMeta}
          metaProgress={metaProgress}
          selectedEntries={selectedEntries}
          handleFile={handleFile}
          handleLocal={handleLocal}
          handleFetchMeta={handleFetchMeta}
          startWriting={startWriting}
          cancelMeta={cancelMeta}
          closeDialog={closeDialog}
          reset={reset}
        />
      ) : (
        <BookmarkImportProgressStep
          phase={phase}
          summary={summary}
          writingDone={writingDone}
          writingTotal={writingTotal}
          step={step}
          onStop={stopWriting}
          reset={reset}
          closeDialog={closeDialog}
          selectedEntries={selectedEntries}
          failedUrls={failedUrls}
          retried={retried}
          retryProgress={retryProgress}
          handleRetry={handleRetry}
          startWriting={startWriting}
          onBackToPreview={backToPreview}
        />
      )}
    </BookmarkImportShell>
  );
}
