import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearMemoDrafts } from "../draft-storage";
import { useMemoDraft } from "./use-memo-draft";

const key = (user = "user-a", entry = "note") => `pc.memos.draft.v1:${user}:${entry}`;
const saved = { title: "", body: "一闪而过的灵感\n第二行", tags: ["灵感"] };

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("useMemoDraft", () => {
  it("restores body and selected tags after remounting", () => {
    const first = renderHook(() => useMemoDraft("user-a", "note"));
    act(() => first.result.current.setBody(saved.body));
    act(() => first.result.current.setTags(saved.tags));
    expect(JSON.parse(localStorage.getItem(key())!)).toEqual(saved);
    first.unmount();

    const next = renderHook(() => useMemoDraft("user-a", "note"));
    expect(next.result.current).toMatchObject({ ...saved, ready: true, storageStatus: "restored" });
  });

  it("isolates accounts and the two capture entries", () => {
    localStorage.setItem(key(), JSON.stringify(saved));
    localStorage.setItem(key("user-a", "todo"), JSON.stringify({ body: "买书", tags: ["行动"] }));
    const { result, rerender } = renderHook(({ user, entry }: { user: string; entry: "note" | "todo" }) =>
      useMemoDraft(user, entry), { initialProps: { user: "user-a", entry: "note" } });
    expect(result.current.body).toBe(saved.body);
    rerender({ user: "user-a", entry: "todo" });
    expect(result.current).toMatchObject({ body: "买书", tags: ["行动"] });
    rerender({ user: "user-b", entry: "note" });
    expect(result.current).toMatchObject({ body: "", tags: [] });
    expect(JSON.parse(localStorage.getItem(key())!)).toEqual(saved);
  });

  it("retains a tags-only draft and removes a fully empty draft", () => {
    const { result } = renderHook(() => useMemoDraft("user-a", "note"));
    act(() => result.current.setTags(["阅读"]));
    expect(JSON.parse(localStorage.getItem(key())!)).toEqual({ title: "", body: "", tags: ["阅读"] });
    act(() => result.current.setTags([]));
    expect(localStorage.getItem(key())).toBeNull();
    expect(result.current.storageStatus).toBeNull();
  });

  it("restores legacy drafts without a title field and clears them cleanly after save", () => {
    localStorage.setItem(key(), JSON.stringify({ body: "旧版草稿", tags: ["历史"] }));
    const { result } = renderHook(() => useMemoDraft("user-a", "note"));
    expect(result.current).toMatchObject({ title: "", body: "旧版草稿", tags: ["历史"], ready: true, storageStatus: "restored" });
    act(() => result.current.clearDraft());
    expect(localStorage.getItem(key())).toBeNull();
  });

  it("persists and restores a title-only draft", () => {
    const first = renderHook(() => useMemoDraft("user-a", "note"));
    act(() => first.result.current.setTitle("待补全的标题"));
    expect(JSON.parse(localStorage.getItem(key())!)).toEqual({ title: "待补全的标题", body: "", tags: [] });
    first.unmount();

    const next = renderHook(() => useMemoDraft("user-a", "note"));
    expect(next.result.current).toMatchObject({ title: "待补全的标题", body: "", tags: [], storageStatus: "restored" });
  });

  it.each([
    "not json",
    JSON.stringify({ body: "x".repeat(5001), tags: [] }),
    JSON.stringify({ body: "x", tags: ["x".repeat(21)] }),
    JSON.stringify({ body: "x", tags: ["重复", "重复"] }),
    JSON.stringify({ body: "x", tags: [" 未规范标签 "] }),
    JSON.stringify({ body: 123, tags: [] }),
  ])("ignores an invalid stored draft without preventing editing", (value) => {
    localStorage.setItem(key(), value);
    const { result } = renderHook(() => useMemoDraft("user-a", "note"));
    expect(result.current).toMatchObject({ body: "", tags: [], ready: true, storageStatus: "unavailable" });
    act(() => result.current.setBody("重新记录"));
    expect(JSON.parse(localStorage.getItem(key())!)).toEqual({ title: "", body: "重新记录", tags: [] });
  });

  it("keeps editing available when browser storage is blocked and reports no false success", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    const { result } = renderHook(() => useMemoDraft("user-a", "note"));
    act(() => result.current.setBody("仍可正式保存"));
    expect(result.current).toMatchObject({ body: "仍可正式保存", ready: true, storageStatus: "unavailable" });
  });

  it("clears only the saved entry, preserving the other draft", () => {
    localStorage.setItem(key(), JSON.stringify(saved));
    localStorage.setItem(key("user-a", "todo"), JSON.stringify({ body: "待办草稿", tags: [] }));
    const { result } = renderHook(() => useMemoDraft("user-a", "note"));
    act(() => result.current.clearDraft());
    expect(result.current).toMatchObject({ body: "", tags: [], storageStatus: null });
    expect(localStorage.getItem(key())).toBeNull();
    expect(localStorage.getItem(key("user-a", "todo"))).not.toBeNull();
  });

  it("does not erase a newer draft written in another tab while a request was pending", () => {
    localStorage.setItem(key(), JSON.stringify(saved));
    const { result } = renderHook(() => useMemoDraft("user-a", "note"));
    const newer = { body: "另一个页面的新草稿", tags: [] };
    localStorage.setItem(key(), JSON.stringify(newer));
    act(() => result.current.clearDraft());
    expect(JSON.parse(localStorage.getItem(key())!)).toEqual(newer);
    expect(result.current.body).toBe("");
  });

  it("clears all local memo drafts and mounted editors on explicit logout, preserving other storage", () => {
    localStorage.setItem(key(), JSON.stringify(saved));
    localStorage.setItem(key("user-b", "todo"), JSON.stringify({ body: "其他账号草稿", tags: [] }));
    localStorage.setItem("pc.theme", "dark");
    const { result } = renderHook(() => useMemoDraft("user-a", "note"));
    act(() => clearMemoDrafts());
    expect(localStorage.getItem(key())).toBeNull();
    expect(localStorage.getItem(key("user-b", "todo"))).toBeNull();
    expect(localStorage.getItem("pc.theme")).toBe("dark");
    expect(result.current.body).toBe("");
    act(() => result.current.setBody("退出页面上的输入不再落本机"));
    expect(localStorage.getItem(key())).toBeNull();
    expect(result.current.storageStatus).toBe("unavailable");
  });

  it("clears the mounted editor on logout in another tab", () => {
    localStorage.setItem(key(), JSON.stringify(saved));
    const { result } = renderHook(() => useMemoDraft("user-a", "note"));
    act(() => window.dispatchEvent(new StorageEvent("storage", {
      key: "pc.memos.draft-reset", newValue: "logout", storageArea: localStorage,
    })));
    expect(result.current.body).toBe("");
    act(() => result.current.setTags(["不再落本机"]));
    expect(result.current.storageStatus).toBe("unavailable");
  });

  it("preserves a different account's drafts when an old page logs out", () => {
    localStorage.setItem(key(), JSON.stringify(saved));
    localStorage.setItem(key("user-b"), JSON.stringify(saved));
    clearMemoDrafts("user-b");
    expect(localStorage.getItem(key("user-b"))).toBeNull();
    const { result } = renderHook(() => useMemoDraft("user-a", "note"));
    act(() => window.dispatchEvent(new StorageEvent("storage", {
      key: "pc.memos.draft-reset", newValue: "user-b:123",
    })));
    expect(result.current.body).toBe(saved.body);
  });

  it("does not throw on logout when storage cannot be accessed", () => {
    vi.spyOn(Storage.prototype, "key").mockImplementation(() => { throw new Error("blocked"); });
    localStorage.setItem("something", "unrelated");
    expect(() => clearMemoDrafts()).not.toThrow();
  });
});
