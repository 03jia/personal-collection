import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  requireUserMock,
  revalidatePathMock,
  createMemoMock,
  updateMemoMock,
  setMemoStatusMock,
  deleteMemoMock,
  listMemosMock,
  countMemosMock,
  listMemoTagsMock,
  listMemoDaysMock,
  getFirstMemoCreatedAtMock,
} = vi.hoisted(() => ({
  requireUserMock: vi.fn(async () => ({ id: "11111111-1111-4111-8111-111111111111" })),
  revalidatePathMock: vi.fn(),
  createMemoMock: vi.fn(),
  updateMemoMock: vi.fn(),
  setMemoStatusMock: vi.fn(),
  deleteMemoMock: vi.fn(),
  listMemosMock: vi.fn(),
  countMemosMock: vi.fn(),
  listMemoTagsMock: vi.fn(),
  listMemoDaysMock: vi.fn(),
  getFirstMemoCreatedAtMock: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));
vi.mock("@/server/auth/session", () => ({ requireUser: requireUserMock }));
vi.mock("@/server/db/memos", () => ({
  createMemo: createMemoMock,
  updateMemo: updateMemoMock,
  setMemoStatus: setMemoStatusMock,
  deleteMemo: deleteMemoMock,
  listMemos: listMemosMock,
  countMemos: countMemosMock,
  listMemoTags: listMemoTagsMock,
  listMemoDays: listMemoDaysMock,
  getFirstMemoCreatedAt: getFirstMemoCreatedAtMock,
}));

import {
  createMemoAction,
  deleteMemoAction,
  listMemosAction,
  getMemoSummaryAction,
  listMemoDaysAction,
  setMemoStatusAction,
  updateMemoAction,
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
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

describe("memos actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireUserMock.mockResolvedValue({ id: userId });
    createMemoMock.mockResolvedValue(memo);
    updateMemoMock.mockResolvedValue(memo);
    setMemoStatusMock.mockResolvedValue(memo);
    deleteMemoMock.mockResolvedValue(true);
    listMemosMock.mockResolvedValue([memo]);
    countMemosMock.mockResolvedValue(1);
    listMemoTagsMock.mockResolvedValue([{ name: "待办", count: 4 }]);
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
    countMemosMock.mockResolvedValueOnce(4).mockResolvedValueOnce(7).mockResolvedValueOnce(3);
    await expect(getMemoSummaryAction({ ...range, userId: "another-user", tag: "ignored" })).resolves.toEqual({
      ok: true, totals: { inbox: 4, done: 7, today: 3 }, tags: [{ name: "待办", count: 4 }],
    });
    expect(countMemosMock.mock.calls.map(([input]) => input)).toEqual([
      { userId, status: "inbox" }, { userId, status: "done" }, { userId, ...range },
    ]);
    expect(listMemoTagsMock).toHaveBeenCalledWith(userId);
    expect(listMemosMock).not.toHaveBeenCalled();
    requireUserMock.mockRejectedValueOnce(new Error("UNAUTHENTICATED"));
    await expect(getMemoSummaryAction(range)).resolves.toMatchObject({ ok: false, code: "UNAUTHENTICATED" });
    expect(countMemosMock).toHaveBeenCalledTimes(3);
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
