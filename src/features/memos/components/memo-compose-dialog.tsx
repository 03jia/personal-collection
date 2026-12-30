"use client";

import { useRef, useState } from "react";
import { CloseIcon } from "@/components/icons";
import { Modal } from "@/components/modal";
import type { MemoTagType } from "@/server/db/memos";
import type { MemoCaptureProps } from "./memo-capture";
import type { MemoTagSuggestion } from "./memo-tag-picker";
import { NoteCapture } from "./note-capture";
import { TodoCapture } from "./todo-capture";

export type MemoComposeEntry = "note" | "inbox";

/**
 * Dock「写随记」弹出的便签纸编辑器（随记步骤 2，需求 1A）。
 * 笔记与待办两个编辑器同时挂载、按入口切换显示，草稿与标签各自保存在本机；
 * 本机保存成功后清空对应草稿；已切换入口时保留当前编辑器，本机保存期间不允许关闭。
 */
export function MemoComposeDialog({
  userId, entry, switchable, onEntryChange, saveLocal, noteSuggestions, todoSuggestions, onTagCreated, onClose,
}: {
  userId: string;
  entry: MemoComposeEntry;
  /** 全部 / 今日视图可切换；笔记、待处理、已完成视图只允许对应类型。 */
  switchable: boolean;
  onEntryChange: (entry: MemoComposeEntry) => void;
  saveLocal: MemoCaptureProps["saveLocal"];
  noteSuggestions: MemoTagSuggestion[];
  todoSuggestions: MemoTagSuggestion[];
  onTagCreated: (name: string, type: MemoTagType) => void;
  onClose: () => void;
}) {
  const noteField = useRef<HTMLTextAreaElement>(null);
  const todoField = useRef<HTMLTextAreaElement>(null);
  const savingRef = useRef(0);
  const activeEntry = useRef(entry);
  activeEntry.current = entry;
  const [saving, setSaving] = useState(false);

  function track(busy: boolean) {
    savingRef.current = Math.max(0, savingRef.current + (busy ? 1 : -1));
    setSaving(savingRef.current > 0);
  }

  function close() {
    if (savingRef.current === 0) onClose();
  }

  function saved(completed: MemoComposeEntry) {
    // onSaved runs before this entry releases its saving flag.
    if (activeEntry.current === completed && savingRef.current === 1) onClose();
  }

  return (
    <Modal
      labelledBy="memo-compose-title"
      className="modal-backdrop"
      dismissOnBackdrop={!saving}
      onEscape={close}
      initialFocus={entry === "note" ? noteField : todoField}
    >
      <div className="modal-panel memo-compose sheet-in">
        <div className="memo-compose-head">
          <h2 id="memo-compose-title" className="sr-only">写随记</h2>
          {switchable ? (
            <div role="group" aria-label="记录入口" className="segmented memo-capture-entries">
              <button type="button" className="px-4 text-[13px]" aria-pressed={entry === "note"} data-active={entry === "note"} onClick={() => onEntryChange("note")}>写笔记</button>
              <button type="button" className="px-4 text-[13px]" aria-pressed={entry === "inbox"} data-active={entry === "inbox"} onClick={() => onEntryChange("inbox")}>添加待办</button>
            </div>
          ) : <span aria-hidden />}
          <button type="button" className="icon-button -mr-1" aria-label="关闭" disabled={saving} onClick={close}>
            <CloseIcon size={16} />
          </button>
        </div>
        <div hidden={entry !== "note"}>
          <NoteCapture userId={userId} active={entry === "note"} saveLocal={saveLocal} fieldRef={noteField} onSavingChange={track} onSaved={() => saved("note")}
            tagSuggestions={noteSuggestions} onTagCreated={(name) => onTagCreated(name, "note")} />
        </div>
        <div hidden={entry !== "inbox"}>
          <TodoCapture userId={userId} active={entry === "inbox"} saveLocal={saveLocal} fieldRef={todoField} onSavingChange={track} onSaved={() => saved("inbox")}
            tagSuggestions={todoSuggestions} onTagCreated={(name) => onTagCreated(name, "todo")} />
        </div>
      </div>
    </Modal>
  );
}
