"use client";

import { isSessionReset, resetEvent } from "@/lib/session-reset";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Memo } from "@/server/db/memos";
import { notifyFailure } from "@/lib/action-feedback";
import { DEMO_READONLY_MESSAGE } from "@/lib/demo";
import { syncMemoAction, type ActionResult } from "../actions";
import { addLocalMemo, readLocalMemoQueue, recordSyncFailure, removeLocalMemo, OUTBOX_CHANGE, OUTBOX_STORAGE_KEY,
  type LocalMemoInput, type LocalMemoRecord } from "../local-outbox";

const STORAGE_ERROR = "本机记录暂时无法读写，请保留当前输入，勿清理网站数据，恢复后重试";
const UPLOAD_TIMEOUT = 15000;
const MAX_RETRY_MS = 60000;
export const syncRetryDelay = (attempts: number) => Math.min(MAX_RETRY_MS, 2000 * 2 ** Math.min(attempts - 1, 5));

function remainingDelay(nextAttemptAt: number) {
  // A persisted deadline outside the retry window can follow a device clock correction.
  const delay = nextAttemptAt - Date.now();
  return delay > MAX_RETRY_MS ? 0 : Math.max(0, delay);
}

export function useMemoOutbox(
  userId: string,
  onSynced: (memo: Memo) => void,
  options?: { readOnly?: boolean },
) {
  const readOnly = Boolean(options?.readOnly);
  const [records, setRecords] = useState<LocalMemoRecord[]>([]);
  const [damagedCount, setDamagedCount] = useState(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const onSyncedRef = useRef(onSynced);
  onSyncedRef.current = onSynced;
  const controllerRef = useRef<{ userId: string; active: () => boolean;
    wake: (id?: string) => void; resume: () => void } | null>(null);

  useEffect(() => {
    if (readOnly) {
      controllerRef.current = null;
      setRecords([]);
      setDamagedCount(0);
      setReady(true);
      setError(null);
      setPaused(false);
      setSyncingId(null);
      return;
    }
    let alive = true;
    let stopped = false;
    let running = false;
    let again = false;
    let authPaused = false;
    let readId = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let uploadTimer: ReturnType<typeof setTimeout> | undefined;
    const forced = new Set<string>();
    const active = () => alive && !stopped;
    setRecords([]);
    setDamagedCount(0);
    setReady(false);
    setError(null);
    setPaused(false);
    setSyncingId(null);

    async function refresh() {
      const requestId = ++readId;
      const { records, damagedRecords, unverified } = await readLocalMemoQueue(userId);
      if (active() && requestId === readId) {
        const warnings = [];
        if (damagedRecords.length) {
          warnings.push(`${damagedRecords.length} 条本机记录格式异常，已保留原件，无法自动同步。请导出本机备份以保留可读字段，勿清理网站数据。`);
        }
        if (unverified) warnings.push("部分记录无法确认所属账号，未上传，也不会导出。");
        setRecords(records);
        setDamagedCount(damagedRecords.length);
        setReady(true);
        setError(warnings.join("") || null);
      }
      return records;
    }

    async function run() {
      if (!active() || authPaused) return;
      if (running) { again = true; return; }
      running = true;
      clearTimeout(timer);
      let remaining: LocalMemoRecord[] = [];
      try {
        const rows = await refresh();
        remaining = rows;
        for (const row of rows) {
          if (!active() || authPaused || navigator.onLine === false) break;
          if (remainingDelay(row.nextAttemptAt) > 0 && !forced.has(row.memo.id)) continue;
          forced.delete(row.memo.id);
          setSyncingId(row.memo.id);
          let result: Awaited<ReturnType<typeof syncMemoAction>>;
          try {
            result = await Promise.race([
              syncMemoAction({ clientId: row.memo.id, expectedUserId: userId, createdAt: row.memo.createdAt,
                title: row.memo.title, body: row.memo.body, tags: row.memo.tags, status: row.memo.status, sourceUrl: row.memo.sourceUrl }),
              new Promise<never>((_, reject) => { uploadTimer = setTimeout(() => reject(new Error("UPLOAD_TIMEOUT")), UPLOAD_TIMEOUT); }),
            ]);
          } catch {
            result = { ok: false, code: "UNKNOWN", message: "网络连接中断或同步超时，本机记录已保留，请重新同步" };
          } finally { clearTimeout(uploadTimer); }
          if (!active()) return;
          if (result.ok && result.memo.userId === userId) {
            await removeLocalMemo(userId, row.memo.id);
            if (!active()) return;
            onSyncedRef.current(result.memo);
          } else {
            const failure = result.ok
              ? { message: "账号已切换，请重新登录原账号后同步", code: "UNAUTHENTICATED" }
              : result;
            const attempts = row.attempts + 1;
            await recordSyncFailure(userId, row.memo.id, failure.message, failure.code, attempts, Date.now() + syncRetryDelay(attempts));
            if (!active()) return;
            if (failure.code === "UNAUTHENTICATED") {
              authPaused = true;
              setPaused(true);
              notifyFailure(failure);
            }
          }
          if (active()) { setSyncingId(null); remaining = await refresh(); }
        }
      } catch {
        if (active()) { setError(STORAGE_ERROR); setReady(true); }
      } finally {
        running = false;
        if (active()) {
          setSyncingId(null);
          if (again && !authPaused) { again = false; timer = setTimeout(() => void run(), 0); }
          else if (!authPaused && navigator.onLine !== false && remaining.length) {
            const wait = remaining.reduce((ms, row) => Math.min(ms, remainingDelay(row.nextAttemptAt)), MAX_RETRY_MS);
            timer = setTimeout(() => void run(), Math.max(1000, wait));
          }
        }
      }
    }

    function wake(id?: string) {
      if (!active()) return;
      if (id) { forced.add(id); authPaused = false; setPaused(false); }
      void run();
    }
    function resume() {
      if (document.visibilityState === "hidden" || authPaused) return;
      void refresh().then((rows) => { if (active()) { rows.forEach((row) => forced.add(row.memo.id)); wake(); } })
        .catch(() => { if (active()) setError(STORAGE_ERROR); });
    }
    function stop() {
      stopped = true;
      readId += 1;
      clearTimeout(timer);
      clearTimeout(uploadTimer);
      setRecords([]);
      setDamagedCount(0);
      setError(null);
      setSyncingId(null);
      setPaused(true);
    }
    function onStorage(event: StorageEvent) {
      if (isSessionReset(event, userId)) stop();
      else if (event.key === OUTBOX_STORAGE_KEY) wake();
    }
    const onChange = () => wake();
    controllerRef.current = { userId, active, wake, resume };
    window.addEventListener(OUTBOX_CHANGE, onChange);
    window.addEventListener("online", resume);
    window.addEventListener("focus", resume);
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("storage", onStorage);
    window.addEventListener(resetEvent, stop);
    void run();
    return () => {
      alive = false;
      clearTimeout(timer);
      clearTimeout(uploadTimer);
      window.removeEventListener(OUTBOX_CHANGE, onChange);
      window.removeEventListener("online", resume);
      window.removeEventListener("focus", resume);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(resetEvent, stop);
    };
  }, [userId, readOnly]);

  const enqueue = useCallback(async (input: LocalMemoInput): Promise<ActionResult<{ memo: Memo }>> => {
    if (readOnly) {
      return { ok: false, code: "DEMO_READ_ONLY", message: DEMO_READONLY_MESSAGE };
    }
    const controller = controllerRef.current;
    if (!controller?.active() || controller.userId !== userId) return { ok: false, message: "账号状态已变化，请刷新页面后重试" };
    try {
      const memo = await addLocalMemo(userId, input);
      if (!controller.active()) return { ok: false, message: "记录已保存在原账号本机队列，请重新登录原账号后查看" };
      setRecords((current) => current.some((row) => row.memo.id === memo.id) ? current
        : [...current, { memo, attempts: 0, nextAttemptAt: 0, error: null }]);
      controller.wake();
      return { ok: true, memo };
    } catch { return { ok: false, message: STORAGE_ERROR }; }
  }, [userId, readOnly]);

  const retry = useCallback((id?: string) => {
    if (readOnly) return;
    const controller = controllerRef.current;
    if (!controller?.active()) return;
    if (navigator.onLine === false && (id || records.length)) {
      notifyFailure({ message: "当前处于离线状态，请联网后重新同步" });
    }
    if (id) controller.wake(id);
    else controller.resume();
  }, [readOnly, records.length]);
  return { records: records.filter((row) => row.memo.userId === userId), damagedCount, ready, error, paused, syncingId, enqueue, retry };
}
