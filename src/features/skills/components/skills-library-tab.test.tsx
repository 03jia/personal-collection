import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Bookmark, Folder } from "@/server/db/bookmarks";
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
  setBatchRefreshing: vi.fn(),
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

function renderTab(overrides: Partial<Parameters<typeof SkillsLibraryTab>[0]> = {}) {
  return render(
    <SkillsLibraryTab
      userId="user-1"
      query=""
      setQuery={vi.fn()}
      folder={null}
      tag={null}
      sort="updated"
      onlyPartial={false}
      folders={[]}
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
      setBatchRefreshing={mocks.setBatchRefreshing}
      update={vi.fn()}
      openDiscover={vi.fn()}
      onOpenDetail={vi.fn()}
      {...overrides}
    />,
  );
}

const rootFolder: Folder = {
  id: "folder-1",
  name: "根文件夹",
  parentId: null,
  position: 0,
  count: 1,
};

describe("SkillsLibraryTab cache invalidation", () => {
  beforeEach(() => {
    clearCollectionCache();
    vi.clearAllMocks();
    mocks.reload.mockResolvedValue(undefined);
    mocks.loadAllIds.mockResolvedValue({ ids: ["skill-1"], truncated: false });
  });

  it("forwards a single refreshed row without reloading the library", async () => {
    const onSaved = vi.fn();
    mocks.refreshSkillAction.mockResolvedValue({ ok: true, bookmark: item });
    renderTab({ onSaved });
    await userEvent.setup().click(screen.getByRole("button", { name: "刷新元数据" }));
    expect(onSaved).toHaveBeenCalledExactlyOnceWith(item);
    expect(mocks.reload).not.toHaveBeenCalled();
  });

  it("clears the collection cache after refreshing one skill", async () => {
    mocks.refreshSkillAction.mockResolvedValue({ ok: true });
    setCollectionCache("cache-key", { items: [], total: 0, pages: 1 });
    const user = userEvent.setup();
    renderTab();

    await user.click(screen.getByRole("button", { name: "刷新元数据" }));

    await waitFor(() => expect(mocks.refreshSkillAction).toHaveBeenCalledWith("user-1", "skill-1"));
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
      expect(mocks.refreshSkillsAction).toHaveBeenCalledWith("user-1", ["skill-1"]),
    );
    expect(mocks.reload).toHaveBeenCalledTimes(1);
    expect(getCollectionCache("cache-key")).toBeUndefined();
  });

  it("opens with list metadata and the key to load the saved Markdown", async () => {
    const onOpenDetail = vi.fn();
    const user = userEvent.setup();
    renderTab({ onOpenDetail });

    await user.click(screen.getByRole("button", { name: "查看详情" }));

    expect(onOpenDetail).toHaveBeenCalledExactlyOnceWith({
      detail: expect.objectContaining({ name: "tdd", skillMd: null }),
      existing: { id: item.id, folderId: null, tags: [], note: null },
      library: { userId: "user-1", id: item.id, updatedAt: item.updatedAt },
    });
  });

  it("locks before loading ids and releases the button on a dropped connection", async () => {
    const user = userEvent.setup();
    const pending = Promise.withResolvers<never>();
    mocks.loadAllIds.mockReturnValueOnce(pending.promise);
    renderTab();
    await user.click(screen.getByRole("button", { name: "刷新全部" }));
    expect(mocks.setBatchRefreshing).toHaveBeenLastCalledWith(true);
    pending.reject(new Error("offline"));
    await waitFor(() => expect(mocks.setBatchRefreshing).toHaveBeenLastCalledWith(false));
    expect(mocks.refreshSkillsAction).not.toHaveBeenCalled();
  });
});

describe("SkillsLibraryTab folder navigation", () => {
  beforeEach(() => {
    clearCollectionCache();
    vi.clearAllMocks();
  });

  it("does not render a folder tree at the root level", () => {
    renderTab({ folders: [rootFolder] });

    expect(screen.queryByRole("button", { name: "展开 根文件夹" })).not.toBeInTheDocument();
    expect(document.querySelector(".folder-tile")).not.toBeInTheDocument();
  });

  it("distinguishes zero filtered matches from an empty library", () => {
    renderTab({ items: [], total: 0, onlyPartial: true });
    expect(screen.getByText("没有匹配的 Skills")).toBeVisible();
    expect(screen.queryByText("我的 Skills 还是空的")).toBeNull();
    expect(screen.queryByRole("button", { name: "去发现 Skills" })).toBeNull();
  });

  it("does not render child folder rows inside a folder", () => {
    renderTab({
      folders: [
        rootFolder,
        {
          id: "child-folder",
          name: "子文件夹",
          parentId: "folder-1",
          position: 0,
          count: 2,
        },
      ],
      folder: "folder-1",
    });

    expect(screen.queryByRole("button", { name: "展开 子文件夹" })).not.toBeInTheDocument();
    expect(document.querySelector(".folder-tile")).not.toBeInTheDocument();
  });
});
