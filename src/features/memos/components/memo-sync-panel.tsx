"use client";

import { useState } from "react";
import { notifyFailure } from "@/lib/action-feedback";
import { listLocalMemos, type LocalMemoRecord } from "../local-outbox";
import { MemoItem } from "./memo-item";

export function MemoSyncPanel({ userId, records, ready, error, paused, syncingId, onRetry }: {
  userId: string; records: LocalMemoRecord[]; ready: boolean; error: string | null;
  paused: boolean; syncingId: string | null; onRetry: (id?: string) => void;
}) {
  const [exporting, setExporting] = useState(false);
  async function backup() {
    setExporting(true);
    try {
      const current = await listLocalMemos(userId);
      const blob = new Blob([JSON.stringify({ version: 1, type: "memos-local-outbox", exportedAt: new Date().toISOString(),
        records: current.map((row) => row.memo) }, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `memos-local-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { notifyFailure({ message: "本机备份暂时无法导出，请勿清理网站数据，稍后重试" }); }
    finally { setExporting(false); }
  }

  return <section className="memo-sync-panel" aria-label="本机与云端同步">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-[13px] text-muted" role="status">
        {!ready ? "正在读取本机记录…" : error ? "本机存储需要检查" : records.length ? `${records.length} 条仅保存在此设备${paused ? "，同步已暂停" : "，将自动同步"}` : "已全部同步云端"}
      </p>
      {records.length > 0 && <button type="button" className="btn btn-secondary btn-sm" disabled={exporting} onClick={() => void backup()}>导出本机备份</button>}
    </div>
    {error && <div role="alert" className="mt-3 text-[13px] text-accent">{error} <button type="button" className="underline" onClick={() => onRetry()}>重新检查</button></div>}
    {records.length > 0 && <>
      <p className="my-3 text-[12px] leading-relaxed text-muted">本机记录不受下方筛选影响，同步后进入云端列表；同步前暂不可编辑、删除、置顶或完成。清除网站数据会丢失未同步内容。</p>
      {paused && <p className="mb-3 text-[13px] text-muted">请重新登录原账号后同步，或导出本机备份。<a className="ml-2 underline" href="/login?next=%2Fmemos">重新登录</a></p>}
      <div className="memo-list">
        {[...records].reverse().map((row) => <MemoItem key={row.memo.id} memo={row.memo}
          syncState={syncingId === row.memo.id ? "syncing" : row.error ? "failed" : "pending"}
          syncError={row.error} onRetry={() => onRetry(row.memo.id)}
          onStatus={() => {}} onEdit={() => {}} onDelete={() => {}} onPin={() => {}} onTag={() => {}} />)}
      </div>
    </>}
  </section>;
}
