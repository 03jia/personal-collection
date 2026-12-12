import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Bookmark } from "@/server/db/bookmarks";
import { BookmarkCard } from "./bookmark-card";

function bookmark(overrides: Partial<Bookmark> = {}): Bookmark {
  return {
    id: "b1",
    kind: "site",
    externalId: null,
    folderId: null,
    url: "https://figma.com/file",
    title: "Figma 设计稿",
    summary: "协作设计工具",
    note: null,
    tags: ["设计"],
    siteName: "Figma",
    faviconUrl: null,
    coverUrl: null,
    meta: {},
    createdAt: "2026-12-02T17:30:00.000Z",
    updatedAt: "2026-12-02T17:30:00.000Z",
    ...overrides,
  };
}

const actions = () => ({
  selecting: false,
  selected: false,
  onToggleSelect: vi.fn(),
  onEdit: vi.fn(),
  onDelete: vi.fn(),
});

describe("BookmarkCard archive card", () => {
  it("anchors the card with a favicon plate, the domain and a Shanghai date", () => {
    const { container } = render(<BookmarkCard item={bookmark()} {...actions()} />);
    expect(container.querySelector(".card-head .favicon-plate")).toHaveTextContent("F");
    expect(screen.getByText("figma.com")).toBeInTheDocument();
    const time = container.querySelector("time");
    expect(time).toHaveAttribute("datetime", "2026-12-02T17:30:00.000Z");
    expect(time).toHaveTextContent("2026.12.03");
  });

  it("renders no placeholder block when there is no cover", () => {
    const { container } = render(<BookmarkCard item={bookmark()} {...actions()} />);
    expect(container.querySelector(".cover-frame")).toBeNull();
    expect(container.querySelector(".paper-grid")).toBeNull();
  });

  it("embeds the cover photo and removes the frame when it fails to load", () => {
    const { container } = render(
      <BookmarkCard item={bookmark({ coverUrl: "https://figma.com/cover.png" })} {...actions()} />,
    );
    const img = container.querySelector(".cover-frame img");
    expect(img).toHaveAttribute("src", "https://figma.com/cover.png");
    fireEvent.error(img!);
    expect(container.querySelector(".cover-frame")).toBeNull();
  });

  it("falls back to the site letter when the favicon fails", () => {
    const { container } = render(
      <BookmarkCard item={bookmark({ faviconUrl: "https://figma.com/favicon.ico" })} {...actions()} />,
    );
    const icon = container.querySelector(".favicon-plate img");
    expect(icon).not.toBeNull();
    fireEvent.error(icon!);
    expect(container.querySelector(".favicon-plate")).toHaveTextContent("F");
  });

  it("swaps the favicon for a selection toggle while selecting", () => {
    const props = { ...actions(), selecting: true };
    render(<BookmarkCard item={bookmark()} {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "选择" }));
    expect(props.onToggleSelect).toHaveBeenCalledWith("b1");
    expect(screen.queryByRole("button", { name: "编辑" })).not.toBeInTheDocument();
  });
});
