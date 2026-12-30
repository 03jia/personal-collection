import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  requireUserMock,
  revalidatePathMock,
  createMemoMock,
  syncMemoMock,
  updateMemoMock,
  setMemoStatusMock,
  setMemoPinnedMock,
  deleteMemoMock,
  renameMemoTagMock,
} = vi.hoisted(() => ({
  requireUserMock: vi.fn(
    async (): Promise<{ id: string; email?: string; isDemo?: boolean }> => ({
      id: "11111111-1111-4111-8111-111111111111",
    }),
  ),
  revalidatePathMock: vi.fn(),
  createMemoMock: vi.fn(),
  syncMemoMock: vi.fn(),
  updateMemoMock: vi.fn(),
  setMemoStatusMock: vi.fn(),
  setMemoPinnedMock: vi.fn(),
  deleteMemoMock: vi.fn(),
  renameMemoTagMock: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));
vi.mock("@/server/auth/session", async () => {
  const { assertWritableUser } = await import("@/server/auth/demo");
  return {
    requireUser: requireUserMock,
    requireWritableUser: async (expectedUserId: string) => {
      const user = await requireUserMock();
      if (user.id !== expectedUserId) throw new Error("ACCOUNT_CHANGED");
      return assertWritableUser(user);
    },
  };
});
vi.mock("@/server/db/memos", () => ({
  createMemo: createMemoMock,
  syncMemo: syncMemoMock,
  updateMemo: updateMemoMock,
  setMemoStatus: setMemoStatusMock,
  setMemoPinned: setMemoPinnedMock,
  deleteMemo: deleteMemoMock,
  renameMemoTag: renameMemoTagMock,
}));

import {
  createMemoAction,
  syncMemoAction,
  deleteMemoAction,
  setMemoStatusAction,
  setMemoPinnedAction,
  updateMemoAction,
  renameMemoTagAction,
} from "./actions";

const userId = "11111111-1111-4111-8111-111111111111";
const memoId = "22222222-2222-4222-8222-222222222222";
const memo = {
  id: memoId,
  userId,
  title: null,
  body: "测试",
  sourceUrl: null,
  tags: [],
  status: "inbox" as const,
  doneAt: null,
  pinnedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

describe("memos actions", () => {
  it("renames a tag only for the authenticated user and requested category", async () => {
    renameMemoTagMock.mockResolvedValue(2);
    await expect(renameMemoTagAction(userId, { type: "todo", from: " 阅读 ", to: " 学习 " })).resolves.toEqual({ ok: true, updated: 2 });
    expect(renameMemoTagMock).toHaveBeenCalledWith(userId, "todo", "阅读", "学习");
    expect(revalidatePathMock).toHaveBeenCalledWith("/memos");
  });

  it("validates renames, skips identical names and blocks expired sessions", async () => {
    for (const change of [{ type: "all" }, { from: " " }, { to: "字".repeat(21) }]) {
      await expect(renameMemoTagAction(userId, { type: "note", from: "阅读", to: "学习", ...change })).resolves.toMatchObject({ ok: false });
    }
    await expect(renameMemoTagAction(userId, { type: "note", from: "阅读", to: "阅读" })).resolves.toEqual({ ok: true, updated: 0 });
    requireUserMock.mockRejectedValueOnce(new Error("UNAUTHENTICATED"));
    await expect(renameMemoTagAction(userId, { type: "note", from: "阅读", to: "学习" })).resolves.toMatchObject({ ok: false, code: "UNAUTHENTICATED" });
    expect(renameMemoTagMock).not.toHaveBeenCalled();
  });
  it("uploads a local memo with its stable id, original time and authenticated owner", async () => {
    syncMemoMock.mockResolvedValue(memo);
    await expect(syncMemoAction({ clientId: memoId, expectedUserId: userId, createdAt: memo.createdAt,
      body: "本机记录", tags: ["本地"], status: "note" })).resolves.toEqual({ ok: true, memo });
    expect(syncMemoMock).toHaveBeenCalledWith({ id: memoId, userId, createdAt: new Date(memo.createdAt),
      title: null, body: "本机记录", tags: ["本地"], status: "note", sourceUrl: null });
  });

  it("never uploads an old account's local queue into the current account", async () => {
    await expect(syncMemoAction({ clientId: memoId, expectedUserId: memoId, createdAt: memo.createdAt,
      body: "其他账号的本机记录", tags: [], status: "note" })).resolves.toMatchObject({ ok: false, code: "UNAUTHENTICATED" });
    expect(syncMemoMock).not.toHaveBeenCalled();
  });

  it("validates the complete sync envelope and refuses foreign id collisions", async () => {
    const input = { clientId: memoId, expectedUserId: userId, createdAt: memo.createdAt, body: "记录", tags: [], status: "note" };
    for (const change of [{ clientId: "invalid" }, { expectedUserId: undefined }, { createdAt: "yesterday" }, { body: " " }, { status: "done" }]) {
      await expect(syncMemoAction({ ...input, ...change })).resolves.toMatchObject({ ok: false });
    }
    expect(syncMemoMock).not.toHaveBeenCalled();
    syncMemoMock.mockResolvedValue(null);
    await expect(syncMemoAction(input)).resolves.toMatchObject({ ok: false });
    requireUserMock.mockRejectedValueOnce(new Error("UNAUTHENTICATED"));
    await expect(syncMemoAction(input)).resolves.toMatchObject({ ok: false, code: "UNAUTHENTICATED" });
    expect(syncMemoMock).toHaveBeenCalledTimes(1);
  });
  it("pins a note for the authenticated user and returns the canonical pin timestamp", async () => {
    const pinned = { ...memo, status: "note", pinnedAt: "2026-12-01T01:00:00.000Z" };
    setMemoPinnedMock.mockResolvedValue(pinned);
    await expect(setMemoPinnedAction(userId, memoId, true)).resolves.toEqual({ ok: true, memo: pinned });
    expect(setMemoPinnedMock).toHaveBeenCalledWith(userId, memoId, true);
    expect(revalidatePathMock.mock.calls).toEqual([["/memos"]]);
  });

  it("validates pin actions and handles missing, foreign or no-longer-note records without mutation", async () => {
    for (const value of ["true", 1, null, undefined, {}]) {
      await expect(setMemoPinnedAction(userId, memoId, value)).resolves.toMatchObject({ ok: false });
    }
    await expect(setMemoPinnedAction(userId, "invalid", true)).resolves.toMatchObject({ ok: false });
    expect(setMemoPinnedMock).not.toHaveBeenCalled();
    setMemoPinnedMock.mockResolvedValue(null);
    await expect(setMemoPinnedAction(userId, memoId, false)).resolves.toMatchObject({ ok: false });
    expect(setMemoPinnedMock).toHaveBeenCalledWith(userId, memoId, false);
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("requires a live session for pin actions", async () => {
    requireUserMock.mockRejectedValueOnce(new Error("UNAUTHENTICATED"));
    await expect(setMemoPinnedAction(userId, memoId, true)).resolves.toMatchObject({ ok: false, code: "UNAUTHENTICATED" });
    expect(setMemoPinnedMock).not.toHaveBeenCalled();
  });
  it("creates ordinary notes by default and accepts an explicit pending action", async () => {
    await createMemoAction(userId, { body: "一个值得留下的想法" });
    expect(createMemoMock).toHaveBeenLastCalledWith(expect.objectContaining({ userId, status: "note" }));
    await createMemoAction(userId, { body: "试试这个想法", status: "inbox" });
    expect(createMemoMock).toHaveBeenLastCalledWith(expect.objectContaining({ userId, status: "inbox" }));
    createMemoMock.mockClear();
    for (const status of ["done", "other", 1]) {
      await expect(createMemoAction(userId, { body: "想法", status })).resolves.toMatchObject({ ok: false });
    }
    expect(createMemoMock).not.toHaveBeenCalled();
  });

  it("rejects conversion to a note", async () => {
    await expect(setMemoStatusAction(userId, memoId, "note")).resolves.toMatchObject({ ok: false });
    expect(setMemoStatusMock).not.toHaveBeenCalled();
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it.each(["note", "inbox", "done", "other"])("does not forward a stale edit status of %s to the database", async (status) => {
    await expect(updateMemoAction(userId, memoId, { body: "保留原始内容", tags: [], status })).resolves.toMatchObject({ ok: true });
    expect(updateMemoMock).toHaveBeenCalledWith(userId, memoId, { title: null, body: "保留原始内容", sourceUrl: null, tags: [] });
    expect(revalidatePathMock.mock.calls).toEqual([["/memos"]]);
  });

  beforeEach(() => {
    vi.clearAllMocks();
    requireUserMock.mockResolvedValue({ id: userId });
    createMemoMock.mockResolvedValue(memo);
    updateMemoMock.mockResolvedValue(memo);
    setMemoStatusMock.mockResolvedValue(memo);
    deleteMemoMock.mockResolvedValue(true);
  });

  it("returns UNAUTHENTICATED when the session is missing", async () => {
    requireUserMock.mockRejectedValue(new Error("UNAUTHENTICATED"));

    await expect(createMemoAction(userId, { body: "测试" })).resolves.toEqual({
      ok: false,
      code: "UNAUTHENTICATED",
      message: "登录状态已失效，请重新登录",
    });
  });

  it("rejects empty and oversized bodies", async () => {
    await expect(createMemoAction(userId, { body: "   " })).resolves.toMatchObject({ ok: false });
    await expect(createMemoAction(userId, { body: "x".repeat(5001) })).resolves.toMatchObject({
      ok: false,
    });
    expect(createMemoMock).not.toHaveBeenCalled();
  });

  it("rejects more than eight tags and tags longer than twenty characters on create and update", async () => {
    for (const tags of [Array.from({ length: 9 }, (_, index) => `标签${index}`), ["x".repeat(21)]]) {
      await expect(createMemoAction(userId, { body: "测试", tags })).resolves.toMatchObject({ ok: false });
      await expect(updateMemoAction(userId, memoId, { body: "测试", tags })).resolves.toMatchObject({ ok: false });
    }
    expect(createMemoMock).not.toHaveBeenCalled();
    expect(updateMemoMock).not.toHaveBeenCalled();
  });

  it("preserves hashtags in the body and saves only explicitly selected tags", async () => {
    await createMemoAction(userId, { body: "周一交水费 #待办", tags: ["  临时信息  "] });

    expect(createMemoMock).toHaveBeenCalledWith({
      userId,
      title: null,
      body: "周一交水费 #待办",
      sourceUrl: null,
      tags: ["临时信息"],
      status: "note",
    });
  });

  it("extracts and normalizes a source URL when it is omitted", async () => {
    const result = await createMemoAction(userId, { body: "看这篇 https://www.example.com/a/" });

    expect(result).toEqual({ ok: true, memo });
    expect(createMemoMock).toHaveBeenCalledWith({
      userId,
      title: null,
      body: "看这篇 https://www.example.com/a/",
      sourceUrl: "https://example.com/a",
      tags: [],
      status: "note",
    });
  });

  it("passes the authenticated user id to update, status and delete", async () => {
    await updateMemoAction(userId, memoId, { body: "改过", sourceUrl: null, tags: [] });
    await expect(setMemoStatusAction(userId, memoId, "done")).resolves.toEqual({ ok: true, memo });
    await deleteMemoAction(userId, memoId);

    expect(updateMemoMock).toHaveBeenCalledWith(userId, memoId, {
      title: null,
      body: "改过",
      sourceUrl: null,
      tags: [],
    });
    expect(setMemoStatusMock).toHaveBeenCalledWith(userId, memoId, "done");
    expect(deleteMemoMock).toHaveBeenCalledWith(userId, memoId);
  });

  it("validates the original editable fields and reports a stale edit without invalidating the page", async () => {
    const original = { title: null, body: "初始正文", sourceUrl: null, tags: ["旧标签"] };
    const input = { ...original, title: "新标题", original };
    await expect(updateMemoAction(userId, memoId, { ...input, original: { ...original, tags: undefined } }))
      .resolves.toMatchObject({ ok: false });
    expect(updateMemoMock).not.toHaveBeenCalled();
    updateMemoMock.mockResolvedValueOnce(null);
    await expect(updateMemoAction(userId, memoId, input)).resolves.toMatchObject({
      ok: false, conflict: true, message: expect.stringContaining("请先复制当前输入"),
    });
    expect(updateMemoMock).toHaveBeenCalledWith(userId, memoId, input);
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("rejects an invalid status before touching the database", async () => {
    await expect(setMemoStatusAction(userId, memoId, "archived")).resolves.toEqual({
      ok: false,
      message: "随记状态不正确",
    });
    expect(setMemoStatusMock).not.toHaveBeenCalled();
  });

  it("treats a missing row as a user-safe not-found result", async () => {
    updateMemoMock.mockResolvedValue(null);
    setMemoStatusMock.mockResolvedValue(null);
    deleteMemoMock.mockResolvedValue(false);
    await expect(updateMemoAction(userId, memoId, { body: "改过", sourceUrl: null, tags: [] })).resolves.toEqual({
      ok: false,
      message: "这条随记不存在或已删除",
    });
    await expect(setMemoStatusAction(userId, memoId, "done")).resolves.toEqual({
      ok: false,
      message: "这条随记不存在或已删除",
    });
    await expect(deleteMemoAction(userId, memoId)).resolves.toEqual({
      ok: false,
      message: "这条随记不存在或已删除",
    });
  });

  it.each(["create", "status", "delete"])("refreshes only memos after %s changes the inbox count", async (operation) => {
    if (operation === "create") await createMemoAction(userId, { body: "测试" });
    if (operation === "status") await setMemoStatusAction(userId, memoId, "done");
    if (operation === "delete") await deleteMemoAction(userId, memoId);
    expect(revalidatePathMock.mock.calls.map(([path]) => path)).toEqual(["/memos"]);
  });

  it("does not revalidate on a rejected write and keeps edits scoped to the memo page", async () => {
    deleteMemoMock.mockResolvedValueOnce(false);
    await deleteMemoAction(userId, memoId);
    expect(revalidatePathMock).not.toHaveBeenCalled();
    await updateMemoAction(userId, memoId, { body: "改过" });
    expect(revalidatePathMock.mock.calls).toEqual([["/memos"]]);
  });

  it("normalizes optional titles and rejects oversized titles on create, update and sync", async () => {
    await createMemoAction(userId, { title: "  周会纪要  ", body: "会议内容" });
    expect(createMemoMock).toHaveBeenLastCalledWith(expect.objectContaining({ title: "周会纪要" }));

    await createMemoAction(userId, { title: "   ", body: "空白标题归一化" });
    expect(createMemoMock).toHaveBeenLastCalledWith(expect.objectContaining({ title: null }));

    await updateMemoAction(userId, memoId, { title: " 更新标题 ", body: "正文" });
    expect(updateMemoMock).toHaveBeenLastCalledWith(userId, memoId, expect.objectContaining({ title: "更新标题" }));

    syncMemoMock.mockResolvedValue(memo);
    await syncMemoAction({
      clientId: memoId, expectedUserId: userId, createdAt: memo.createdAt,
      title: " 离线标题 ", body: "正文", tags: [], status: "note",
    });
    expect(syncMemoMock).toHaveBeenLastCalledWith(expect.objectContaining({ title: "离线标题" }));

    createMemoMock.mockClear();
    updateMemoMock.mockClear();
    syncMemoMock.mockClear();
    const tooLong = "标".repeat(121);
    await expect(createMemoAction(userId, { title: tooLong, body: "正文" })).resolves.toMatchObject({ ok: false });
    await expect(updateMemoAction(userId, memoId, { title: tooLong, body: "正文" })).resolves.toMatchObject({ ok: false });
    await expect(syncMemoAction({
      clientId: memoId, expectedUserId: userId, createdAt: memo.createdAt,
      title: tooLong, body: "正文", tags: [], status: "note",
    })).resolves.toMatchObject({ ok: false });
    expect(createMemoMock).not.toHaveBeenCalled();
    expect(updateMemoMock).not.toHaveBeenCalled();
    expect(syncMemoMock).not.toHaveBeenCalled();
  });

  it("blocks demo accounts from creating memos", async () => {
    requireUserMock.mockResolvedValueOnce({ id: userId, email: "demo@example.com", isDemo: true });
    await expect(createMemoAction(userId, { body: "演示写操作" })).resolves.toEqual({
      ok: false,
      code: "DEMO_READ_ONLY",
      message: "演示模式仅支持浏览，无法保存修改",
    });
    expect(createMemoMock).not.toHaveBeenCalled();
  });
});
