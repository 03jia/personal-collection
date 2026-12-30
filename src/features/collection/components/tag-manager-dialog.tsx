"use client";

import { useState } from "react";
import { toast } from "sonner";
import { CloseIcon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { Confirm } from "@/components/confirm";
import { actionFailure } from "@/lib/action-failure";
import { TagPill } from "@/components/tag-pill";
import type { CollectionKind } from "@/lib/kinds";
import { deleteTagAction, renameTagAction } from "@/features/collection/actions";
import { clearCollectionCache } from "@/features/collection/components/collection-cache";

type Props = {
  userId: string;
  kind: CollectionKind;
  tags: { name: string; count: number }[];
  onClose: () => void;
  onChanged: () => void;
};

type Editing = { from: string; value: string };

export function TagManagerDialog({ userId, kind, tags, onClose, onChanged }: Props) {
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<{ name: string; count: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function done(message: string) {
    toast.success(message);
    setEditing(null);
    setDeleting(null);
    setError(null);
    clearCollectionCache();
    onChanged();
  }

  async function saveRename() {
    if (!editing || busy) return;
    const next = editing.value.trim();
    if (!next) {
      setError("标签名称不能为空");
      return;
    }
    setBusy(true);
    const result = await renameTagAction(userId, kind, editing.from, next).catch(actionFailure);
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
    const result = await deleteTagAction(userId, kind, deleting.name).catch(actionFailure);
    setBusy(false);
    if (!result.ok) {
      setDeleting(null);
      setError(result.message);
      return;
    }
    done(result.updated > 0 ? `已从 ${result.updated} 条收藏中移除标签` : "标签已不存在");
  }

  return (
    <>
      <Modal
        labelledBy="tag-manager-title"
        className="modal-backdrop"
        dismissOnBackdrop={!busy}
        onEscape={busy ? undefined : editing ? () => setEditing(null) : onClose}
        onBackdropClick={busy ? undefined : onClose}
      >
        <div className="modal-panel modal-panel--structured sheet-in max-w-[28rem]">
          <div className="modal-header flex items-start justify-between gap-4">
            <div>
              <h2 id="tag-manager-title" className="modal-title">
                管理标签
              </h2>
              <p className="modal-hint">
                重命名为已有标签即合并，删除只移除标签本身。
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              aria-label="关闭"
              className="icon-button -mr-1 -mt-1 shrink-0"
            >
              <CloseIcon size={16} />
            </button>
          </div>

          <div className="modal-body">
            {tags.length === 0 ? (
              <p className="rounded-xl border border-border bg-bg px-4 py-8 text-center text-[13px] text-muted">
                还没有标签。编辑收藏时添加标签后会出现在这里。
              </p>
            ) : (
              <div className="overflow-hidden rounded-xl border border-border">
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
                        onKeyDown={(event) => {
                          if ((event.nativeEvent.isComposing || event.keyCode === 229) && event.key === "Enter") {
                            event.preventDefault();
                          }
                        }}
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
                      <TagPill variant="detail" label={item.name} count={item.count} />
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
          </div>

          <div className="modal-footer">
            <button type="button" onClick={onClose} disabled={busy} className="btn btn-secondary">
              关闭
            </button>
          </div>
        </div>
      </Modal>

      {deleting && (
        <Confirm
          title="删除标签"
          busy={busy}
          message={`将从 ${deleting.count} 条收藏中移除标签「${deleting.name}」，不会删除收藏本身。`}
          onCancel={() => setDeleting(null)}
          onConfirm={() => void remove()}
        />
      )}
    </>
  );
}
