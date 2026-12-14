import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SESSION_EXPIRED_EVENT } from "@/lib/read-api";
import { clearCollectionCache } from "./collection-cache";
import { useCollectionDataset } from "./use-collection-dataset";

const read = vi.hoisted(() => vi.fn());
vi.mock("../reads", () => ({ readCollectionDataset: read }));
vi.mock("@/lib/action-feedback", () => ({ notifyFailure: vi.fn() }));

afterEach(() => {
  clearCollectionCache();
  read.mockReset();
  vi.useRealTimers();
});

function seed() {
  return { userId: "a", initialDataset: [], initialFetchedAt: Date.now() };
}

it("shares stale focus reads and reuses only fresher snapshots for the same owner and kind", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const initial = seed();
  const hook = renderHook(() => useCollectionDataset(initial, "site"));
  vi.advanceTimersByTime(29_999);
  window.dispatchEvent(new Event("focus"));
  expect(read).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  const updated = { ok: true, items: [{ id: "new" }], fetchedAt: Date.now() };
  read.mockResolvedValue(updated);
  await act(async () => {
    window.dispatchEvent(new Event("focus"));
    window.dispatchEvent(new Event("focus"));
  });
  expect(read).toHaveBeenCalledExactlyOnceWith("a", "site");
  expect(hook.result.current.dataset).toBe(updated.items);
  hook.unmount();
  expect(renderHook(() => useCollectionDataset(initial, "site")).result.current.dataset).toBe(updated.items);
  expect(renderHook(() => useCollectionDataset(seed(), "skill")).result.current.fresh).toBeUndefined();
  expect(renderHook(() => useCollectionDataset({ ...seed(), userId: "b" }, "site")).result.current.fresh).toBeUndefined();
  vi.advanceTimersByTime(1);
  expect(renderHook(() => useCollectionDataset(seed(), "site")).result.current.fresh).toBeUndefined();
});

it("keeps rows on failure, ignores invalidated reads and drops the dataset on overflow", async () => {
  const initial = seed();
  const { result } = renderHook(() => useCollectionDataset(initial, "site"));
  read.mockResolvedValueOnce({ ok: false, message: "网络错误" });
  await act(() => result.current.refresh());
  expect(result.current.dataset).toBe(initial.initialDataset);
  read.mockResolvedValue({ ok: true, items: null, fetchedAt: initial.initialFetchedAt + 1 });
  await act(async () => {
    const pending = result.current.refresh();
    clearCollectionCache();
    await pending;
  });
  expect(result.current.dataset).toBe(initial.initialDataset);
  await act(() => result.current.refresh());
  expect(result.current.dataset).toBeUndefined();
});

it("reacts only to its own session expiring", () => {
  const initial = seed();
  const { result } = renderHook(() => useCollectionDataset(initial, "site"));
  const expire = (detail: string) => act(() => {
    window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT, { detail }));
  });
  expire("b");
  expect(result.current.expired).toBe(false);
  expire("a");
  expect(result.current.expired).toBe(true);
});

it("updates skill counts and ignores a late read even when its timestamp is newer", async () => {
  const initial = seed();
  const { result } = renderHook(() => useCollectionDataset(initial, "skill"));
  const item = { id: "a", externalId: "org/a", tags: ["tag"], meta: { partial: true },
    createdAt: new Date().toISOString(), folderId: null, kind: "skill" as const, updatedAt: new Date().toISOString(),
    url: "https://example.com", title: "a", summary: null, note: null, siteName: null, faviconUrl: null, coverUrl: null };
  read.mockResolvedValue({ ok: true, items: [], fetchedAt: Date.now() + 500 });
  await act(async () => {
    const pending = result.current.refresh();
    result.current.patch(() => [item]);
    await pending;
  });
  expect(result.current.fresh).toMatchObject({
    items: [item], partialCount: 1, savedExternalIds: ["org/a"], unfiledCount: 1,
    tags: [{ name: "tag", count: 1 }], stats: { total: 1, thisWeek: 1 },
  });
});
