import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readMemos } from "@/features/memos/reads";
import { GET } from "./route";

const {
  datasetMock,
  requireUserMock,
  listMemosMock,
  countMemosMock,
  countMemoTotalsMock,
  listMemoTagsMock,
  listMemoDaysMock,
  getFirstMemoCreatedAtMock,
} = vi.hoisted(() => ({
  datasetMock: vi.fn(),
  requireUserMock: vi.fn(),
  listMemosMock: vi.fn(),
  countMemosMock: vi.fn(),
  countMemoTotalsMock: vi.fn(),
  listMemoTagsMock: vi.fn(),
  listMemoDaysMock: vi.fn(),
  getFirstMemoCreatedAtMock: vi.fn(),
}));

const { limit } = vi.hoisted(() => ({ limit: vi.fn() }));
vi.mock("@/server/db/client", () => ({
  getDb: () => ({
    select() { return this; },
    from() { return this; },
    where() { return this; },
    orderBy() { return this; },
    limit,
  }),
}));

vi.mock("@/server/auth/session", () => ({ requireUser: requireUserMock }));
vi.mock("@/server/db/memos", () => ({
  listMemoDataset: datasetMock,
  listMemos: listMemosMock,
  countMemos: countMemosMock,
  countMemoTotals: countMemoTotalsMock,
  listMemoTags: listMemoTagsMock,
  listMemoDays: listMemoDaysMock,
  getFirstMemoCreatedAt: getFirstMemoCreatedAtMock,
}));

const userId = "11111111-1111-4111-8111-111111111111";
const staleId = "22222222-2222-4222-8222-222222222222";
const origin = "https://example.test";
const route = origin + "/api/memos";
const memo = {
  id: staleId,
  userId,
  body: "测试",
  sourceUrl: null,
  tags: [],
  status: "inbox",
  doneAt: null,
  pinnedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

function get(mode: string, input: unknown, expectedUserId = userId) {
  return GET(new Request(route, {
    headers: { "X-Collection-Query": encodeURIComponent(JSON.stringify({ mode, input, expectedUserId })) },
  }));
}

const callMemoList = async (input: unknown) => (await get("list", input)).json();
const callMemoSummary = async (input: unknown) => (await get("summary", input)).json();
const callMemoDays = async (input: unknown) => (await get("days", input)).json();

describe("GET /api/memos", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    requireUserMock.mockResolvedValue({ id: userId });
    listMemosMock.mockResolvedValue([memo]);
    countMemosMock.mockResolvedValue(1);
    listMemoTagsMock.mockResolvedValue([{ type: "todo", name: "待办", count: 4 }]);
    listMemoDaysMock.mockResolvedValue([{ date: "2026-11-29", inbox: 2, total: 5 }]);
    getFirstMemoCreatedAtMock.mockResolvedValue("2026-10-13T16:30:00.000Z");
  });

  afterEach(() => vi.unstubAllGlobals());

  it.each([2000, 2001])("loads one extra row to detect overflow at %i records", async (size) => {
    const db = await vi.importActual<typeof import("@/server/db/memos")>("@/server/db/memos");
    limit.mockResolvedValue(Array(size).fill({ ...memo, createdAt: new Date(), updatedAt: new Date() }));
    const result = await db.listMemoDataset(userId);
    expect(limit).toHaveBeenCalledWith(2001);
    if (size === 2000) expect(result).toHaveLength(size);
    else expect(result).toBeNull();
  });

  it.each([true, false])("returns a private dataset or overflow marker, overflow=%s", async (overflow) => {
    const items = overflow ? null : [memo];
    datasetMock.mockResolvedValue(items);
    const response = await get("dataset", undefined);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ ok: true, items, fetchedAt: expect.any(Number) });
    expect(datasetMock).toHaveBeenCalledWith(userId);
  });

  it.each(["dataset", "list", "summary", "days"])("returns a private 401 before the %s query when the view belongs to an older session", async (mode) => {
    const response = await get(mode, {}, staleId);
    expect(response.status).toBe(401);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    await expect(response.json()).resolves.toMatchObject({ ok: false, code: "UNAUTHENTICATED" });
    expect(datasetMock).not.toHaveBeenCalled();
    expect(listMemosMock).not.toHaveBeenCalled();
    expect(countMemosMock).not.toHaveBeenCalled();
    expect(countMemoTotalsMock).not.toHaveBeenCalled();
    expect(listMemoTagsMock).not.toHaveBeenCalled();
    expect(listMemoDaysMock).not.toHaveBeenCalled();
    expect(getFirstMemoCreatedAtMock).not.toHaveBeenCalled();
  });

  it("requires an account binding", async () => {
    const response = await get("list", { offset: 0 }, "");
    expect(response.status).toBe(400);
    expect(listMemosMock).not.toHaveBeenCalled();
  });

  it("reads a private memo query over GET without putting search in the URL", async () => {
    const transport = vi.fn((path: string, init: RequestInit) => GET(new Request(new URL(path, origin), init)));
    vi.stubGlobal("fetch", transport);
    await expect(readMemos({ q: "水费", offset: 0 }, userId)).resolves.toEqual({ ok: true, items: [memo], total: 1 });
    expect(transport).toHaveBeenCalledWith("/api/memos", expect.objectContaining({ method: "GET", cache: "no-store" }));
    expect(listMemosMock).toHaveBeenCalledWith({ userId, q: "水费", offset: 0, limit: 20 });
    expect((await get("list", { offset: 0 })).headers.get("Cache-Control")).toBe("private, no-store");
  });

  it.each(["note", "inbox", "done"])("reads %s records for the current account", async (status) => {
    await expect(callMemoList({ status, offset: 0 })).resolves.toMatchObject({ ok: true });
    expect(listMemosMock).toHaveBeenCalledWith({ userId, status, offset: 0, limit: 20 });
  });

  it("authenticates monthly statistics and ignores client supplied ownership and filters", async () => {
    const input = { createdFrom: "2026-10-31T16:00:00.000Z", createdBefore: "2026-11-30T16:00:00.000Z", timeZone: "Asia/Shanghai" };
    await expect(callMemoDays({ ...input, userId: "other", status: "done", tag: "忽略" })).resolves.toEqual({ ok: true, days: [{ date: "2026-11-29", inbox: 2, total: 5 }], firstCreatedAt: "2026-10-13T16:30:00.000Z" });
    expect(listMemoDaysMock).toHaveBeenCalledWith({ ...input, userId });
    expect(getFirstMemoCreatedAtMock).toHaveBeenCalledWith(userId);
    requireUserMock.mockRejectedValueOnce(new Error("UNAUTHENTICATED"));
    await expect(callMemoDays(input)).resolves.toMatchObject({ ok: false, code: "UNAUTHENTICATED" });
    expect(listMemoDaysMock).toHaveBeenCalledTimes(1);
    expect(getFirstMemoCreatedAtMock).toHaveBeenCalledTimes(1);
  });

  it("rejects invalid time zones, incomplete or overly large statistics ranges", async () => {
    const input = { createdFrom: "2026-11-01T00:00:00Z", createdBefore: "2026-12-01T00:00:00Z", timeZone: "UTC" };
    for (const change of [{ timeZone: "invalid/zone" }, { createdBefore: "2027-01-01T00:00:00Z" }, { createdBefore: input.createdFrom }, { createdFrom: "yesterday" }, { timeZone: undefined }]) {
      await expect(callMemoDays({ ...input, ...change })).resolves.toMatchObject({ ok: false });
    }
    expect(listMemoDaysMock).not.toHaveBeenCalled();
    expect(getFirstMemoCreatedAtMock).not.toHaveBeenCalled();
  });

  it("returns a null calendar boundary when the current user has no memos", async () => {
    listMemoDaysMock.mockResolvedValue([]);
    getFirstMemoCreatedAtMock.mockResolvedValue(null);
    await expect(callMemoDays({ createdFrom: "2026-11-01T00:00:00Z", createdBefore: "2026-12-01T00:00:00Z", timeZone: "UTC" })).resolves.toEqual({ ok: true, days: [], firstCreatedAt: null });
  });

  it("passes validated filters to both queries and ignores a client supplied user id", async () => {
    const result = await callMemoList({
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
      await expect(callMemoList({ status: "inbox", offset: 0, ...filters })).resolves.toMatchObject({ ok: false });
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
    await expect(callMemoList(input)).resolves.toMatchObject({ ok: false });
    expect(listMemosMock).not.toHaveBeenCalled();
    expect(countMemosMock).not.toHaveBeenCalled();
  });

  it.each([0, 100000])("accepts the query boundaries with trimmed 120-character search and offset %i", async (offset) => {
    const q = "测".repeat(120);
    await expect(callMemoList({ q: `  ${q}  `, offset })).resolves.toMatchObject({ ok: true });
    expect(listMemosMock).toHaveBeenCalledWith({ userId, q, offset, limit: 20 });
    expect(countMemosMock).toHaveBeenCalledWith({ userId, q, offset });
  });

  it("explains how to recover from a search or pagination limit without exposing input", async () => {
    await expect(callMemoList({ q: "x".repeat(121), offset: 0 })).resolves.toEqual({
      ok: false, message: "搜索内容最多 120 字符，请缩短后重试",
    });
    await expect(callMemoList({ offset: 100001 })).resolves.toEqual({
      ok: false, message: "已达到列表浏览上限，请按日期、标签或关键词缩小范围后重试",
    });
    expect(listMemosMock).not.toHaveBeenCalled();
    expect(countMemosMock).not.toHaveBeenCalled();
  });

  it("supports all-status and today queries with a validated half-open date range", async () => {
    const range = { createdFrom: "2026-11-28T16:00:00.000Z", createdBefore: "2026-11-29T16:00:00.000Z" };
    await callMemoList({ offset: 0 });
    expect(listMemosMock).toHaveBeenLastCalledWith({ userId, offset: 0, limit: 20 });
    await callMemoList({ ...range, tag: "待办", offset: 20 });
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
      await expect(callMemoList({ ...range, offset: 0 })).resolves.toMatchObject({ ok: false });
      await expect(callMemoSummary(range)).resolves.toMatchObject({ ok: false });
    }
    expect(listMemosMock).not.toHaveBeenCalled();
    expect(countMemosMock).not.toHaveBeenCalled();
  });

  it("returns unfiltered sidebar counts and tags for only the authenticated user", async () => {
    const range = { createdFrom: "2026-11-28T16:00:00.000Z", createdBefore: "2026-11-29T16:00:00.000Z" };
    countMemoTotalsMock.mockResolvedValueOnce({ note: 6, inbox: 4, done: 7, today: 3 });
    await expect(callMemoSummary({ ...range, userId: "another-user", tag: "ignored" })).resolves.toEqual({
      ok: true, totals: { note: 6, inbox: 4, done: 7, today: 3 }, tags: [{ type: "todo", name: "待办", count: 4 }],
    });
    expect(countMemoTotalsMock).toHaveBeenCalledWith(userId, range);
    expect(countMemosMock).not.toHaveBeenCalled();
    expect(listMemoTagsMock).toHaveBeenCalledWith(userId);
    expect(listMemosMock).not.toHaveBeenCalled();
    requireUserMock.mockRejectedValueOnce(new Error("UNAUTHENTICATED"));
    await expect(callMemoSummary(range)).resolves.toMatchObject({ ok: false, code: "UNAUTHENTICATED" });
    expect(countMemoTotalsMock).toHaveBeenCalledTimes(1);
    expect(countMemosMock).not.toHaveBeenCalled();
  });

});
