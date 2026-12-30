"use client";

import { z } from "@/lib/browser-validation";
import type { Memo } from "@/server/db/memos";
import { normalizeUrl } from "@/lib/validation";
import { createMemoSchema } from "./schema";
import { extractFirstUrl } from "./parse";

const DB_NAME = "pc.memos.outbox.v1";
const STORE = "pending";
export const OUTBOX_CHANGE = "pc:memo-outbox-change";
export const OUTBOX_STORAGE_KEY = "pc.memos.outbox-change";
export type LocalMemoInput = { title?: string | null; body: string; tags: string[]; status: "note" | "inbox" };
export type LocalMemoRecord = {
  memo: Memo;
  attempts: number;
  nextAttemptAt: number;
  error: string | null;
  code?: string;
};

const recordSchema = z.object({
  memo: createMemoSchema.extend({
    id: z.string().uuid(), userId: z.string().uuid(), sourceUrl: z.string().nullable(),
    createdAt: z.string().datetime(), updatedAt: z.string().datetime(),
    pinnedAt: z.null(), doneAt: z.null(),
  }),
  attempts: z.number().int().nonnegative(), nextAttemptAt: z.number().nonnegative(),
  error: z.string().nullable(), code: z.string().optional(),
});

// 异常行永不自动上传。备份只提取已确认账号的文本字段，不直接序列化原始对象。
const recoverableText = z.string().nullish().catch(undefined);
const recoverySchema = z.object({
  memo: z.object({
    userId: z.string().uuid(),
    id: recoverableText,
    title: recoverableText,
    body: recoverableText,
    sourceUrl: recoverableText,
    tags: z.array(z.string()).optional().catch(undefined),
    status: recoverableText,
    createdAt: recoverableText,
    updatedAt: recoverableText,
  }),
});

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("LOCAL_STORAGE_UNAVAILABLE"));
    const request = indexedDB.open(DB_NAME, 1);
    let blocked = false;
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore(STORE, { keyPath: ["memo.userId", "memo.id"] });
      store.createIndex("userId", "memo.userId");
    };
    request.onerror = () => reject(new Error("LOCAL_STORAGE_UNAVAILABLE"));
    request.onblocked = () => { blocked = true; reject(new Error("LOCAL_STORAGE_BLOCKED")); };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      if (blocked) db.close();
      else resolve(db);
    };
  });
}

async function transact<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(STORE, mode);
      const request = run(tx.objectStore(STORE));
      // Request success precedes transaction commit: only commit acknowledges a local save.
      tx.oncomplete = () => { db.close(); resolve(request.result); };
      tx.onabort = tx.onerror = () => { db.close(); reject(new Error("LOCAL_STORAGE_WRITE_FAILED")); };
    } catch { db.close(); reject(new Error("LOCAL_STORAGE_WRITE_FAILED")); }
  });
}

function changed() {
  window.dispatchEvent(new Event(OUTBOX_CHANGE));
  try { localStorage.setItem(OUTBOX_STORAGE_KEY, crypto.randomUUID()); } catch { /* Local persistence does not depend on notifications. */ }
}

export async function readLocalMemoQueue(userId: string) {
  const rows = await transact("readonly", (store) => store.index("userId").getAll(IDBKeyRange.only(userId)));
  const records: LocalMemoRecord[] = [];
  const damagedRecords: z.infer<typeof recoverySchema>["memo"][] = [];
  let unverified = 0;
  for (const row of rows) {
    const parsed = recordSchema.safeParse(row);
    if (parsed.success && parsed.data.memo.userId === userId) {
      records.push(parsed.data);
      continue;
    }
    const recovered = recoverySchema.safeParse(row);
    if (recovered.success && recovered.data.memo.userId === userId) damagedRecords.push(recovered.data.memo);
    else unverified++;
  }
  records.sort((a, b) => a.memo.createdAt.localeCompare(b.memo.createdAt));
  return { records, damagedRecords, unverified };
}

export async function listLocalMemos(userId: string): Promise<LocalMemoRecord[]> {
  // 标签重命名等操作仍需先确认整个队列均可读取。
  const queue = await readLocalMemoQueue(userId);
  if (queue.damagedRecords.length || queue.unverified) throw new Error("LOCAL_RECORD_UNREADABLE");
  return queue.records;
}

export async function countLocalMemos(userId: string): Promise<number> {
  return transact("readonly", (store) => store.index("userId").count(IDBKeyRange.only(userId)));
}

export async function addLocalMemo(userId: string, input: LocalMemoInput): Promise<Memo> {
  const parsed = createMemoSchema.parse(input);
  const now = new Date().toISOString();
  const source = extractFirstUrl(parsed.body);
  const normalizedSource = source ? normalizeUrl(source) : null;
  const memo: Memo = { id: crypto.randomUUID(), userId, title: parsed.title, body: parsed.body, tags: parsed.tags,
    status: parsed.status, sourceUrl: normalizedSource && normalizedSource.length <= 2000 ? normalizedSource : null,
    pinnedAt: null, doneAt: null, createdAt: now, updatedAt: now };
  const record = recordSchema.parse({ memo, attempts: 0, nextAttemptAt: 0, error: null });
  await transact("readwrite", (store) => store.add(record));
  try { void navigator.storage?.persist?.().catch(() => {}); } catch { /* Persistence is best effort, never a cloud backup. */ }
  changed();
  return memo;
}

export async function removeLocalMemo(userId: string, id: string): Promise<void> {
  await transact("readwrite", (store) => store.delete([userId, id]));
  changed();
}

export async function recordSyncFailure(userId: string, id: string, error: string, code: string | undefined,
  attempts: number, nextAttemptAt: number): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    const request = store.get([userId, id]);
    request.onsuccess = () => {
      // Another tab may already have acknowledged and removed this immutable upload.
      if (request.result) store.put({ ...request.result, error, code, attempts, nextAttemptAt });
    };
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onabort = tx.onerror = () => { db.close(); reject(new Error("LOCAL_STORAGE_WRITE_FAILED")); };
  });
  changed();
}
