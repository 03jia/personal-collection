"use client";

import { MemoCapture, type MemoCaptureProps } from "./memo-capture";

export function NoteCapture(props: MemoCaptureProps) {
  return <MemoCapture {...props} title="写笔记" inputLabel="笔记正文" countLabel="笔记字数"
    placeholder="留下灵感、经验，或一个值得记住的想法…" submitLabel="保存笔记" status="note" draftEntry="note" />;
}
