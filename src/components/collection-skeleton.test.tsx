import { render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { CollectionSkeleton } from "./collection-skeleton";

afterEach(() => window.localStorage.clear());

describe("CollectionSkeleton", () => {
  it("keeps the collection layout by default without a masthead or folder band", () => {
    const { container } = render(<CollectionSkeleton />);
    expect(screen.getByLabelText("正在加载收藏")).toHaveAttribute("aria-busy", "true");
    expect(container.querySelector(".page-content")).not.toBeNull();
    expect(container.querySelector(".masthead")).toBeNull();
    expect(container.querySelector(".folder-grid")).toBeNull();
    expect(container.querySelector(".memo-page")).toBeNull();
  });

  it("renders the memo page structure without folders or bookmark cards", () => {
    const { container } = render(<CollectionSkeleton variant="memos" />);
    expect(screen.getByLabelText("正在加载随记")).toHaveAttribute("aria-busy", "true");
    expect(container.querySelector(".memo-page .memo-capture")).not.toBeNull();
    expect(container.querySelectorAll(".memo-list > div")).toHaveLength(6);
    expect(container.querySelector(".folder-grid")).toBeNull();
  });

  it("follows the collapsed sidebar preference on the client but not in server markup", () => {
    window.localStorage.setItem("pc.sidebar", "collapsed");
    const { container } = render(<CollectionSkeleton variant="memos" />);
    expect(container.querySelector("aside")).toHaveClass("is-collapsed");
    expect(renderToString(<CollectionSkeleton variant="memos" />)).not.toContain("is-collapsed");
  });
});
