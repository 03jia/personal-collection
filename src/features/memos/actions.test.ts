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
  listMemosMock,
  countMemosMock,
  countMemoStatusesMock,
  listMemoTagsMock,
  listMemoDaysMock,
  getFirstMemoCreatedAtMock,
  renameMemoTagMock,
} = vi.hoisted(() => ({
  requireUserMock: vi.fn(async () => ({ id: "11111111-1111-4111-8111-111111111111" })),
  revalidatePathMock: vi.fn(),
  createMemoMock: vi.fn(),
  syncMemoMock: vi.fn(),
  updateMemoMock: vi.fn(),
  setMemoStatusMock: vi.fn(),
  setMemoPinnedMock: vi.fn(),
  deleteMemoMock: vi.fn(),
  listMemosMock: vi.fn(),
  countMemosMock: vi.fn(),
  countMemoStatusesMock: vi.fn(),
  listMemoTagsMock: vi.fn(),
  listMemoDaysMock: vi.fn(),
  getFirstMemoCreatedAtMock: vi.fn(),
  renameMemoTagMock: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));
vi.mock("@/server/auth/session", () => ({ requireUser: requireUserMock }));
vi.mock("@/server/db/memos", () => ({
  createMemo: createMemoMock,
  syncMemo: syncMemoMock,
  updateMemo: updateMemoMock,
  setMemoStatus: setMemoStatusMock,
  setMemoPinned: setMemoPinnedMock,
  deleteMemo: deleteMemoMock,
  listMemos: listMemosMock,
  countMemos: countMemosMock,
  countMemoStatuses: countMemoStatusesMock,
  listMemoTags: listMemoTagsMock,
  listMemoDays: listMemoDaysMock,
  getFirstMemoCreatedAt: getFirstMemoCreatedAtMock,
  renameMemoTag: renameMemoTagMock,
}));

import {
  createMemoAction,
  syncMemoAction,
  deleteMemoAction,
  listMemosAction,
  getMemoSummaryAction,
  listMemoDaysAction,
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
    await expect(renameMemoTagAction({ type: "todo", from: " 阅读 ", to: " 学习 " })).resolves.toEqual({ ok: true, updated: 2 });
    expect(renameMemoTagMock).toHaveBeenCalledWith(userId, "todo", "阅读", "学习");
    expect(revalidatePathMock).toHaveBeenCalledWith("/memos");
  });

  it("validates renames, skips identical names and blocks expired sessions", async () => {
    for (const change of [{ type: "all" }, { from: " " }, { to: "字".repeat(21) }]) {
      await expect(renameMemoTagAction({ type: "note", from: "阅读", to: "学习", ...change })).resolves.toMatchObject({ ok: false });
    }
    await expect(renameMemoTagAction({ type: "note", from: "阅读", to: "阅读" })).resolves.toEqual({ ok: true, updated: 0 });
    requireUserMock.mockRejectedValueOnce(new Error("UNAUTHENTICATED"));
    await expect(renameMemoTagAction({ type: "note", from: "阅读", to: "学习" })).resolves.toMatchObject({ ok: false, code: "UNAUTHENTICATED" });
    expect(renameMemoTagMock).not.toHaveBeenCalled();
  });
  it("uploads a local memo with its stable id, original time and authenticated owner", async () => {
    syncMemoMock.mockResolvedValue(memo);
    await expect(syncMemoAction({ clientId: memoId, expectedUserId: userId, createdAt: memo.createdAt,
      body: "本机记录", tags: ["本地"], status: "note" })).resolves.toEqual({ ok: true, memo });
    expect(syncMemoMock).toHaveBeenCalledWith({ id: memoId, userId, createdAt: new Date(memo.createdAt),
      body: "本机记录", tags: ["本地"], status: "note", sourceUrl: null });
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
    await expect(setMemoPinnedAction(memoId, true)).resolves.toEqual({ ok: true, memo: pinned });
    expect(setMemoPinnedMock).toHaveBeenCalledWith(userId, memoId, true);
    expect(revalidatePathMock.mock.calls).toEqual([["/memos"]]);
  });

  it("validates pin actions and handles missing, foreign or no-longer-note records without mutation", async () => {
    for (const value of ["true", 1, null, undefined, {}]) {
      await expect(setMemoPinnedAction(memoId, value)).resolves.toMatchObject({ ok: false });
    }
    await expect(setMemoPinnedAction("invalid", true)).resolves.toMatchObject({ ok: false });
    expect(setMemoPinnedMock).not.toHaveBeenCalled();
    setMemoPinnedMock.mockResolvedValue(null);
    await expect(setMemoPinnedAction(memoId, false)).resolves.toMatchObject({ ok: false });
    expect(setMemoPinnedMock).toHaveBeenCalledWith(userId, memoId, false);
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("requires a live session for pin actions", async () => {
    requireUserMock.mockRejectedValueOnce(new Error("UNAUTHENTICATED"));
    await expect(setMemoPinnedAction(memoId, true)).resolves.toMatchObject({ ok: false, code: "UNAUTHENTICATED" });
    expect(setMemoPinnedMock).not.toHaveBeenCalled();
  });
  it("creates ordinary notes by default and accepts an explicit pending action", async () => {
    await createMemoAction({ body: "一个值得留下的想法" });
    expect(createMemoMock).toHaveBeenLastCalledWith(expect.objectContaining({ userId, status: "note" }));
    await createMemoAction({ body: "试试这个想法", status: "inbox" });
    expect(createMemoMock).toHaveBeenLastCalledWith(expect.objectContaining({ userId, status: "inbox" }));
    createMemoMock.mockClear();
    for (const status of ["done", "other", 1]) {
      await expect(createMemoAction({ body: "想法", status })).resolves.toMatchObject({ ok: false });
    }
    expect(createMemoMock).not.toHaveBeenCalled();
  });

  it("rejects conversion to a note while keeping note queries available", async () => {
    await expect(setMemoStatusAction(memoId, "note")).resolves.toMatchObject({ ok: false });
    expect(setMemoStatusMock).not.toHaveBeenCalled();
    expect(revalidatePathMock).not.toHaveBeenCalled();
    await listMemosAction({ status: "note", offset: 0 });
    expect(listMemosMock).toHaveBeenCalledWith({ userId, status: "note", offset: 0, limit: 20 });
  });

  it.each(["note", "inbox", "done", "other"])("does not forward a stale edit status of %s to the database", async (status) => {
    await expect(updateMemoAction(memoId, { body: "保留原始内容", tags: [], status })).resolves.toMatchObject({ ok: true });
    expect(updateMemoMock).toHaveBeenCalledWith(userId, memoId, { body: "保留原始内容", sourceUrl: null, tags: [] });
    expect(revalidatePathMock.mock.calls).toEqual([["/memos"]]);
  });

  beforeEach(() => {
    vi.clearAllMocks();
    requireUserMock.mockResolvedValue({ id: userId });
    createMemoMock.mockResolvedValue(memo);
    updateMemoMock.mockResolvedValue(memo);
    setMemoStatusMock.mockResolvedValue(memo);
    deleteMemoMock.mockResolvedValue(true);
    listMemosMock.mockResolvedValue([memo]);
    countMemosMock.mockResolvedValue(1);
    listMemoTagsMock.mockResolvedValue([{ type: "todo", name: "待办", count: 4 }]);
    listMemoDaysMock.mockResolvedValue([{ date: "2026-11-29", inbox: 2, total: 5 }]);
    getFirstMemoCreatedAtMock.mockResolvedValue("2026-10-13T16:30:00.000Z");
  });

  it("authenticates monthly statistics and ignores client supplied ownership and filters", async () => {
    const input = { createdFrom: "2026-10-31T16:00:00.000Z", createdBefore: "2026-11-30T16:00:00.000Z", timeZone: "Asia/Shanghai" };
    await expect(listMemoDaysAction({ ...input, userId: "other", status: "done", tag: "忽略" })).resolves.toEqual({ ok: true, days: [{ date: "2026-11-29", inbox: 2, total: 5 }], firstCreatedAt: "2026-10-13T16:30:00.000Z" });
    expect(listMemoDaysMock).toHaveBeenCalledWith({ ...input, userId });
    expect(getFirstMemoCreatedAtMock).toHaveBeenCalledWith(userId);
    requireUserMock.mockRejectedValueOnce(new Error("UNAUTHENTICATED"));
    await expect(listMemoDaysAction(input)).resolves.toMatchObject({ ok: false, code: "UNAUTHENTICATED" });
    expect(listMemoDaysMock).toHaveBeenCalledTimes(1);
    expect(getFirstMemoCreatedAtMock).toHaveBeenCalledTimes(1);
  });

  it("rejects invalid time zones, incomplete or overly large statistics ranges", async () => {
    const input = { createdFrom: "2026-11-01T00:00:00Z", createdBefore: "2026-12-01T00:00:00Z", timeZone: "UTC" };
    for (const change of [{ timeZone: "invalid/zone" }, { createdBefore: "2027-01-01T00:00:00Z" }, { createdBefore: input.createdFrom }, { createdFrom: "yesterday" }, { timeZone: undefined }]) {
      await expect(listMemoDaysAction({ ...input, ...change })).resolves.toMatchObject({ ok: false });
    }
    expect(listMemoDaysMock).not.toHaveBeenCalled();
    expect(getFirstMemoCreatedAtMock).not.toHaveBeenCalled();
  });

  it("returns a null calendar boundary when the current user has no memos", async () => {
    listMemoDaysMock.mockResolvedValue([]);
    getFirstMemoCreatedAtMock.mockResolvedValue(null);
    await expect(listMemoDaysAction({ createdFrom: "2026-11-01T00:00:00Z", createdBefore: "2026-12-01T00:00:00Z", timeZone: "UTC" })).resolves.toEqual({ ok: true, days: [], firstCreatedAt: null });
  });

  it("returns UNAUTHENTICATED when the session is missing", async () => {
    requireUserMock.mockRejectedValue(new Error("UNAUTHENTICATED"));

    await expect(createMemoAction({ body: "测试" })).resolves.toEqual({
      ok: false,
      code: "UNAUTHENTICATED",
      message: "登录状态已失效，请重新登录",
    });
  });

  it("rejects empty and oversized bodies", async () => {
    await expect(createMemoAction({ body: "   " })).resolves.toMatchObject({ ok: false });
    await expect(createMemoAction({ body: "x".repeat(5001) })).resolves.toMatchObject({
      ok: false,
    });
    expect(createMemoMock).not.toHaveBeenCalled();
  });

  it("rejects more than eight tags and tags longer than twenty characters on create and update", async () => {
    for (const tags of [Array.from({ length: 9 }, (_, index) => `标签${index}`), ["x".repeat(21)]]) {
      await expect(createMemoAction({ body: "测试", tags })).resolves.toMatchObject({ ok: false });
      await expect(updateMemoAction(memoId, { body: "测试", tags })).resolves.toMatchObject({ ok: false });
    }
    expect(createMemoMock).not.toHaveBeenCalled();
    expect(updateMemoMock).not.toHaveBeenCalled();
  });

  it("preserves hashtags in the body and saves only explicitly selected tags", async () => {
    await createMemoAction({ body: "周一交水费 #待办", tags: ["  临时信息  "] });

    expect(createMemoMock).toHaveBeenCalledWith({
      userId,
      body: "周一交水费 #待办",
      sourceUrl: null,
      tags: ["临时信息"],
      status: "note",
    });
  });

  it("extracts and normalizes a source URL when it is omitted", async () => {
    const result = await createMemoAction({ body: "看这篇 https://www.example.com/a/" });

    expect(result).toEqual({ ok: true, memo });
    expect(createMemoMock).toHaveBeenCalledWith({
      userId,
      body: "看这篇 https://www.example.com/a/",
      sourceUrl: "https://example.com/a",
      tags: [],
      status: "note",
    });
  });

  it("passes the authenticated user id to update, status, delete and list", async () => {
    await updateMemoAction(memoId, { body: "改过", sourceUrl: null, tags: [] });
    await setMemoStatusAction(memoId, "done");
    await deleteMemoAction(memoId);
    await listMemosAction({ status: "inbox", offset: 0 });

    expect(updateMemoMock).toHaveBeenCalledWith(userId, memoId, {
      body: "改过",
      sourceUrl: null,
      tags: [],
    });
    expect(setMemoStatusMock).toHaveBeenCalledWith(userId, memoId, "done");
    expect(deleteMemoMock).toHaveBeenCalledWith(userId, memoId);
    expect(listMemosMock).toHaveBeenCalledWith({
      userId,
      status: "inbox",
      offset: 0,
      limit: 20,
    });
  });

  it("rejects an invalid status before touching the database", async () => {
    await expect(setMemoStatusAction(memoId, "archived")).resolves.toEqual({
      ok: false,
      message: "随记状态不正确",
    });
    expect(setMemoStatusMock).not.toHaveBeenCalled();
  });

  it("passes validated filters to both queries and ignores a client supplied user id", async () => {
    const result = await listMemosAction({
      userId: "another-user",
      status: "done",
      q: "  水费  ",
      tag: "待办",
      offset: 20,
    });
    expect(result).toEqual({ ok: true, items: [memo], total: 1 });
    expect(listMemosMock).toHaveBeenCalledWith({
      userId, status: "done", q: "水费", tag: "待办", offset: 20, limit: 20,
    });
    expect(countMemosMock).toHaveBeenCalledWith({
      userId, status: "done", q: "水费", tag: "待办", offset: 20,
    });
  });

  it("rejects malformed filters without querying", async () => {
    for (const filters of [{ q: 12 }, { tag: "" }, { tag: "x".repeat(21) }, { offset: -1 }]) {
      await expect(listMemosAction({ status: "inbox", offset: 0, ...filters })).resolves.toMatchObject({ ok: false });
    }
    expect(listMemosMock).not.toHaveBeenCalled();
    expect(countMemosMock).not.toHaveBeenCalled();
  });

  it.each([
    { q: "x".repeat(121), offset: 0 },
    { offset: 100001 },
    { offset: Number.MAX_SAFE_INTEGER },
    { offset: Infinity },
    { offset: 0.5 },
  ])("rejects queries exceeding the server budget before database access: %j", async (input) => {
    await expect(listMemosAction(input)).resolves.toMatchObject({ ok: false });
    expect(listMemosMock).not.toHaveBeenCalled();
    expect(countMemosMock).not.toHaveBeenCalled();
  });

  it.each([0, 100000])("accepts the query boundaries with trimmed 120-character search and offset %i", async (offset) => {
    const q = "测".repeat(120);
    await expect(listMemosAction({ q: `  ${q}  `, offset })).resolves.toMatchObject({ ok: true });
    expect(listMemosMock).toHaveBeenCalledWith({ userId, q, offset, limit: 20 });
    expect(countMemosMock).toHaveBeenCalledWith({ userId, q, offset });
  });

  it("explains how to recover from a search or pagination limit without exposing input", async () => {
    await expect(listMemosAction({ q: "x".repeat(121), offset: 0 })).resolves.toEqual({
      ok: false, message: "搜索内容最多 120 字符，请缩短后重试",
    });
    await expect(listMemosAction({ offset: 100001 })).resolves.toEqual({
      ok: false, message: "已达到列表浏览上限，请按日期、标签或关键词缩小范围后重试",
    });
    expect(listMemosMock).not.toHaveBeenCalled();
    expect(countMemosMock).not.toHaveBeenCalled();
  });

  it("supports all-status and today queries with a validated half-open date range", async () => {
    const range = { createdFrom: "2026-11-28T16:00:00.000Z", createdBefore: "2026-11-29T16:00:00.000Z" };
    await listMemosAction({ offset: 0 });
    expect(listMemosMock).toHaveBeenLastCalledWith({ userId, offset: 0, limit: 20 });
    await listMemosAction({ ...range, tag: "待办", offset: 20 });
    expect(listMemosMock).toHaveBeenLastCalledWith({ userId, ...range, tag: "待办", offset: 20, limit: 20 });
    expect(countMemosMock).toHaveBeenLastCalledWith({ userId, ...range, tag: "待办", offset: 20 });
  });

  it("rejects incomplete, invalid and reversed date ranges before querying", async () => {
    const start = "2026-11-28T16:00:00.000Z";
    for (const range of [
      { createdFrom: start },
      { createdBefore: start },
      { createdFrom: "yesterday", createdBefore: start },
      { createdFrom: start, createdBefore: start },
      { createdFrom: "2026-11-29T16:00:00.000Z", createdBefore: start },
    ]) {
      await expect(listMemosAction({ ...range, offset: 0 })).resolves.toMatchObject({ ok: false });
      await expect(getMemoSummaryAction(range)).resolves.toMatchObject({ ok: false });
    }
    expect(listMemosMock).not.toHaveBeenCalled();
    expect(countMemosMock).not.toHaveBeenCalled();
  });

  it("returns unfiltered sidebar counts and tags for only the authenticated user", async () => {
    const range = { createdFrom: "2026-11-28T16:00:00.000Z", createdBefore: "2026-11-29T16:00:00.000Z" };
    countMemoStatusesMock.mockResolvedValueOnce({ note: 6, inbox: 4, done: 7 });
    countMemosMock.mockResolvedValueOnce(3);
    await expect(getMemoSummaryAction({ ...range, userId: "another-user", tag: "ignored" })).resolves.toEqual({
      ok: true, totals: { note: 6, inbox: 4, done: 7, today: 3 }, tags: [{ type: "todo", name: "待办", count: 4 }],
    });
    expect(countMemoStatusesMock).toHaveBeenCalledWith(userId);
    expect(countMemosMock.mock.calls.map(([input]) => input)).toEqual([{ userId, ...range }]);
    expect(listMemoTagsMock).toHaveBeenCalledWith(userId);
    expect(listMemosMock).not.toHaveBeenCalled();
    requireUserMock.mockRejectedValueOnce(new Error("UNAUTHENTICATED"));
    await expect(getMemoSummaryAction(range)).resolves.toMatchObject({ ok: false, code: "UNAUTHENTICATED" });
    expect(countMemoStatusesMock).toHaveBeenCalledTimes(1);
    expect(countMemosMock).toHaveBeenCalledTimes(1);
  });

  it("treats a missing row as a user-safe not-found result", async () => {
    updateMemoMock.mockResolvedValue(null);
    setMemoStatusMock.mockResolvedValue(null);
    deleteMemoMock.mockResolvedValue(false);
    await expect(updateMemoAction(memoId, { body: "改过", sourceUrl: null, tags: [] })).resolves.toEqual({
      ok: false,
      message: "这条随记不存在或已删除",
    });
    await expect(setMemoStatusAction(memoId, "done")).resolves.toEqual({
      ok: false,
      message: "这条随记不存在或已删除",
    });
    await expect(deleteMemoAction(memoId)).resolves.toEqual({
      ok: false,
      message: "这条随记不存在或已删除",
    });
  });

  it.each(["create", "status", "delete"])("refreshes both sidebar pages after %s changes the inbox count", async (operation) => {
    if (operation === "create") await createMemoAction({ body: "测试" });
    if (operation === "status") await setMemoStatusAction(memoId, "done");
    if (operation === "delete") await deleteMemoAction(memoId);
    expect(revalidatePathMock.mock.calls.map(([path]) => path)).toEqual(["/memos", "/sites", "/skills"]);
  });

  it("does not revalidate on a rejected write and keeps edits scoped to the memo page", async () => {
    deleteMemoMock.mockResolvedValueOnce(false);
    await deleteMemoAction(memoId);
    expect(revalidatePathMock).not.toHaveBeenCalled();
    await updateMemoAction(memoId, { body: "改过" });
    expect(revalidatePathMock.mock.calls).toEqual([["/memos"]]);
  });
});
