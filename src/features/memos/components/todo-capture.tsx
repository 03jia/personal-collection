"use client";

import { createMemoAction } from "@/features/memos/actions";
import { MemoCapture, type MemoCaptureInput, type MemoCaptureProps } from "./memo-capture";

function createTodo({ body, tags }: MemoCaptureInput) {
  return createMemoAction({ body, tags, status: "inbox" });
}

export function TodoCapture(props: MemoCaptureProps) {
  return <MemoCapture {...props} title="添加待办" inputLabel="待办事项" countLabel="待办字数"
    placeholder="有什么担心遗忘的事情吗？记下来提醒一下自己" submitLabel="添加待办" onSubmit={createTodo} draftEntry="todo" />;
}
