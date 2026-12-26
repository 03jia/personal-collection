import { beforeEach, describe, expect, it, vi } from "vitest";
import { collectionCacheKey, toCollectionQuery } from "@/features/collection/url-state";
import { COLLECTION_MEMORY_LIMIT, COLLECTION_PAGE_SIZE } from "@/lib/kinds";
import { countBookmarks, countPartialBookmarks, listBookmarks, listCollectionDataset, listExternalIds, listSitePreviews, type Bookmark } from "@/server/db/bookmarks";
import { getCollectionOverview } from "@/server/db/folders";

const mocks = vi.hoisted(() => ({ requirePageUser: vi.fn() }));
vi.mock("@/features/auth/actions", () => ({ requirePageUser: mocks.requirePageUser }));
vi.mock("@/features/sites/components/collection-view", () => ({ CollectionView: () => null }));
vi.mock("@/features/skills/components/skills-view", () => ({ SkillsView: () => null }));
vi.mock("@/server/db/bookmarks", () => ({
  countBookmarks: vi.fn(async () => 0), listBookmarks: vi.fn(async () => []),
  listCollectionDataset: vi.fn(async () => []),
  listSitePreviews: vi.fn(async () => []),
  countPartialBookmarks: vi.fn(async () => 0), listExternalIds: vi.fn(async () => []),
}));
vi.mock("@/server/db/folders", () => ({
  getCollectionOverview: vi.fn(async () => ({ folders: [], unfiledCount: 0, stats: { total: 0, thisWeek: 0 } })),
}));
vi.mock("@/server/db/tags", () => ({ listTags: vi.fn(async () => []) }));
vi.mock("@/server/db/memos", () => ({ countMemos: vi.fn(async () => 0) }));
vi.mock("@/server/db/user-settings", () => ({ getPublicSettings: vi.fn(async () => ({})) }));

import SitesPage from "./sites/page";
import SkillsPage from "./ai/skills/page";
import PromptsPage from "./ai/prompts/page";
import LegacySkillsPage from "./skills/page";
import AiPage from "./ai/page";
import { redirect } from "next/navigation";

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/features/prompts/components/prompts-view", () => ({ PromptsView: () => null }));

it("redirects AI and preserves repeated, empty and encoded legacy parameters", async () => {
  AiPage();
  expect(redirect).toHaveBeenLastCalledWith("/ai/skills");
  await LegacySkillsPage({ searchParams: Promise.resolve({ tag: "foo", q: "bar" }) });
  expect(redirect).toHaveBeenLastCalledWith("/ai/skills?tag=foo&q=bar");
  await LegacySkillsPage({ searchParams: Promise.resolve({ tag: ["a&b", "c d"], q: "", skip: undefined }) });
  expect(redirect).toHaveBeenLastCalledWith("/ai/skills?tag=a%26b&tag=c+d&q=");
});

describe("collection page ownership", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it.each(["site", "skill", "prompt"] as const)("binds the %s view state and initial cache key to the session owner", async (kind) => {
    const Page = { site: SitesPage, skill: SkillsPage, prompt: PromptsPage }[kind];
    for (const userId of ["account-a", "account-b"]) {
      mocks.requirePageUser.mockResolvedValue({ id: userId, email: "fixture@example.com" });
      const element = await Page({ searchParams: Promise.resolve({}) });
      const query = toCollectionQuery({ folder: null, tag: null, q: "", sort: kind === "site" ? "recent" : "updated" }, [], kind);
      expect(element.key).toBe(userId);
      expect(listCollectionDataset).toHaveBeenCalledWith(userId, kind);
      expect(element.props.initialDataset).toEqual([]);
      expect(element.props).toMatchObject({ userId, initialKey: collectionCacheKey(userId, query) });
    }
  });

  it("drops a stale folder id and queries the first page for an oversized collection", async () => {
    mocks.requirePageUser.mockResolvedValue({ id: "account-a", email: "fixture@example.com" });
    vi.mocked(getCollectionOverview).mockResolvedValueOnce({
      folders: [], unfiledCount: 0, stats: { total: COLLECTION_MEMORY_LIMIT + 1, thisWeek: 0 },
    });
    const element = await SitesPage({ searchParams: Promise.resolve({ folder: "missing", tag: " 设计 ", q: " react " }) });
    const state = { folder: null, tag: "设计", q: "react", sort: "recent" as const };
    const query = toCollectionQuery(state, [], "site");
    expect(listBookmarks).toHaveBeenCalledWith({ userId: "account-a", ...query, limit: COLLECTION_PAGE_SIZE });
    expect(countBookmarks).toHaveBeenCalledWith({ userId: "account-a", ...query });
    expect(listCollectionDataset).not.toHaveBeenCalled();
    expect(element.props).toMatchObject({ kind: "site", initialUrlState: state, initialFetchedAt: expect.any(Number) });
    expect(element.props.initialDataset).toBeUndefined();
  });

  it("keeps a folder that belongs to the user", async () => {
    mocks.requirePageUser.mockResolvedValue({ id: "account-a", email: "fixture@example.com" });
    vi.mocked(getCollectionOverview).mockResolvedValueOnce({
      folders: [{ id: "f1", name: "设计", parentId: null }], unfiledCount: 0, stats: { total: 0, thisWeek: 0 },
    } as never);
    const element = await SitesPage({ searchParams: Promise.resolve({ folder: "f1" }) });
    expect(listCollectionDataset).toHaveBeenCalledExactlyOnceWith("account-a", "site");
    expect(listBookmarks).not.toHaveBeenCalled();
    expect(element.props).toMatchObject({ initialUrlState: { folder: "f1" } });
  });

  it("only reads wall previews for a large site homepage and excludes nested folders", async () => {
    mocks.requirePageUser.mockResolvedValue({ id: "account-a", email: "fixture@example.com" });
    vi.mocked(getCollectionOverview).mockResolvedValueOnce({
      folders: [
        { id: "root", name: "根目录", parentId: null, position: 0, count: 1990 },
        { id: "nested", name: "子目录", parentId: "root", position: 0, count: 1000 },
      ],
      unfiledCount: 10, stats: { total: 2000, thisWeek: 0 },
    });
    const result = await SitesPage({ searchParams: Promise.resolve({ sort: "oldest" }) });
    expect(listSitePreviews).toHaveBeenCalledExactlyOnceWith("account-a", ["root"], "oldest");
    expect(listCollectionDataset).not.toHaveBeenCalled();
    expect(listBookmarks).not.toHaveBeenCalled();
    expect(countBookmarks).not.toHaveBeenCalled();
    expect(result.props.initialPreviews).toEqual([]);
    expect(result.props.initialDataset).toBeUndefined();
  });

  it.each([{}, { all: "1" }, { q: "设计" }, { tag: "设计" }])("keeps the local snapshot for small or filtered views %o", async params => {
    mocks.requirePageUser.mockResolvedValue({ id: "owner" });
    const total = Object.keys(params).length ? 2000 : 120;
    vi.mocked(getCollectionOverview).mockResolvedValueOnce({
      folders: [], unfiledCount: total, stats: { total, thisWeek: 0 },
    });
    await SitesPage({ searchParams: Promise.resolve(params) });
    expect(listSitePreviews).not.toHaveBeenCalled();
    expect(listCollectionDataset).toHaveBeenCalledExactlyOnceWith("owner", "site");
  });

  it("counts unfiled toward the preview budget when there are many root folders", async () => {
    mocks.requirePageUser.mockResolvedValue({ id: "owner" });
    vi.mocked(getCollectionOverview).mockResolvedValueOnce({
      folders: Array.from({ length: 30 }, (_, i) => ({
        id: String(i), name: String(i), parentId: null, position: i, count: 5,
      })), unfiledCount: 1, stats: { total: 151, thisWeek: 0 },
    });
    await SitesPage({ searchParams: Promise.resolve({}) });
    expect(listSitePreviews).not.toHaveBeenCalled();
    expect(listCollectionDataset).toHaveBeenCalledExactlyOnceWith("owner", "site");
  });

  it("sends the complete projected data only once when the collection is at the limit", async () => {
    mocks.requirePageUser.mockResolvedValue({ id: "account-a", email: "fixture@example.com" });
    vi.mocked(getCollectionOverview).mockResolvedValueOnce({
      folders: [], unfiledCount: 0, stats: { total: COLLECTION_MEMORY_LIMIT, thisWeek: 0 },
    });
    const initialDataset = Array.from({ length: COLLECTION_MEMORY_LIMIT }, (_, index) => ({ id: `test-${index}` }) as Bookmark);
    vi.mocked(listCollectionDataset).mockResolvedValueOnce(initialDataset);
    const element = await SitesPage({ searchParams: Promise.resolve({ q: "react" }) });
    expect(element.props.initialDataset).toBe(initialDataset);
    expect(element.props).toMatchObject({ initialItems: [], initialTotal: 0, initialFetchedAt: expect.any(Number) });
    expect(listBookmarks).not.toHaveBeenCalled();
    expect(countBookmarks).not.toHaveBeenCalled();
  });

  it("falls back to the filtered first page if the collection grows during the snapshot read", async () => {
    mocks.requirePageUser.mockResolvedValue({ id: "account-a", email: "fixture@example.com" });
    vi.mocked(listCollectionDataset).mockResolvedValueOnce(null);
    vi.mocked(countBookmarks).mockResolvedValueOnce(1);
    const item = { id: "result" } as Bookmark;
    vi.mocked(listBookmarks).mockResolvedValueOnce([item]);
    const element = await SitesPage({ searchParams: Promise.resolve({ q: "react" }) });
    expect(listBookmarks).toHaveBeenCalledWith(expect.objectContaining({ q: "react", limit: COLLECTION_PAGE_SIZE }));
    expect(element.props.initialDataset).toBeUndefined();
    expect(element.props).toMatchObject({ initialItems: [item], initialTotal: 1 });
  });

  it.each([[0, "discover"], [3, "library"]] as const)("defaults the Skills tab from a library of %i items to %s", async (total, tab) => {
    mocks.requirePageUser.mockResolvedValue({ id: "account-a", email: "fixture@example.com" });
    vi.mocked(getCollectionOverview).mockResolvedValueOnce({ folders: [], unfiledCount: 0, stats: { total, thisWeek: 0 } });
    const element = await SkillsPage({ searchParams: Promise.resolve({}) });
    expect(element.props).toMatchObject({ initialUrlState: { tab }, savedExternalIds: [], partialCount: 0, stats: { total } });
  });

  it("passes the unfiled count and stats from the single folder overview", async () => {
    mocks.requirePageUser.mockResolvedValue({ id: "account-a", email: "fixture@example.com" });
    vi.mocked(getCollectionOverview).mockResolvedValueOnce({ folders: [], unfiledCount: 4, stats: { total: 7, thisWeek: 2 } });
    const element = await SitesPage({ searchParams: Promise.resolve({}) });
    expect(getCollectionOverview).toHaveBeenCalledExactlyOnceWith("account-a", "site");
    expect(element.props).toMatchObject({ unfiledCount: 4, stats: { total: 7, thisWeek: 2 } });
  });

  it("queries extra Skills data only for the paginated fallback", async () => {
    mocks.requirePageUser.mockResolvedValue({ id: "account-a", email: "fixture@example.com" });
    let finishOverview!: (value: Awaited<ReturnType<typeof getCollectionOverview>>) => void;
    vi.mocked(getCollectionOverview).mockImplementationOnce(
      () => new Promise((done) => { finishOverview = done; }),
    );
    const pending = SkillsPage({ searchParams: Promise.resolve({}) });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(getCollectionOverview).toHaveBeenCalledTimes(1);
    expect(listCollectionDataset).not.toHaveBeenCalled();
    expect(listExternalIds).not.toHaveBeenCalled();
    expect(countPartialBookmarks).not.toHaveBeenCalled();

    finishOverview({ folders: [], unfiledCount: 0, stats: { total: 0, thisWeek: 0 } });
    await pending;
    expect(listCollectionDataset).toHaveBeenCalledExactlyOnceWith("account-a", "skill");
    expect(listExternalIds).not.toHaveBeenCalled();
    expect(countPartialBookmarks).not.toHaveBeenCalled();

    vi.mocked(getCollectionOverview).mockResolvedValueOnce({
      folders: [], unfiledCount: 0, stats: { total: COLLECTION_MEMORY_LIMIT + 1, thisWeek: 0 },
    });
    await SkillsPage({ searchParams: Promise.resolve({}) });
    expect(listExternalIds).toHaveBeenCalledExactlyOnceWith("account-a", "skill");
    expect(countPartialBookmarks).toHaveBeenCalledExactlyOnceWith("account-a", "skill");

    vi.clearAllMocks();
    await SitesPage({ searchParams: Promise.resolve({}) });
    expect(listExternalIds).not.toHaveBeenCalled();
    expect(countPartialBookmarks).not.toHaveBeenCalled();
  });
});

it("starts list loading once the overview resolves even if settings are pending", async () => {
  const { getPublicSettings } = await import("@/server/db/user-settings");
  const settings = Promise.withResolvers<Awaited<ReturnType<typeof getPublicSettings>>>();
  vi.mocked(getPublicSettings).mockReturnValueOnce(settings.promise);
  mocks.requirePageUser.mockResolvedValue({ id: "parallel", email: "fixture@example.com" });
  const page = SitesPage({ searchParams: Promise.resolve({}) });
  await vi.waitFor(() => expect(listCollectionDataset).toHaveBeenCalledWith("parallel", "site"));
  settings.resolve({ displayName: null, avatarUrl: null });
  expect((await page).props.settings).toEqual({ displayName: null, avatarUrl: null });
});
