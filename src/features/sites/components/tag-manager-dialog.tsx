"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CloseIcon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { Confirm } from "@/components/confirm";
import type { CollectionKind } from "@/lib/kinds";
import {
  cleanupTagsAction,
  deleteTagAction,
  renameTagAction,
} from "@/features/collection/actions";

type Props = {
  kind: CollectionKind;
  tags: { name: string; count: number }[];
  onClose: () => void;
  onChanged: () => void;
};

type Editing = { from: string; value: string };

export function TagManagerDialog({ kind, tags, onClose, onChanged }: Props) {
  const router = useRouter();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<{ name: string; count: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !busy) {
        if (deleting) setDeleting(null);
        else if (editing) setEditing(null);
        else onClose();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, deleting, editing, onClose]);

  function done(message: string) {
    toast.success(message);
    setEditing(null);
    setDeleting(null);
    setError(null);
    onChanged();
    router.refresh();
  }

  async function saveRename() {
    if (!editing || busy) return;
    const next = editing.value.trim();
    if (!next) {
      setError("标签名称不能为空");
      return;
    }
    setBusy(true);
    const result = await renameTagAction(kind, editing.from, next);
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    done(
      result.updated > 0
        ? `已更新 ${result.updated} 条收藏的标签`
        : "没有需要更新的收藏",
    );
  }

  async function remove() {
    if (!deleting || busy) return;
    setBusy(true);
    const result = await deleteTagAction(kind, deleting.name);
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    done(result.updated > 0 ? `已从 ${result.updated} 条收藏中移除标签` : "标签已不存在");
  }

  async function cleanup() {
    if (busy) return;
    setBusy(true);
    const result = await cleanupTagsAction(kind);
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    done(result.updated > 0 ? `已整理 ${result.updated} 条收藏的标签` : "标签已经是整洁状态");
  }

  return (
    <>
      <Modal labelledBy="tag-manager-title" className="modal-backdrop">
        <div
          className="flex h-full w-full items-end justify-center sm:items-center"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !busy) onClose();
          }}
        >
          <div className="modal-panel sheet-in max-w-[28rem]">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="tag-manager-title" className="modal-title">
                  管理标签
                </h2>
                <p className="modal-hint">
                  重命名为已有标签即合并；清理会去掉空白与重复标签，每条最多保留 8 个。
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                aria-label="关闭"
                className="icon-button -mr-1 -mt-1"
              >
                <CloseIcon size={16} />
              </button>
            </div>

            {tags.length === 0 ? (
              <p className="mt-6 rounded-xl border border-border bg-bg px-4 py-8 text-center text-[13px] text-muted">
                还没有标签。编辑收藏时添加标签后会出现在这里。
              </p>
            ) : (
              <div className="mt-4 max-h-[46vh] overflow-y-auto rounded-xl border border-border">
                {tags.map((item) =>
                  editing?.from === item.name ? (
                    <form
                      key={item.name}
                      onSubmit={(event) => {
                        event.preventDefault();
                        void saveRename();
                      }}
                      className="flex items-center gap-2 border-b border-border/70 bg-subtle/25 px-3 py-2.5 last:border-b-0"
                    >
                      <input
                        autoFocus
                        value={editing.value}
                        onChange={(event) =>
                          setEditing({ ...editing, value: event.target.value })
                        }
                        maxLength={20}
                        aria-label={`把标签 ${item.name} 重命名为`}
                        className="field h-9 min-w-0 flex-1 text-[13px]"
                        list="tag-manager-suggestions"
                      />
                      <datalist id="tag-manager-suggestions">
                        {tags
                          .filter((tag) => tag.name !== item.name)
                          .map((tag) => (
                            <option key={tag.name} value={tag.name} />
                          ))}
                      </datalist>
                      <button
                        type="submit"
                        disabled={busy}
                        className="btn btn-primary btn-sm"
                      >
                        保存
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setEditing(null)}
                        className="btn btn-secondary btn-sm"
                      >
                        取消
                      </button>
                    </form>
                  ) : (
                    <div
                      key={item.name}
                      className="flex items-center gap-2 border-b border-border/70 px-3 py-2.5 last:border-b-0"
                    >
                      <span className="chip min-w-0">
                        <span className="truncate">#{item.name}</span>
                        <span className="font-mono text-[10px] tabular-nums opacity-55">
                          {item.count}
                        </span>
                      </span>
                      <div className="ml-auto flex shrink-0 gap-1">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setError(null);
                            setEditing({ from: item.name, value: item.name });
                          }}
                          className="btn btn-ghost btn-sm"
                        >
                          重命名
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setError(null);
                            setDeleting({ name: item.name, count: item.count });
                          }}
                          className="btn btn-ghost btn-sm text-accent"
                        >
                          删除
                        </button>
                      </div>
                    </div>
                  ),
                )}
              </div>
            )}

            {error && (
              <p role="alert" className="mt-3 text-[12.5px] text-accent">
                {error}
              </p>
            )}

            <div className="modal-actions mt-6 flex flex-wrap justify-end gap-2 border-t border-border pt-5">
              <button
                type="button"
                onClick={() => void cleanup()}
                disabled={busy || tags.length === 0}
                className="btn btn-secondary mr-auto"
              >
                清理空白与重复
              </button>
              <button type="button" onClick={onClose} disabled={busy} className="btn btn-secondary">
                关闭
              </button>
            </div>
          </div>
        </div>
      </Modal>

      {deleting && (
        <Confirm
          title="删除标签"
          message={`将从 ${deleting.count} 条收藏中移除标签「${deleting.name}」，不会删除收藏本身。`}
          onCancel={() => setDeleting(null)}
          onConfirm={() => void remove()}
        />
      )}
    </>
  );
}
