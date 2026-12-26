import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { readBookmarks } from "../reads";
import { clearCollectionCache } from "./collection-cache";
import { useFolderPreview } from "./use-folder-preview";

vi.mock("../reads", () => ({ readBookmarks: vi.fn() }));
afterEach(() => {
  clearCollectionCache();
  vi.resetAllMocks();
});

it("discards late folder responses and allows the new sort to start immediately", async () => {
  const old = Promise.withResolvers<Awaited<ReturnType<typeof readBookmarks>>>();
  const page = { ok: true as const, items: [], total: 4, page: 1, pageSize: 15 };
  vi.mocked(readBookmarks).mockReturnValueOnce(old.promise).mockResolvedValueOnce(page);
  const hook = renderHook(({ sort }: { sort: "recent" | "title" }) =>
    useFolderPreview({ userId: "owner", kind: "site", sort, folders: [] }),
  { initialProps: { sort: "recent" as "recent" | "title" } });
  let first!: Promise<void>;
  act(() => { first = hook.result.current.ensure("f"); });
  hook.rerender({ sort: "title" });
  await act(() => hook.result.current.ensure("f"));
  await act(async () => {
    old.resolve({ ...page, total: 9 });
    await first;
  });
  expect(hook.result.current.get("f").total).toBe(4);
  expect(readBookmarks).toHaveBeenCalledTimes(2);
});
