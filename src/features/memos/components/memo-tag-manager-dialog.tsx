"use client";

import { useRef, useState } from "react";
import { CloseIcon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { notifyFailure } from "@/lib/action-feedback";
import type { MemoTagType } from "@/server/db/memos";
import type { ActionResult } from "../actions";
import type { MemoTagSuggestion } from "./memo-tag-picker";

export function MemoTagManagerDialog({ type, tags, onRename, onClose }: {
  type: MemoTagType;
  tags: MemoTagSuggestion[];
  onRename: (from: string, to: string) => Promise<ActionResult<{ updated: number }>>;
  onClose: () => void;
}) {
  const label = type === "note" ? "笔记" : "待办";
  const [editing, setEditing] = useState<{ from: string; value: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  async function saveRename() {
    if (!editing || busyRef.current) return;
    const next = editing.value.trim();
    if (!next) { setError("标签名称不能为空"); return; }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    const result = await onRename(editing.from, next).catch(() => ({
      ok: false as const, message: "标签暂时无法重命名，请保留输入后重试",
    }));
    busyRef.current = false;
    setBusy(false);
    if (!result.ok) { setError(result.message); notifyFailure(result); return; }
    setEditing(null);
    setMessage(result.updated ? `已更新 ${result.updated} 条${label}的标签` : "没有需要更新的记录");
  }

  return (
    <Modal labelledBy="memo-tag-manager-title" className="modal-backdrop" onEscape={busy ? undefined : editing ? () => setEditing(null) : onClose}>
      <div className="modal-panel sheet-in memo-tag-manager max-w-[28rem]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="memo-tag-manager-title" className="modal-title">管理{label}标签</h2>
            <p className="modal-hint">只更新已同步的{label}，重命名为已有标签时合并。{type === "todo" ? "包含待处理与已完成。" : "不会影响同名待办标签。"}</p>
          </div>
          <button type="button" className="icon-button -mr-1 -mt-1" aria-label="关闭" onClick={onClose} disabled={busy}><CloseIcon size={16} /></button>
        </div>
        {tags.length === 0 ? <p className="mt-6 text-[13px] text-muted">还没有{label}标签。在记录时添加标签，同步后即可管理。</p> : (
          <div className="mt-4 max-h-[46vh] overflow-y-auto rounded-xl border border-border">
            {tags.map((item) => editing?.from === item.name ? (
              <form key={item.name} onSubmit={(event) => { event.preventDefault(); void saveRename(); }} className="flex flex-wrap items-center gap-2 border-b border-border/70 bg-subtle/25 px-3 py-2.5 last:border-b-0">
                <input autoFocus className="field min-w-0 flex-1 text-[13px]" maxLength={20}
                  value={editing.value} disabled={busy} aria-label={`把标签 ${item.name} 重命名为`} list="memo-tag-manager-suggestions"
                  onChange={(event) => setEditing({ ...editing, value: event.target.value })} />
                <datalist id="memo-tag-manager-suggestions">{tags.filter((tag) => tag.name !== item.name).map((tag) => <option key={tag.name} value={tag.name} />)}</datalist>
                <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>{busy ? "保存中…" : "保存"}</button>
                <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => { setEditing(null); setError(null); }}>取消</button>
              </form>
            ) : (
              <div key={item.name} className="flex items-center gap-2 border-b border-border/70 px-3 py-2.5 last:border-b-0">
                <span className="chip min-w-0" title={item.name}><span className="truncate">#{item.name}</span><span className="font-mono text-[10px] tabular-nums opacity-55">{item.count}</span></span>
                <button type="button" className="btn btn-ghost btn-sm ml-auto shrink-0" aria-label={`重命名标签 ${item.name}`} disabled={busy}
                  onClick={() => { setError(null); setMessage(""); setEditing({ from: item.name, value: item.name }); }}>重命名</button>
              </div>
            ))}
          </div>
        )}
        {error && <p role="alert" className="mt-3 text-[12.5px] text-accent">{error}</p>}
        <p role="status" className="mt-3 text-[12.5px] text-muted">{message}</p>
        <p className="mt-3 text-[12px] leading-relaxed text-muted">未提交的草稿保留原标签；本机有待同步{label}时，请先完成同步再重命名。</p>
        <div className="modal-actions mt-6 flex justify-end border-t border-border pt-5"><button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>关闭</button></div>
      </div>
    </Modal>
  );
}
