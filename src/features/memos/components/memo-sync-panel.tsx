"use client";

import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { CloudIcon } from "@/components/icons";
import { notifyFailure } from "@/lib/action-feedback";
import { readLocalMemoQueue, type LocalMemoRecord } from "../local-outbox";

/**
 * 顶部栏右侧的同步状态点（随记步骤 2）：静止 = 已全部同步，呼吸 = 本机有待同步记录，
 * 陶土色 = 同步失败、已暂停或本机存储异常。点开浮层可立即同步、导出本机备份或重新登录。
 * 待同步记录本身显示在正文顶部「仅保存在此设备」分组里。
 */
export function MemoSyncStatus({ userId, records, damagedCount = 0, ready, error, paused, syncingId, onRetry }: {
  userId: string; records: LocalMemoRecord[]; damagedCount?: number; ready: boolean; error: string | null;
  paused: boolean; syncingId: string | null; onRetry: (id?: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const hasBackup = records.length + damagedCount > 0;
  const failed = Boolean(error) || paused || records.some((row) => row.error);
  const tone = failed ? "failed" : !ready || syncingId !== null || records.length > 0 ? "busy" : "idle";
  const summary = !ready ? "正在读取本机记录…" : error ? "本机存储需要检查"
    : records.length ? `${records.length} 条仅保存在此设备${paused ? "，同步已暂停" : "，将自动同步"}` : "已全部同步云端";

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  // 操作按钮可能在提交后立即禁用或移除。先把焦点留在同步区，Esc 仍可关闭浮层。
  function retry() {
    triggerRef.current?.focus({ preventScroll: true });
    onRetry();
  }

  async function backup() {
    triggerRef.current?.focus({ preventScroll: true });
    setExporting(true);
    try {
      const { records, damagedRecords, unverified } = await readLocalMemoQueue(userId);
      if (unverified) notifyFailure({ message: "部分记录无法确认所属账号，未计入备份。" });
      if (records.length + damagedRecords.length === 0) {
        if (!unverified) toast.info("当前没有可导出的本机记录");
        return;
      }
      const content = {
        version: 1,
        type: "memos-local-outbox",
        exportedAt: new Date().toISOString(),
        records: records.map((row) => row.memo),
        damagedRecords: damagedRecords.length ? damagedRecords : undefined,
      };
      const blob = new Blob([JSON.stringify(content, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `memos-local-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { notifyFailure({ message: "本机备份暂时无法导出，请勿清理网站数据，稍后重试" }); }
    finally { setExporting(false); }
  }

  return (
    <div
      ref={rootRef}
      className="memo-sync"
      data-tone={tone}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus({ preventScroll: true });
      }}
      onBlur={(event) => {
        const next = event.relatedTarget as Node | null;
        if (open && next && !rootRef.current?.contains(next)) setOpen(false);
      }}
    >
      <span className="sr-only" role="status">{summary}</span>
      <button
        ref={triggerRef}
        type="button"
        className="icon-button memo-sync-trigger"
        aria-label={`同步状态：${summary}`}
        title={summary}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="memo-sync-cloud" aria-hidden>
          <CloudIcon />
          <span className="memo-sync-dot" />
        </span>
        {records.length > 0 && <span className="memo-sync-count" aria-hidden>{records.length}</span>}
      </button>
      {open && (
        <div id={panelId} role="group" aria-label="本机与云端同步" className="memo-sync-popover">
          <p className="memo-sync-popover-title">{summary}</p>
          {error && (
            <p role="alert" className="text-accent">
              {error} <button type="button" className="underline" onClick={retry}>重新检查</button>
            </p>
          )}
          {records.length > 0 && (
            <p className="memo-sync-note">待同步记录显示在正文顶部，不受筛选影响；同步前暂不可编辑、删除、置顶或完成。清除网站数据会丢失未同步内容。</p>
          )}
          {paused && <p className="memo-sync-note">请重新登录原账号后同步，或先导出本机备份。</p>}
          {ready && !error && records.length === 0 && (
            <p className="memo-sync-note">新记录先存进本机，再自动上传云端。</p>
          )}
          {(hasBackup || paused) && (
            <div className="memo-sync-actions">
              {records.length > 0 && !paused && (
                <button type="button" className="btn btn-secondary btn-sm" disabled={syncingId !== null} onClick={retry}>立即同步</button>
              )}
              {hasBackup && (
                <button type="button" className="btn btn-secondary btn-sm" disabled={exporting} onClick={() => void backup()}>导出本机备份</button>
              )}
              {paused && <a className="btn btn-secondary btn-sm" href="/login?next=%2Fmemos">重新登录</a>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
