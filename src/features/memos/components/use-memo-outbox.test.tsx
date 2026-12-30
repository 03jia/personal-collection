import { act, renderHook, waitFor } from "@testing-library/react";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { syncMemoAction } from "../actions";
import { addLocalMemo, listLocalMemos } from "../local-outbox";
import * as localOutbox from "../local-outbox";
import { syncRetryDelay, useMemoOutbox } from "./use-memo-outbox";

vi.mock("../actions", () => ({ syncMemoAction: vi.fn() }));
vi.mock("@/lib/action-feedback", () => ({ notifyFailure: vi.fn() }));
const userId = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const input = { body: "先记下来", tags: ["生活"], status: "note" as const };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("indexedDB", new IDBFactory());
  vi.stubGlobal("IDBKeyRange", IDBKeyRange);
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  vi.mocked(syncMemoAction).mockReturnValue(new Promise(() => {}));
});
afterEach(() => vi.restoreAllMocks());

describe("memo outbox synchronizer", () => {
  it("still acknowledges a committed local save if the following queue read fails", async () => {
    const { result } = renderHook(() => useMemoOutbox(userId, vi.fn()));
    await waitFor(() => expect(result.current.ready).toBe(true));
    vi.spyOn(localOutbox, "readLocalMemoQueue").mockRejectedValue(new Error("read unavailable"));
    await act(async () => { expect((await result.current.enqueue(input)).ok).toBe(true); });
    expect(result.current.records[0]?.memo.body).toBe(input.body);
  });

  it("backs off automatically with a bounded delay", async () => {
    expect([1, 2, 3, 4, 5, 6, 20].map(syncRetryDelay)).toEqual([2000, 4000, 8000, 16000, 32000, 60000, 60000]);
    vi.mocked(syncMemoAction).mockResolvedValueOnce({ ok: false, message: "暂时不可用", code: "UNKNOWN" });
    const { result } = renderHook(() => useMemoOutbox(userId, vi.fn()));
    await waitFor(() => expect(result.current.ready).toBe(true));
    await act(async () => { await result.current.enqueue(input); });
    await waitFor(() => expect(result.current.records[0]?.attempts).toBe(1));
    expect(syncMemoAction).toHaveBeenCalledTimes(1);
    vi.mocked(syncMemoAction).mockResolvedValue({ ok: true, memo: result.current.records[0].memo });
    await waitFor(() => expect(result.current.records).toHaveLength(0), { timeout: 3500 });
    expect(syncMemoAction).toHaveBeenCalledTimes(2);
  });

  it("recovers a retry deadline after the device clock moves backwards", async () => {
    const saved = await addLocalMemo(userId, input);
    await localOutbox.recordSyncFailure(userId, saved.id, "离线", "UNKNOWN", 1, Date.now() + 31 * 86400000);
    vi.mocked(syncMemoAction).mockResolvedValueOnce({ ok: true, memo: saved });
    const onSynced = vi.fn();
    renderHook(() => useMemoOutbox(userId, onSynced));
    await waitFor(() => expect(onSynced).toHaveBeenCalledWith(saved));
    expect(syncMemoAction).toHaveBeenCalledTimes(1);
    expect(await listLocalMemos(userId)).toEqual([]);
  });

  it("acknowledges a local save and accepts the next memo while cloud upload is pending", async () => {
    const onSynced = vi.fn();
    const { result } = renderHook(() => useMemoOutbox(userId, onSynced));
    await waitFor(() => expect(result.current.ready).toBe(true));
    await act(async () => { expect((await result.current.enqueue(input)).ok).toBe(true); });
    await waitFor(() => expect(syncMemoAction).toHaveBeenCalledTimes(1));
    await act(async () => { await result.current.enqueue({ ...input, body: "下一条" }); });
    expect(result.current.records).toHaveLength(2);
    expect(await listLocalMemos(userId)).toHaveLength(2);
    expect(onSynced).not.toHaveBeenCalled();
  });

  it("restores offline records and starts upload when connectivity returns", async () => {
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const saved = await addLocalMemo(userId, input);
    const { result } = renderHook(() => useMemoOutbox(userId, vi.fn()));
    await waitFor(() => expect(result.current.records).toHaveLength(1));
    expect(syncMemoAction).not.toHaveBeenCalled();
    online.mockReturnValue(true);
    act(() => window.dispatchEvent(new Event("online")));
    await waitFor(() => expect(syncMemoAction).toHaveBeenCalledWith(expect.objectContaining({ clientId: saved.id, expectedUserId: userId })));
  });

  it("retains failures, retries the same id manually and removes it only after cloud acknowledgement", async () => {
    vi.mocked(syncMemoAction).mockResolvedValueOnce({ ok: false, message: "暂时不可用", code: "UNKNOWN" });
    const onSynced = vi.fn();
    const { result } = renderHook(() => useMemoOutbox(userId, onSynced));
    await waitFor(() => expect(result.current.ready).toBe(true));
    await act(async () => { await result.current.enqueue(input); });
    await waitFor(() => expect(result.current.records[0]?.error).toBe("暂时不可用"));
    const saved = result.current.records[0].memo;
    vi.mocked(syncMemoAction).mockResolvedValue({ ok: true, memo: saved });
    act(() => result.current.retry(saved.id));
    await waitFor(() => expect(result.current.records).toHaveLength(0));
    expect(syncMemoAction).toHaveBeenCalledTimes(2);
    expect(syncMemoAction).toHaveBeenLastCalledWith(expect.objectContaining({ clientId: saved.id }));
    expect(onSynced).toHaveBeenCalledWith(saved);
    expect(await listLocalMemos(userId)).toEqual([]);
  });

  it("pauses all uploads on session failure and preserves the remaining local records", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await addLocalMemo(userId, input);
    await addLocalMemo(userId, { ...input, body: "另一条" });
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    vi.mocked(syncMemoAction).mockResolvedValue({ ok: false, message: "请重新登录", code: "UNAUTHENTICATED" });
    const { result } = renderHook(() => useMemoOutbox(userId, vi.fn()));
    await waitFor(() => expect(result.current.paused).toBe(true));
    act(() => window.dispatchEvent(new Event("online")));
    expect(syncMemoAction).toHaveBeenCalledTimes(1);
    expect(await listLocalMemos(userId)).toHaveLength(2);
  });

  it("ignores old account responses and never exposes its queue to the new account", async () => {
    let resolve!: (value: Awaited<ReturnType<typeof syncMemoAction>>) => void;
    vi.mocked(syncMemoAction).mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    const saved = await addLocalMemo(userId, input);
    const onSynced = vi.fn();
    const { result, rerender } = renderHook(({ owner }) => useMemoOutbox(owner, onSynced), { initialProps: { owner: userId } });
    await waitFor(() => expect(syncMemoAction).toHaveBeenCalledTimes(1));
    rerender({ owner: other });
    await waitFor(() => expect(result.current.records).toEqual([]));
    await act(async () => resolve({ ok: true, memo: saved }));
    expect(onSynced).not.toHaveBeenCalled();
    expect(await listLocalMemos(userId)).toHaveLength(1);
    expect(await listLocalMemos(other)).toEqual([]);
  });

  it("stops on explicit logout without deleting the queued record", async () => {
    const { result } = renderHook(() => useMemoOutbox(userId, vi.fn()));
    await waitFor(() => expect(result.current.ready).toBe(true));
    await act(async () => { await result.current.enqueue(input); });
    act(() => window.dispatchEvent(new Event("pc:memo-drafts-cleared")));
    expect(result.current.records).toEqual([]);
    expect((await result.current.enqueue(input)).ok).toBe(false);
    expect(await listLocalMemos(userId)).toHaveLength(1);
  });

  it("blocks local outbox writes and background sync in read-only demo mode", async () => {
    const { result } = renderHook(() => useMemoOutbox(userId, vi.fn(), { readOnly: true }));
    await waitFor(() => expect(result.current.ready).toBe(true));

    let response: Awaited<ReturnType<typeof result.current.enqueue>> | undefined;
    await act(async () => {
      response = await result.current.enqueue(input);
    });

    expect(response).toEqual({
      ok: false,
      code: "DEMO_READ_ONLY",
      message: "演示模式仅支持浏览，无法保存修改",
    });
    expect(result.current.records).toEqual([]);
    expect(await listLocalMemos(userId)).toEqual([]);
    expect(syncMemoAction).not.toHaveBeenCalled();
  });
});
