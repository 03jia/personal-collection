import { beforeEach, describe, expect, it, vi } from "vitest";
import { countMemos, countMemoStatuses, listMemos } from "@/server/db/memos";
import MemosPage from "./page";

vi.mock("@/features/auth/actions", () => ({ requirePageUser: vi.fn(async () => ({ id: "user-a", email: "preview@example.com" })) }));
vi.mock("@/server/db/memos", () => ({
  listMemos: vi.fn(async () => []), countMemos: vi.fn(async () => 9), listMemoTags: vi.fn(async () => []),
  countMemoStatuses: vi.fn(async () => ({ note: 9, inbox: 9, done: 9 })),
}));
vi.mock("@/server/db/user-settings", () => ({ getPublicSettings: vi.fn(async () => ({})) }));
vi.mock("@/features/memos/components/memos-view", () => ({ MemosView: vi.fn() }));

describe("memos server page", () => {
  beforeEach(() => vi.clearAllMocks());

  it("queries the authenticated user's nondate URL filters and passes matching first-page state", async () => {
    const page = await MemosPage({ searchParams: Promise.resolve({ view: "done", tag: " 待办 ", q: " 水费 " }) });
    expect(listMemos).toHaveBeenCalledWith({ userId: "user-a", status: "done", q: "水费", tag: "待办", limit: 20 });
    expect(countMemos).toHaveBeenCalledWith({ userId: "user-a", status: "done", q: "水费", tag: "待办" });
    expect(page.props).toMatchObject({ userId: "user-a", initialReady: true, initialTotal: 9,
      initialState: { view: "done", q: "水费", tag: "待办" } });
  });

  it.each([{ view: "today" }, { view: "all", date: "2026-11-28" }])("defers device-local date filters to the browser: %j", async (params) => {
    const page = await MemosPage({ searchParams: Promise.resolve(params) });
    expect(listMemos).not.toHaveBeenCalled();
    expect(page.props).toMatchObject({ initialReady: false, initialItems: [], initialTotal: 0 });
    expect(countMemoStatuses).toHaveBeenCalledExactlyOnceWith("user-a");
    expect(countMemos).not.toHaveBeenCalled();
  });

  it("includes notes in the default all-record first page", async () => {
    const page = await MemosPage({ searchParams: Promise.resolve({}) });
    expect(listMemos).toHaveBeenCalledWith({ userId: "user-a", limit: 20 });
    expect(page.props).toMatchObject({ initialState: { view: "all", q: "" }, initialNoteTotal: 9, initialTotal: 27 });
    expect(countMemoStatuses).toHaveBeenCalledExactlyOnceWith("user-a");
    expect(countMemos).not.toHaveBeenCalled();
  });

  it.each(["note", "inbox", "done"])("reuses the unfiltered count for the %s view", async (view) => {
    const page = await MemosPage({ searchParams: Promise.resolve({ view }) });
    expect(listMemos).toHaveBeenCalledWith({ userId: "user-a", status: view, limit: 20 });
    expect(page.props).toMatchObject({ initialTotal: 9, initialState: { view, q: "" } });
    expect(countMemoStatuses).toHaveBeenCalledExactlyOnceWith("user-a");
    expect(countMemos).not.toHaveBeenCalled();
  });

  it.each([["all", 9], ["note", 2], ["inbox", 3], ["done", 4]] as const)("maps the combined status counts for the %s view", async (view, total) => {
    vi.mocked(countMemoStatuses).mockResolvedValueOnce({ note: 2, inbox: 3, done: 4 });
    const page = await MemosPage({ searchParams: Promise.resolve(view === "all" ? {} : { view }) });
    expect(page.props).toMatchObject({ initialNoteTotal: 2, initialInboxTotal: 3, initialDoneTotal: 4, initialTotal: total });
  });
});
