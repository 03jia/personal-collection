import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Bookmark } from "@/server/db/bookmarks";
import {
  BookmarkCard,
  BookmarkCompactCard,
  BookmarkCompactRow,
  Favicon,
  resetFailedFaviconCache,
} from "./bookmark-card";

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
  onOpen: vi.fn(),
  onEdit: vi.fn(),
  onDelete: vi.fn(),
});

describe("BookmarkCard compact card", () => {
  beforeEach(() => {
    resetFailedFaviconCache();
  });

  it("anchors the card with a favicon plate, the domain and a Shanghai date", () => {
    const { container } = render(<BookmarkCard item={bookmark()} {...actions()} />);
    expect(container.querySelector(".card-head .favicon-plate")).not.toBeNull();
    expect(screen.getByText("figma.com")).toBeInTheDocument();
    const time = container.querySelector("time");
    expect(time).toHaveAttribute("datetime", "2026-12-02T17:30:00.000Z");
    expect(time).toHaveTextContent("2026.12.03");
  });

  it("never renders cover photo or standalone note block in grid cards", () => {
    const { container } = render(
      <BookmarkCard
        item={bookmark({
          coverUrl: "https://figma.com/cover.png",
          note: "个人备注内容",
        })}
        {...actions()}
      />,
    );
    expect(container.querySelector(".cover-frame")).toBeNull();
    expect(container.querySelector(".card-note")).toBeNull();
    expect(container.querySelector(".card-summary")).toHaveTextContent("协作设计工具");
  });

  it("falls back to note in card-summary when summary is empty, and hides when both are empty", () => {
    const { container, rerender } = render(
      <BookmarkCard
        item={bookmark({ summary: null, note: "只在备注里写了内容" })}
        {...actions()}
      />,
    );
    expect(container.querySelector(".card-summary")).toHaveTextContent("只在备注里写了内容");

    rerender(
      <BookmarkCard
        item={bookmark({ summary: null, note: null })}
        {...actions()}
      />,
    );
    expect(container.querySelector(".card-summary")).toBeNull();
  });

  it("opens detail dialog when clicking the card or title, without triggering on action buttons", () => {
    const props = actions();
    const { container } = render(<BookmarkCard item={bookmark()} {...props} />);

    fireEvent.click(screen.getByRole("button", { name: "Figma 设计稿" }));
    expect(props.onOpen).toHaveBeenCalledTimes(1);

    fireEvent.click(container.querySelector(".bookmark-card")!);
    expect(props.onOpen).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole("link", { name: "打开原站" }));
    fireEvent.click(screen.getByRole("button", { name: "编辑" }));
    fireEvent.click(screen.getByRole("button", { name: "删除" }));

    expect(props.onOpen).toHaveBeenCalledTimes(2);
    expect(props.onEdit).toHaveBeenCalledTimes(1);
    expect(props.onDelete).toHaveBeenCalledTimes(1);
  });

  it("falls back across favicon candidates in order and finally renders the site letter", () => {
    const { container } = render(
      <BookmarkCard item={bookmark({ faviconUrl: "https://figma.com/favicon.ico" })} {...actions()} />,
    );
    const getImg = () => container.querySelector(".favicon-plate img");

    expect(getImg()).toHaveAttribute("src", "https://figma.com/favicon.ico");
    fireEvent.error(getImg()!);

    expect(getImg()).toHaveAttribute("src", "https://icons.duckduckgo.com/ip3/figma.com.ico");
    fireEvent.error(getImg()!);

    expect(getImg()).toHaveAttribute(
      "src",
      "https://www.google.com/s2/favicons?domain=figma.com&sz=64",
    );
    fireEvent.error(getImg()!);

    expect(getImg()).toBeNull();
    expect(container.querySelector(".favicon-plate")).toHaveTextContent("F");
  });

  it("does not leak private or localhost domains to third-party favicon services", () => {
    const { container, rerender } = render(
      <Favicon item={bookmark({ url: "http://localhost:3000/dashboard", siteName: "Local" })} />,
    );
    expect(container.querySelector("img")).toBeNull();
    expect(container).toHaveTextContent("L");

    rerender(
      <Favicon item={bookmark({ url: "http://192.168.1.10/admin", siteName: "NAS" })} />,
    );
    expect(container.querySelector("img")).toBeNull();
    expect(container).toHaveTextContent("N");

    rerender(
      <Favicon item={bookmark({ url: "http://service.internal/app", siteName: "Internal" })} />,
    );
    expect(container.querySelector("img")).toBeNull();
    expect(container).toHaveTextContent("I");
  });

  it.each(["printer.local", "tools.internal.", "host.home.arpa", "docs.invalid", "intranet.lan"])(
    "does not load a local saved icon or send %s to an icon service", host => {
      const { container } = render(
        <Favicon item={bookmark({ url: `http://${host}/page`, faviconUrl: "http://192.168.0.1/icon" })} />,
      );
      expect(container.querySelector("img")).toBeNull();
    },
  );

  it("resets favicon fallback index when faviconUrl or url changes", () => {
    const { container, rerender } = render(
      <Favicon item={bookmark({ faviconUrl: "https://figma.com/a.ico" })} />,
    );
    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector("img")).toHaveAttribute(
      "src",
      "https://icons.duckduckgo.com/ip3/figma.com.ico",
    );

    rerender(
      <Favicon item={bookmark({ faviconUrl: "https://figma.com/b.ico" })} />,
    );
    expect(container.querySelector("img")).toHaveAttribute("src", "https://figma.com/b.ico");
  });

  it("keeps the letter placeholder rendered while favicon is loading and skips cached failed URLs across instances", () => {
    const first = render(
      <Favicon item={bookmark({ faviconUrl: "https://figma.com/broken.ico" })} />,
    );
    const firstImg = first.container.querySelector("img")!;
    expect(first.container).toHaveTextContent("F");
    expect(firstImg).toHaveClass("opacity-0");
    expect(firstImg).toHaveAttribute("src", "https://figma.com/broken.ico");

    fireEvent.error(firstImg);
    expect(first.container.querySelector("img")).toHaveAttribute(
      "src",
      "https://icons.duckduckgo.com/ip3/figma.com.ico",
    );

    const second = render(
      <Favicon item={bookmark({ faviconUrl: "https://figma.com/broken.ico" })} />,
    );
    expect(second.container.querySelector("img")).toHaveAttribute(
      "src",
      "https://icons.duckduckgo.com/ip3/figma.com.ico",
    );

    fireEvent.load(second.container.querySelector("img")!);
    expect(second.container.querySelector("img")).toHaveClass("opacity-100");
  });

  it("keeps the favicon visible alongside the selection checkbox across card, compact card, and compact row", () => {
    const props = { ...actions(), selecting: true };
    const { container, unmount } = render(<BookmarkCard item={bookmark()} {...props} />);
    expect(container.querySelector(".card-head .favicon-plate")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "选择" }));
    expect(props.onToggleSelect).toHaveBeenCalledTimes(1);
    expect(props.onToggleSelect).toHaveBeenCalledWith("b1");

    fireEvent.click(container.querySelector(".bookmark-card")!);
    expect(props.onToggleSelect).toHaveBeenCalledTimes(2);
    expect(props.onOpen).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "编辑" })).not.toBeInTheDocument();
    unmount();

    const compactCard = render(<BookmarkCompactCard item={bookmark()} {...props} />);
    expect(compactCard.container.querySelector(".folder-plate")).not.toBeNull();
    expect(compactCard.getByRole("button", { name: "选择" })).toBeInTheDocument();
    compactCard.unmount();

    const compactRow = render(<BookmarkCompactRow item={bookmark()} {...props} />);
    expect(compactRow.container.querySelector("img")).not.toBeNull();
    expect(compactRow.getByRole("button", { name: "选择" })).toBeInTheDocument();
  });
});
