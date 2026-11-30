"use client";

import { createMemoAction } from "@/features/memos/actions";
import { MemoCapture, type MemoCaptureInput, type MemoCaptureProps } from "./memo-capture";

function createNote({ body, tags }: MemoCaptureInput) {
  return createMemoAction({ body, tags, status: "note" });
}

export function NoteCapture(props: MemoCaptureProps) {
  return <MemoCapture {...props} title="写笔记" inputLabel="笔记正文" countLabel="笔记字数"
    placeholder="留下灵感、经验，或一个值得记住的想法…" submitLabel="保存笔记" onSubmit={createNote} draftEntry="note" />;
}
