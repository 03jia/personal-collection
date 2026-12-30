import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addLocalMemo, listLocalMemos, removeLocalMemo, recordSyncFailure, countLocalMemos } from "./local-outbox";

const userId = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  vi.stubGlobal("indexedDB", new IDBFactory());
  vi.stubGlobal("IDBKeyRange", IDBKeyRange);
});

describe("local memo outbox", () => {
  it("commits body, tags, original time and stable id before reporting a local save", async () => {
    const saved = await addLocalMemo(userId, { body: "不能遗忘", tags: ["生活"], status: "note" });
    const restored = await listLocalMemos(userId);
    expect(restored).toHaveLength(1);
    expect(restored[0].memo).toMatchObject({ id: saved.id, userId, body: "不能遗忘", tags: ["生活"], createdAt: saved.createdAt });
    expect(await countLocalMemos(userId)).toBe(1);
    expect(await countLocalMemos(other)).toBe(0);
  });

  it("isolates accounts for reads, failures and removal even when record ids are known", async () => {
    const saved = await addLocalMemo(userId, { body: "私有记录", tags: [], status: "inbox" });
    expect(await listLocalMemos(other)).toEqual([]);
    await recordSyncFailure(other, saved.id, "失败", undefined, 1, 100);
    await removeLocalMemo(other, saved.id);
    expect(await listLocalMemos(userId)).toHaveLength(1);
    await removeLocalMemo(userId, saved.id);
    expect(await listLocalMemos(userId)).toEqual([]);
  });

  it("persists failures but never resurrects a record already acknowledged in another tab", async () => {
    const saved = await addLocalMemo(userId, { body: "待重试", tags: [], status: "note" });
    await recordSyncFailure(userId, saved.id, "云端暂不可用", "UNKNOWN", 1, 10000);
    expect((await listLocalMemos(userId))[0]).toMatchObject({ error: "云端暂不可用", attempts: 1, nextAttemptAt: 10000 });
    await removeLocalMemo(userId, saved.id);
    await recordSyncFailure(userId, saved.id, "迟到的失败", undefined, 2, 20000);
    expect(await listLocalMemos(userId)).toEqual([]);
  });

  it("rejects unavailable storage and invalid content rather than reporting a local save", async () => {
    await expect(addLocalMemo(userId, { body: " ", tags: [], status: "note" })).rejects.toThrow();
    vi.stubGlobal("indexedDB", undefined);
    await expect(addLocalMemo(userId, { body: "保留草稿", tags: [], status: "note" })).rejects.toThrow();
  });

  it("persists optional title and reads legacy IndexedDB records without a title field as null", async () => {
    const titled = await addLocalMemo(userId, { title: " 会议要点 ", body: "记录内容", tags: [], status: "note" });
    expect(titled.title).toBe("会议要点");

    const legacyId = "33333333-3333-4333-8333-333333333333";
    const now = "2026-12-01T00:00:00.000Z";
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open("pc.memos.outbox.v1", 1);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction("pending", "readwrite");
        tx.objectStore("pending").add({
          memo: {
            id: legacyId, userId, body: "旧版离线记录", tags: [], status: "inbox",
            sourceUrl: null, pinnedAt: null, doneAt: null, createdAt: now, updatedAt: now,
          },
          attempts: 0, nextAttemptAt: 0, error: null,
        });
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); reject(tx.error); };
      };
      req.onerror = () => reject(req.error);
    });

    const restored = await listLocalMemos(userId);
    expect(restored.find((row) => row.memo.id === legacyId)?.memo.title).toBeNull();
    expect(restored.find((row) => row.memo.id === titled.id)?.memo.title).toBe("会议要点");
  });
});
