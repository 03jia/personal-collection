import { beforeEach, describe, expect, it, vi } from "vitest";
import { countMemos, listMemos } from "@/server/db/memos";
import MemosPage from "./page";

vi.mock("@/features/auth/actions", () => ({ requirePageUser: vi.fn(async () => ({ id: "user-a", email: "preview@example.com" })) }));
vi.mock("@/server/db/memos", () => ({ listMemos: vi.fn(async () => []), countMemos: vi.fn(async () => 9), listMemoTags: vi.fn(async () => []) }));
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
    expect(countMemos).toHaveBeenCalledTimes(2);
  });

  it("reuses the unfiltered status count for the default first page", async () => {
    await MemosPage({ searchParams: Promise.resolve({}) });
    expect(countMemos).toHaveBeenCalledTimes(2);
  });
});
