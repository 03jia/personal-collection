import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { SESSION_EXPIRED_EVENT } from "@/lib/read-api";
import { readMemoDataset } from "../reads";
import { clearMemoCache } from "./memo-cache";
import { useMemoDataset } from "./use-memo-dataset";

vi.mock("../reads", () => ({ readMemoDataset: vi.fn() }));
beforeEach(() => {
  clearMemoCache();
  vi.resetAllMocks();
});

it("reuses fresh data, refreshes on stale focus and protects the newer snapshot from old RSC", async () => {
  const seed = { userId: "a", initialDataset: [], initialFetchedAt: Date.now() };
  const first = renderHook(() => useMemoDataset(seed));
  expect(readMemoDataset).not.toHaveBeenCalled();
  const now = seed.initialFetchedAt + 31000;
  const clock = vi.spyOn(Date, "now").mockReturnValue(now);
  const updated = { ok: true as const, items: [], fetchedAt: now };
  vi.mocked(readMemoDataset).mockResolvedValue(updated);
  try {
    await act(async () => { window.dispatchEvent(new Event("focus")); });
    expect(first.result.current.dataset).toBe(updated.items);
    first.unmount();
    const next = renderHook(({ userId }) => useMemoDataset({ ...seed, userId, initialFetchedAt: userId === "a" ? seed.initialFetchedAt : now }), { initialProps: { userId: "a" } });
    expect(next.result.current.dataset).toBe(updated.items);
    expect(readMemoDataset).toHaveBeenCalledTimes(1);
    next.rerender({ userId: "b" });
    expect(next.result.current.dataset).toBe(seed.initialDataset);
    act(() => { window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT, { detail: "b" })); });
    expect(next.result.current.expired).toBe(true);
    expect(next.result.current.dataset).toBeUndefined();
    expect(renderHook(() => useMemoDataset({ userId: "a" })).result.current.dataset).toBeUndefined();
  } finally {
    clock.mockRestore();
  }
});

it("keeps the stale first screen until a background read crosses the limit", async () => {
  const seed = { userId: "a", initialDataset: [], initialFetchedAt: Date.now() - 31000 };
  vi.mocked(readMemoDataset).mockResolvedValue({ ok: true, items: null, fetchedAt: Date.now() });
  const { result } = renderHook(() => useMemoDataset(seed));
  expect(result.current.dataset).toBe(seed.initialDataset);
  await waitFor(() => expect(result.current.dataset).toBeUndefined());
  expect(readMemoDataset).toHaveBeenCalledExactlyOnceWith("a");
});
