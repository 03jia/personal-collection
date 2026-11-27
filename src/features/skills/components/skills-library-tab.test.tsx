import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Bookmark } from "@/server/db/bookmarks";
import { SkillsLibraryTab } from "./skills-library-tab";
import {
  clearCollectionCache,
  getCollectionCache,
  setCollectionCache,
} from "@/features/collection/components/collection-cache";

const mocks = vi.hoisted(() => ({
  refreshSkillAction: vi.fn(),
  refreshSkillsAction: vi.fn(),
  reload: vi.fn(),
  loadAllIds: vi.fn(),
}));

vi.mock("../actions", () => ({
  refreshSkillAction: mocks.refreshSkillAction,
  refreshSkillsAction: mocks.refreshSkillsAction,
}));

vi.mock("@/components/use-hotkey", () => ({ useHotkey: vi.fn() }));
vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

const item: Bookmark = {
  id: "skill-1",
  kind: "skill",
  externalId: "tdd",
  folderId: null,
  url: "https://www.skills.sh/mattpocock/skills/tdd",
  title: "tdd",
  summary: null,
  note: null,
  tags: [],
  siteName: null,
  faviconUrl: null,
  coverUrl: null,
  meta: {
    source: "mattpocock/skills",
    skillId: "tdd",
    detailUrl: "https://www.skills.sh/mattpocock/skills/tdd",
    snapshotAt: "2026-01-01T00:00:00.000Z",
  },
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

function renderTab() {
  return render(
    <SkillsLibraryTab
      query=""
      setQuery={vi.fn()}
      searchRef={{ current: null }}
      appliedQuery=""
      folder={null}
      tag={null}
      sort="updated"
      onlyPartial={false}
      folders={[]}
      childFolders={[]}
      tags={[]}
      stats={{ total: 1, thisWeek: 0 }}
      partialCount={0}
      items={[item]}
      total={1}
      loading={false}
      loadingMore={false}
      loadMoreError={false}
      selectingAll={false}
      error={null}
      errorCode={null}
      retry={vi.fn(async () => {})}
      hasMore={false}
      loadMore={vi.fn(async () => {})}
      loadAllIds={mocks.loadAllIds}
      reload={mocks.reload}
      selecting={false}
      selected={new Set()}
      moving={false}
      toggleSelect={vi.fn()}
      toggleAll={vi.fn()}
      toggleSelecting={vi.fn()}
      setSelected={vi.fn()}
      setConfirmDelete={vi.fn()}
      handleMove={vi.fn(async () => {})}
      refreshingId={null}
      setRefreshingId={vi.fn()}
      batchRefreshing={false}
      setBatchRefreshing={vi.fn()}
      update={vi.fn()}
      openDiscover={vi.fn()}
      onOpenDetail={vi.fn()}
    />,
  );
}

describe("SkillsLibraryTab cache invalidation", () => {
  beforeEach(() => {
    clearCollectionCache();
    vi.clearAllMocks();
    mocks.reload.mockResolvedValue(undefined);
    mocks.loadAllIds.mockResolvedValue({ ids: ["skill-1"], truncated: false });
  });

  it("clears the collection cache after refreshing one skill", async () => {
    mocks.refreshSkillAction.mockResolvedValue({ ok: true });
    setCollectionCache("cache-key", { items: [], total: 0, pages: 1 });
    const user = userEvent.setup();
    renderTab();

    await user.click(screen.getByRole("button", { name: "刷新元数据" }));

    await waitFor(() => expect(mocks.refreshSkillAction).toHaveBeenCalledWith("skill-1"));
    expect(mocks.reload).toHaveBeenCalledTimes(1);
    expect(getCollectionCache("cache-key")).toBeUndefined();
  });

  it("clears the collection cache after refreshing all skills", async () => {
    mocks.refreshSkillsAction.mockResolvedValue({ ok: true, updated: 1, failed: 0 });
    setCollectionCache("cache-key", { items: [], total: 0, pages: 1 });
    const user = userEvent.setup();
    renderTab();

    await user.click(screen.getByRole("button", { name: "刷新全部" }));

    await waitFor(() =>
      expect(mocks.refreshSkillsAction).toHaveBeenCalledWith(["skill-1"]),
    );
    expect(mocks.reload).toHaveBeenCalledTimes(1);
    expect(getCollectionCache("cache-key")).toBeUndefined();
  });
});
