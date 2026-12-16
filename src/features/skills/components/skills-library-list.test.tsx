import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Bookmark, Folder } from "@/server/db/bookmarks";
import { SkillsLibraryList, folderColorResolver } from "./skills-library-list";
import type { SkillDetailData } from "./skill-drawer";

const folders: Folder[] = [
  { id: "a", name: "写作", parentId: null, position: 0, count: 0 },
  { id: "b", name: "开发", parentId: null, position: 1, count: 1 },
  { id: "b1", name: "测试", parentId: "b", position: 0, count: 1 },
];

function skill(id: string, folderId: string | null): Bookmark {
  return {
    id, kind: "skill", externalId: `mattpocock/skills/${id}`, folderId, url: `https://www.skills.sh/mattpocock/skills/${id}`,
    title: `skill-${id}`, summary: null, note: null, tags: ["工程"], siteName: null, faviconUrl: null, coverUrl: null,
    meta: {}, createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z",
  };
}

const detail = (item: Bookmark): SkillDetailData => ({
  source: "mattpocock/skills", skillId: item.id, name: item.title, summary: "测试驱动开发流程",
  installCommand: "npx skills add tdd", installs: 1200, stars: null, firstSeen: null,
  repository: "https://github.com/mattpocock/skills", skillMd: null, detailUrl: item.url, partial: item.id === "p",
});

function setup(overrides: Partial<React.ComponentProps<typeof SkillsLibraryList>> = {}) {
  const handlers = {
    handleOpenItem: vi.fn(), handleCopy: vi.fn(), handleRefresh: vi.fn(), onDelete: vi.fn(), toggleSelect: vi.fn(),
  };
  const items = [skill("t", "b1"), skill("p", null)];
  render(
    <SkillsLibraryList
      items={items} total={2} folders={folders} loading={false} loadingMore={false} loadMoreError={false}
      error={null} errorCode={null} retry={vi.fn(async () => {})} hasMore={false} loadMore={vi.fn(async () => {})}
      selecting={false} selected={new Set()} refreshingId={null}
      folderNameOf={(item) => folders.find((f) => f.id === item.folderId)?.name ?? "未分类"}
      detailFromItem={detail} openDiscover={vi.fn()} resetFilters={vi.fn()}
      {...handlers} {...overrides}
    />,
  );
  return { handlers, items };
}

const cards = () => Array.from(document.querySelectorAll<HTMLElement>("[data-skill-card]"));

describe("folderColorResolver", () => {
  it("uses the folder-wall colour of the root ancestor and muted for unfiled", () => {
    const colorOf = folderColorResolver(folders);
    expect(colorOf("a")).toBe("var(--folder-1)");
    expect(colorOf("b1")).toBe("var(--folder-2)");
    expect(colorOf(null)).toBe("var(--muted)");
  });
});

describe("SkillsLibraryList cards", () => {
  it("renders module cards instead of a table, with colour bar, badges, summary and meta", () => {
    setup();
    expect(screen.queryByRole("table")).toBeNull();
    expect(document.querySelector(".skill-table")).toBeNull();
    expect(cards()).toHaveLength(2);
    const [first, second] = cards();
    expect(first.style.getPropertyValue("--skill-color")).toBe("var(--folder-2)");
    expect(second.style.getPropertyValue("--skill-color")).toBe("var(--muted)");
    const card = within(first);
    expect(card.getByText("mattpocock/skills")).toBeInTheDocument();
    expect(card.getByText("测试")).toBeInTheDocument();
    expect(first.querySelector(".pc-tag--meta")).toHaveTextContent("#工程");
    expect(card.getByText("测试驱动开发流程")).toBeInTheDocument();
    expect(card.getByText(/1\.2K 安装/)).toBeInTheDocument();
    expect(within(second).getByText("信息不完整")).toBeInTheDocument();
  });

  it("keeps details, copy, refresh, repository and delete actions", () => {
    const { handlers, items } = setup();
    const card = within(cards()[0]);
    fireEvent.click(card.getByRole("button", { name: "查看详情" }));
    expect(handlers.handleOpenItem).toHaveBeenLastCalledWith(items[0]);
    fireEvent.click(card.getByRole("button", { name: "复制安装命令" }));
    expect(handlers.handleCopy).toHaveBeenLastCalledWith(items[0]);
    fireEvent.click(card.getByRole("button", { name: "刷新元数据" }));
    expect(handlers.handleRefresh).toHaveBeenLastCalledWith(items[0]);
    expect(card.getByRole("link", { name: "打开仓库" })).toHaveAttribute("href", "https://github.com/mattpocock/skills");
    fireEvent.click(card.getByRole("button", { name: "删除" }));
    expect(handlers.onDelete).toHaveBeenLastCalledWith(items[0]);
  });

  it("opens details from blank card space, or toggles selection while selecting", () => {
    const first = setup();
    fireEvent.click(cards()[0].querySelector(".skill-card-summary")!);
    expect(first.handlers.handleOpenItem).toHaveBeenCalledTimes(1);
    document.body.innerHTML = "";

    const second = setup({ selecting: true });
    fireEvent.click(cards()[1].querySelector(".skill-card-summary")!);
    expect(second.handlers.toggleSelect).toHaveBeenLastCalledWith("p");
    expect(second.handlers.handleOpenItem).not.toHaveBeenCalled();
    expect(screen.getByRole("checkbox", { name: "选择 skill-t" })).toBeInTheDocument();
  });
});
