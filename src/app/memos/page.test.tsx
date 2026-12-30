import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { countMemos, countMemoTotals, listMemoDataset, listMemos } from "@/server/db/memos";
import MemosPage from "./page";
import { requirePageUser } from "@/features/auth/actions";

vi.mock("@/features/auth/actions", () => ({ requirePageUser: vi.fn(async () => ({ id: "user-a", email: "preview@example.com" })) }));
vi.mock("@/server/db/memos", () => ({
  listMemoDataset: vi.fn(async () => null),
  listMemos: vi.fn(async () => []), countMemos: vi.fn(async () => 9), listMemoTags: vi.fn(async () => []),
  countMemoTotals: vi.fn(async () => ({ note: 9, inbox: 9, done: 9, today: 5 })),
}));
vi.mock("@/server/db/user-settings", () => ({ getPublicSettings: vi.fn(async () => ({})) }));
vi.mock("@/features/memos/components/memos-view", () => ({ MemosView: vi.fn() }));

// 上海 2026-12-10 23:30；“今日”是上海当天的半开区间
const todayRange = { createdFrom: "2026-12-09T16:00:00.000Z", createdBefore: "2026-12-10T16:00:00.000Z" };

describe("memos server page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T15:30:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("derives the first page and counts at the 2,000 record limit", async () => {
    const items = Array.from({ length: 2000 }, (_, index) => ({
      id: String(index), title: null, body: "test", tags: ["tag"], userId: "user-a", status: "note" as const,
      createdAt: todayRange.createdFrom, updatedAt: todayRange.createdFrom, sourceUrl: null, pinnedAt: null, doneAt: null,
    }));
    vi.mocked(listMemoDataset).mockResolvedValueOnce(items);
    const page = await MemosPage({ searchParams: Promise.resolve({ q: "TEST" }) });
    expect(page.props.initialDataset).toBe(items);
    expect(page.props.initialItems).toHaveLength(20);
    expect(page.props.initialTotal).toBe(2000);
    expect(page.props.initialToday.total).toBe(2000);
    expect(page.props.initialTags[0].count).toBe(2000);
    expect(listMemos).not.toHaveBeenCalled();
    expect(countMemos).not.toHaveBeenCalled();
    expect(countMemoTotals).not.toHaveBeenCalled();
  });

  it("passes the Shanghai day's count and range so the browser can skip its first summary request", async () => {
    const page = await MemosPage({ searchParams: Promise.resolve({}) });
    expect(page.props).toMatchObject({ initialToday: { range: todayRange, total: 5 } });
  });

  it("queries the authenticated user's nondate URL filters and passes matching first-page state", async () => {
    const page = await MemosPage({ searchParams: Promise.resolve({ view: "done", tag: " 待办 ", q: " 水费 " }) });
    expect(requirePageUser).toHaveBeenCalledWith(`/memos?view=done&tag=${encodeURIComponent("待办")}&q=${encodeURIComponent("水费")}`);
    expect(listMemos).toHaveBeenCalledWith({ userId: "user-a", status: "done", q: "水费", tag: "待办", limit: 20 });
    expect(countMemos).toHaveBeenCalledWith({ userId: "user-a", status: "done", q: "水费", tag: "待办" });
    expect(page.props).toMatchObject({ userId: "user-a", initialReady: true, initialTotal: 9,
      initialState: { view: "done", q: "水费", tag: "待办" } });
  });

  it.each([{ view: "today" }, { view: "all", date: "2026-11-28" }])("defers device-local date filters to the browser: %j", async (params) => {
    const page = await MemosPage({ searchParams: Promise.resolve(params) });
    expect(listMemos).not.toHaveBeenCalled();
    expect(page.props).toMatchObject({ initialReady: false, initialItems: [], initialTotal: 0 });
    expect(countMemoTotals).toHaveBeenCalledExactlyOnceWith("user-a", todayRange);
    expect(countMemos).not.toHaveBeenCalled();
  });

  it("includes notes in the default all-record first page", async () => {
    const page = await MemosPage({ searchParams: Promise.resolve({}) });
    expect(listMemos).toHaveBeenCalledWith({ userId: "user-a", limit: 20 });
    expect(page.props).toMatchObject({ initialState: { view: "all", q: "" }, initialNoteTotal: 9, initialTotal: 27 });
    expect(countMemoTotals).toHaveBeenCalledExactlyOnceWith("user-a", todayRange);
    expect(countMemos).not.toHaveBeenCalled();
  });

  it.each(["note", "inbox", "done"])("reuses the unfiltered count for the %s view", async (view) => {
    const page = await MemosPage({ searchParams: Promise.resolve({ view }) });
    expect(listMemos).toHaveBeenCalledWith({ userId: "user-a", status: view, limit: 20 });
    expect(page.props).toMatchObject({ initialTotal: 9, initialState: { view, q: "" } });
    expect(countMemoTotals).toHaveBeenCalledExactlyOnceWith("user-a", todayRange);
    expect(countMemos).not.toHaveBeenCalled();
  });

  it.each([["all", 9], ["note", 2], ["inbox", 3], ["done", 4]] as const)("maps the combined status counts for the %s view", async (view, total) => {
    vi.mocked(countMemoTotals).mockResolvedValueOnce({ note: 2, inbox: 3, done: 4, today: 1 });
    const page = await MemosPage({ searchParams: Promise.resolve(view === "all" ? {} : { view }) });
    expect(page.props).toMatchObject({ initialNoteTotal: 2, initialInboxTotal: 3, initialDoneTotal: 4, initialTotal: total });
  });
});
