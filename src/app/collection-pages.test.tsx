import { beforeEach, describe, expect, it, vi } from "vitest";
import { collectionCacheKey, toCollectionQuery } from "@/features/collection/url-state";
import { COLLECTION_PAGE_SIZE } from "@/lib/kinds";
import { countBookmarks, getStats, listBookmarks } from "@/server/db/bookmarks";
import { listFolders } from "@/server/db/folders";

const mocks = vi.hoisted(() => ({ requirePageUser: vi.fn() }));
vi.mock("@/features/auth/actions", () => ({ requirePageUser: mocks.requirePageUser }));
vi.mock("@/features/sites/components/collection-view", () => ({ CollectionView: () => null }));
vi.mock("@/features/skills/components/skills-view", () => ({ SkillsView: () => null }));
vi.mock("@/server/db/bookmarks", () => ({
  countBookmarks: vi.fn(async () => 0), countUnfiled: vi.fn(async () => 0),
  getStats: vi.fn(async () => ({ total: 0, thisWeek: 0 })), listBookmarks: vi.fn(async () => []),
  countPartialBookmarks: vi.fn(async () => 0), listExternalIds: vi.fn(async () => []),
}));
vi.mock("@/server/db/folders", () => ({ listFolders: vi.fn(async () => []) }));
vi.mock("@/server/db/tags", () => ({ listTags: vi.fn(async () => []) }));
vi.mock("@/server/db/memos", () => ({ countMemos: vi.fn(async () => 0) }));
vi.mock("@/server/db/user-settings", () => ({ getPublicSettings: vi.fn(async () => ({})) }));

import SitesPage from "./sites/page";
import SkillsPage from "./skills/page";

describe("collection page ownership", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it.each(["site", "skill"] as const)("binds the %s view state and initial cache key to the session owner", async (kind) => {
    const Page = kind === "site" ? SitesPage : SkillsPage;
    for (const userId of ["account-a", "account-b"]) {
      mocks.requirePageUser.mockResolvedValue({ id: userId, email: "fixture@example.com" });
      const element = await Page({ searchParams: Promise.resolve({}) });
      const query = toCollectionQuery({ folder: null, tag: null, q: "", sort: kind === "site" ? "recent" : "updated" }, [], kind);
      expect(element.key).toBe(userId);
      expect(element.props).toMatchObject({ userId, initialKey: collectionCacheKey(userId, query) });
    }
  });

  it("drops a stale folder id and queries the first page from the parsed URL state", async () => {
    mocks.requirePageUser.mockResolvedValue({ id: "account-a", email: "fixture@example.com" });
    const element = await SitesPage({ searchParams: Promise.resolve({ folder: "missing", tag: " 设计 ", q: " react " }) });
    const state = { folder: null, tag: "设计", q: "react", sort: "recent" as const };
    const query = toCollectionQuery(state, [], "site");
    expect(listBookmarks).toHaveBeenCalledWith({ userId: "account-a", ...query, limit: COLLECTION_PAGE_SIZE });
    expect(countBookmarks).toHaveBeenCalledWith({ userId: "account-a", ...query });
    expect(element.props).toMatchObject({ kind: "site", initialUrlState: state });
  });

  it("keeps a folder that belongs to the user", async () => {
    mocks.requirePageUser.mockResolvedValue({ id: "account-a", email: "fixture@example.com" });
    vi.mocked(listFolders).mockResolvedValueOnce([{ id: "f1", name: "设计", parentId: null }] as never);
    const element = await SitesPage({ searchParams: Promise.resolve({ folder: "f1" }) });
    expect(listBookmarks).toHaveBeenCalledWith(expect.objectContaining({ folderIds: ["f1"], unfiled: false }));
    expect(element.props).toMatchObject({ initialUrlState: { folder: "f1" } });
  });

  it.each([[0, "discover"], [3, "library"]] as const)("defaults the Skills tab from a library of %i items to %s", async (total, tab) => {
    mocks.requirePageUser.mockResolvedValue({ id: "account-a", email: "fixture@example.com" });
    vi.mocked(getStats).mockResolvedValueOnce({ total, thisWeek: 0 });
    const element = await SkillsPage({ searchParams: Promise.resolve({}) });
    expect(element.props).toMatchObject({ initialUrlState: { tab }, savedExternalIds: [], partialCount: 0, stats: { total } });
  });
});
