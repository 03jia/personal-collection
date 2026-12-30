import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IDBFactory, IDBIndex, IDBKeyRange, IDBObjectStore } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { Memo } from "@/server/db/memos";
import { syncMemoAction } from "../actions";
import { addLocalMemo, countLocalMemos, listLocalMemos, recordSyncFailure } from "../local-outbox";
import { MemosView } from "./memos-view";

vi.mock("@/features/collection/components/collection-shell", () => ({
  CollectionShell: ({ children, tools, primary }: { children: ReactNode; tools?: ReactNode; primary: { label: string; onClick: () => void } }) =>
    <div>{tools}<button type="button" onClick={primary.onClick}>{primary.label}</button>{children}</div>,
}));
vi.mock("../use-url-state", () => ({ useMemoUrlState: () => ({ state: { view: "all", q: "" }, update: vi.fn() }) }));
vi.mock("../actions", () => ({ syncMemoAction: vi.fn(),
  deleteMemoAction: vi.fn(), updateMemoAction: vi.fn(), setMemoStatusAction: vi.fn(), setMemoPinnedAction: vi.fn() }));
vi.mock("../reads", () => ({
  readMemoSummary: vi.fn(() => new Promise(() => {})),
  readMemos: vi.fn(() => new Promise(() => {})),
  readMemoDays: vi.fn(),
}));
vi.mock("@/lib/action-feedback", () => ({ notifyFailure: vi.fn() }));
const userId = "11111111-1111-4111-8111-111111111111";
const props = { userId, email: "test@example.com", settings: { displayName: null, avatarUrl: null },
  initialItems: [] as Memo[], initialInboxTotal: 0, initialDoneTotal: 0, initialTags: [] };

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  vi.stubGlobal("indexedDB", new IDBFactory());
  vi.stubGlobal("IDBKeyRange", IDBKeyRange);
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  vi.mocked(syncMemoAction).mockReturnValue(new Promise(() => {}));
});
afterEach(() => vi.restoreAllMocks());

/** 从 Dock「写随记」打开便签编辑器，返回笔记正文输入框。 */
async function openComposer() {
  await userEvent.setup().click(screen.getByRole("button", { name: "写随记" }));
  return screen.getByRole("textbox", { name: "笔记正文" });
}

describe("local capture and cloud feedback", () => {
  it("立即同步不受自动重试时间限制，但只提交一次", async () => {
    const saved = await addLocalMemo(userId, { body: "等待用户重试", tags: [], status: "note" });
    await recordSyncFailure(userId, saved.id, "请稍后重试", "UNKNOWN", 6, Date.now() + 60_000);
    render(<MemosView {...props} />);
    await screen.findByText("等待用户重试");
    expect(syncMemoAction).not.toHaveBeenCalled();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /^同步状态/ }));
    await user.click(screen.getByRole("button", { name: "立即同步" }));
    await waitFor(() => expect(syncMemoAction).toHaveBeenCalledTimes(1));
    expect(syncMemoAction).toHaveBeenCalledWith(expect.objectContaining({ clientId: saved.id }));
    expect(screen.getByRole("button", { name: /^同步状态/ })).toHaveFocus();
  });

  it("一行损坏时仍上传正常行，保留损坏原件并仅导出当前账号可恢复的字段", async () => {
    const valid = await addLocalMemo(userId, { body: "正常记录", tags: [], status: "note" });
    const damaged = { ...valid, id: crypto.randomUUID(), body: "待恢复", tags: "旧格式", unknown: "未知字段" };
    const otherId = "22222222-2222-4222-8222-222222222222";
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open("pc.memos.outbox.v1", 1);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction("pending", "readwrite");
        const store = tx.objectStore("pending");
        store.add({ memo: damaged });
        store.add({ memo: { ...damaged, userId: otherId, body: "其他账号" } });
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
      open.onerror = () => reject(open.error);
    });
    // 模拟损坏的索引返回了另一个账号的记录。读取时仍应再次校验归属。
    vi.spyOn(IDBIndex.prototype, "getAll").mockImplementation(function (this: IDBIndex) {
      return this.objectStore.getAll();
    });
    vi.mocked(syncMemoAction).mockResolvedValue({ ok: true, memo: valid });
    let exported!: Blob;
    vi.stubGlobal("URL", class extends URL {
      static createObjectURL(blob: Blob) { exported = blob; return "blob:local-backup"; }
      static revokeObjectURL() {}
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(<MemosView {...props} />);
    await waitFor(() => expect(syncMemoAction).toHaveBeenCalledTimes(1));
    await waitFor(async () => expect(await countLocalMemos(userId)).toBe(1));
    expect(syncMemoAction).toHaveBeenCalledWith(expect.objectContaining({ clientId: valid.id }));
    expect(screen.queryByText("已全部同步云端")).toBeNull();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /^同步状态/ }));
    expect(screen.getByRole("alert")).toHaveTextContent("1 条本机记录格式异常");
    expect(screen.getByRole("alert")).toHaveTextContent("无法确认所属账号");
    await user.click(screen.getByRole("button", { name: "导出本机备份" }));
    await waitFor(() => expect(exported).toBeDefined());
    expect(screen.getByRole("button", { name: /^同步状态/ })).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("group", { name: "本机与云端同步" })).toBeNull();
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.readAsText(exported);
    });
    expect(JSON.parse(text)).toMatchObject({
      records: [],
      damagedRecords: [{ userId, body: "待恢复", id: damaged.id }],
    });
    expect(text).not.toMatch(/其他账号|未知字段/);
    expect(await countLocalMemos(userId)).toBe(1);
    expect(await countLocalMemos(otherId)).toBe(1);
  });

  it("shows the saved memo immediately, accepts another draft, then marks cloud acknowledgement without stealing focus", async () => {
    let finish!: (result: Awaited<ReturnType<typeof syncMemoAction>>) => void;
    vi.mocked(syncMemoAction).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    render(<MemosView {...props} />);
    const field = await openComposer();
    fireEvent.change(field, { target: { value: "第一条先显示" } });
    await userEvent.setup().click(screen.getByRole("button", { name: "保存笔记" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "写随记" })).toBeNull());
    expect(screen.getByText("第一条先显示")).toBeInTheDocument();
    expect(await screen.findByRole("status", { name: "本机已保存 · 正在同步" })).toBeInTheDocument();
    const nextField = await openComposer();
    expect(nextField).toHaveValue("");
    fireEvent.change(nextField, { target: { value: "第二条还在写" } });
    nextField.focus();
    const local = (await listLocalMemos(userId))[0].memo;
    await act(async () => finish({ ok: true, memo: local }));
    await waitFor(() => expect(screen.getByText("已同步云端", { exact: true })).toBeInTheDocument());
    expect(nextField).toHaveValue("第二条还在写");
    expect(nextField).toHaveFocus();
    expect(screen.getAllByText("第一条先显示")).toHaveLength(1);
  });

  it("keeps a failed upload visible and retries its original id without disturbing the next draft", async () => {
    vi.mocked(syncMemoAction).mockRejectedValueOnce(new Error("offline"));
    render(<MemosView {...props} />);
    const field = await openComposer();
    fireEvent.change(field, { target: { value: "需要重新同步" } });
    await userEvent.setup().click(screen.getByRole("button", { name: "保存笔记" }));
    expect(await screen.findByRole("status", { name: "本机已保存 · 云端同步失败" })).toBeInTheDocument();
    const local = (await listLocalMemos(userId))[0].memo;
    const nextField = await openComposer();
    expect(nextField).toHaveValue("");
    fireEvent.change(nextField, { target: { value: "保留下一条" } });
    vi.mocked(syncMemoAction).mockResolvedValue({ ok: true, memo: local });
    await userEvent.setup().click(screen.getByRole("button", { name: "重新同步：需要重新同步" }));
    await waitFor(() => expect(screen.getByText("已同步云端", { exact: true })).toBeInTheDocument());
    expect(syncMemoAction).toHaveBeenLastCalledWith(expect.objectContaining({ clientId: local.id }));
    expect(nextField).toHaveValue("保留下一条");
  });

  it("restores unsynced memos while offline without mislabelling them as cloud saved", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await addLocalMemo(userId, { body: "上次没上传完", tags: ["离线"], status: "note" });
    render(<MemosView {...props} />);
    expect(await screen.findByText("上次没上传完")).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "仅本机保存 · 等待同步" })).toBeInTheDocument();
    expect(screen.queryByText("已全部同步云端")).not.toBeInTheDocument();
    expect(screen.getByText("上次没上传完").closest(".memo-local .memo-compact-list")).toBeTruthy();
    expect(screen.getByRole("button", { name: "置顶笔记" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "筛选标签 离线" })).toBeDisabled();
    const localCard = within(screen.getByText("上次没上传完").closest("article")!);
    expect(localCard.getByRole("button", { name: "编辑" })).toBeDisabled();
    expect(localCard.getByRole("button", { name: "删除" })).toBeDisabled();
    const user = userEvent.setup();
    await user.click(localCard.getByRole("button", { name: /查看随记全文/ }));
    const reader = within(screen.getByRole("dialog", { name: "笔记" }));
    expect(reader.getByText("上次没上传完")).toBeVisible();
    expect(reader.getByText("仅本机")).toBeVisible();
    for (const name of ["置顶", "编辑", "删除"]) expect(reader.getByRole("button", { name })).toBeDisabled();
    await user.click(reader.getByRole("button", { name: "复制原文" }));
    expect(await navigator.clipboard.readText()).toBe("上次没上传完");
    expect(syncMemoAction).not.toHaveBeenCalled();
  });

  it("does not clear the editor when the local transaction aborts", async () => {
    render(<MemosView {...props} />);
    await waitFor(() => expect(screen.getByText("已全部同步云端")).toBeInTheDocument());
    const add = IDBObjectStore.prototype.add;
    vi.spyOn(IDBObjectStore.prototype, "add").mockImplementationOnce(function (this: IDBObjectStore, ...args) {
      const request = add.apply(this, args);
      this.transaction.abort();
      return request;
    });
    const field = await openComposer();
    fireEvent.change(field, { target: { value: "本机也失败时保留" } });
    await userEvent.setup().click(screen.getByRole("button", { name: "保存笔记" }));
    await waitFor(() => expect(field).toBeEnabled());
    expect(screen.getByRole("dialog", { name: "写随记" })).toBeVisible();
    expect(field).toHaveValue("本机也失败时保留");
    expect(await listLocalMemos(userId)).toEqual([]);
    expect(syncMemoAction).not.toHaveBeenCalled();
  });

  it("backs up only the current account's pending records", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await addLocalMemo(userId, { body: "当前账号的备份", tags: [], status: "note" });
    await addLocalMemo("22222222-2222-4222-8222-222222222222", { body: "另一个账号的内容", tags: [], status: "note" });
    let exported!: Blob;
    vi.stubGlobal("URL", class extends URL {
      static createObjectURL(blob: Blob) { exported = blob; return "blob:local-backup"; }
      static revokeObjectURL() {}
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(<MemosView {...props} />);
    await userEvent.setup().click(screen.getByRole("button", { name: /^同步状态/ }));
    await userEvent.setup().click(await screen.findByRole("button", { name: "导出本机备份" }));
    await waitFor(() => expect(exported).toBeDefined());
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.readAsText(exported);
    });
    expect(JSON.parse(text).records).toEqual([expect.objectContaining({ userId, body: "当前账号的备份" })]);
    expect(text).not.toContain("另一个账号的内容");
  });
});
