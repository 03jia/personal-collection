import { beforeEach, describe, expect, it, vi } from "vitest";
import { collectionCacheKey, toCollectionQuery } from "@/features/collection/url-state";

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
});
