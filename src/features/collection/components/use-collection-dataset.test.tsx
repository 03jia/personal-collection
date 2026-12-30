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

it("keeps the latest snapshot when a refresh returns an older dataset", async () => {
  const initial = seed();
  const hook = renderHook(() => useCollectionDataset(initial, "site"));
  const newer = { ok: true, items: [{ id: "current" }], fetchedAt: initial.initialFetchedAt + 2 };
  read.mockResolvedValueOnce(newer).mockResolvedValueOnce({ ...newer, items: [], fetchedAt: newer.fetchedAt - 1 });
  await act(() => hook.result.current.refresh());
  await act(() => hook.result.current.refresh());
  expect(hook.result.current.dataset).toBe(newer.items);
});

it("counts descendants and uses the same seven Shanghai dates as a fresh server overview", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-10T16:30:00Z"));
  const folders = [{ id: "a", name: "工作", parentId: null, position: 0, count: 0 },
    { id: "b", name: "设计", parentId: "a", position: 0, count: 0 }];
  const initial = { ...seed(), folders };
  const { result } = renderHook(() => useCollectionDataset(initial, "site"));
  const row = { id: "one", createdAt: "2026-12-04T16:00:00Z", folderId: "b", tags: ["设计"],
    kind: "site" as const, externalId: null, title: "设计", url: "https://example.com", summary: null,
    note: null, siteName: null, faviconUrl: null, coverUrl: null, meta: {}, updatedAt: "2026-12-04T16:00:00Z" };
  act(() => { result.current.patch(() => [row, { ...row, id: "two", createdAt: "2026-12-04T15:59:59Z" }]); });
  expect(result.current.fresh).toMatchObject({ folders: [{ count: 2 }, { count: 2 }], stats: { total: 2, thisWeek: 1 } });
});

it("does not retain the previous account's last sync time when the owner changes", async () => {
  const initial = seed();
  const first = renderHook((userId: string) => useCollectionDataset({
    ...initial, userId, initialFetchedAt: userId === "a" ? initial.initialFetchedAt : initial.initialFetchedAt - 31000,
  }, "site"), { initialProps: "a" });
  read.mockResolvedValue({ ok: true, items: [], fetchedAt: Date.now() + 1 });
  await act(() => first.result.current.refresh());
  await act(async () => first.rerender("b"));
  expect(read).toHaveBeenLastCalledWith("b", "site");
});

it("accepts a post-write server refresh when the client clock is ahead", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const initial = seed();
  const { result } = renderHook(() => useCollectionDataset(initial, "prompt"));
  vi.advanceTimersByTime(5_000);
  act(() => { result.current.patch(items => items); });
  const server = { ok: true, items: [{ id: "saved" }], fetchedAt: initial.initialFetchedAt + 100 };
  read.mockResolvedValueOnce(server);
  await act(() => result.current.refresh());
  expect(result.current.dataset).toBe(server.items);
});

it("waits for browsing intent, shares a single request and only publishes complete data", async () => {
  const initial = { userId: "a", initialPreviews: [], initialFetchedAt: Date.now() };
  const pending = Promise.withResolvers<unknown>();
  read.mockReturnValueOnce(pending.promise);
  const hook = renderHook(() => useCollectionDataset(initial, "site"));
  expect(read).not.toHaveBeenCalled();
  expect(hook.result.current.dataset).toBeUndefined();
  hook.result.current.prefetch!();
  hook.result.current.prefetch!();
  expect(read).toHaveBeenCalledExactlyOnceWith("a", "site");
  expect(hook.result.current.dataset).toBeUndefined();
  const complete = [{ id: "full" }];
  await act(async () => pending.resolve({ ok: true, items: complete, fetchedAt: initial.initialFetchedAt + 1 }));
  expect(hook.result.current.dataset).toBe(complete);
  expect(hook.result.current.prefetch).toBeUndefined();
});

it("skips hidden pages and metered connections, then retries after a failed prefetch", async () => {
  const initial = { userId: "a", initialPreviews: [], initialFetchedAt: Date.now() };
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  const connection = { saveData: false, effectiveType: "4g" };
  vi.stubGlobal("navigator", { connection });
  try {
    const hook = renderHook(() => useCollectionDataset(initial, "site"));
    hook.result.current.prefetch!();
    visibility.mockReturnValue("visible");
    connection.saveData = true;
    hook.result.current.prefetch!();
    connection.saveData = false;
    connection.effectiveType = "2g";
    hook.result.current.prefetch!();
    expect(read).not.toHaveBeenCalled();
    connection.effectiveType = "4g";
    read.mockResolvedValueOnce({ ok: false, message: "网络错误" });
    await act(async () => hook.result.current.prefetch!());
    expect(hook.result.current.dataset).toBeUndefined();
    read.mockResolvedValueOnce({ ok: true, items: [], fetchedAt: initial.initialFetchedAt + 1 });
    await act(async () => hook.result.current.prefetch!());
    expect(hook.result.current.dataset).toEqual([]);
    expect(read).toHaveBeenCalledTimes(2);
  } finally {
    visibility.mockRestore();
    vi.unstubAllGlobals();
  }
});

it("defers the touch wall request while offline and retries once on reconnect", async () => {
  const initial = { userId: "a", initialPreviews: [], initialFetchedAt: Date.now() };
  const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("pointer: coarse") }));
  try {
    read.mockResolvedValueOnce({ ok: true, items: [], fetchedAt: initial.initialFetchedAt + 1 });
    const hook = renderHook(() => useCollectionDataset(initial, "site"));
    hook.result.current.prefetch!();
    expect(read).not.toHaveBeenCalled();
    online.mockReturnValue(true);
    await act(async () => { window.dispatchEvent(new Event("online")); });
    expect(read).toHaveBeenCalledExactlyOnceWith("a", "site");
    expect(hook.result.current.dataset).toEqual([]);
  } finally {
    online.mockRestore();
    vi.unstubAllGlobals();
  }
});

it("does not repopulate a cleared collection with an old wall response", async () => {
  const pending = Promise.withResolvers<unknown>();
  read.mockReturnValueOnce(pending.promise);
  const initial = { userId: "a", initialPreviews: [], initialFetchedAt: Date.now() };
  const hook = renderHook(() => useCollectionDataset(initial, "site"));
  hook.result.current.prefetch!();
  clearCollectionCache();
  await act(async () => pending.resolve({ ok: true, items: [{ id: "stale" }], fetchedAt: Date.now() + 1 }));
  expect(hook.result.current.dataset).toBeUndefined();
});

it("warms a touch-only wall after load and never starts a delayed read after unmount", async () => {
  const initial = { userId: "a", initialPreviews: [], initialFetchedAt: Date.now() };
  const ready = vi.spyOn(document, "readyState", "get").mockReturnValue("loading");
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("pointer: coarse") }));
  try {
    const first = renderHook(() => useCollectionDataset(initial, "site"));
    first.unmount();
    window.dispatchEvent(new Event("load"));
    expect(read).not.toHaveBeenCalled();
    const active = renderHook(() => useCollectionDataset(initial, "site"));
    expect(read).not.toHaveBeenCalled();
    read.mockResolvedValueOnce({ ok: true, items: [], fetchedAt: initial.initialFetchedAt + 1 });
    ready.mockReturnValue("complete");
    await act(async () => { window.dispatchEvent(new Event("load")); });
    expect(read).toHaveBeenCalledExactlyOnceWith("a", "site");
    expect(active.result.current.dataset).toEqual([]);
  } finally {
    ready.mockRestore();
    vi.unstubAllGlobals();
  }
});
