import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MobileTagBar } from "./mobile-tag-bar";

describe("MobileTagBar", () => {
  it("renders navigation children inside the sticky capsule wrapper without sentinel state", () => {
    const { container } = render(
      <MobileTagBar>
        <nav aria-label="收藏导航">
          <button type="button">全部</button>
          <button type="button">文件夹</button>
          <button type="button">标签</button>
        </nav>
      </MobileTagBar>,
    );

    const wrap = container.querySelector(".mobile-tag-bar-wrap");
    const bar = container.querySelector(".mobile-tag-bar");
    expect(wrap).not.toBeNull();
    expect(bar).not.toBeNull();
    expect(container.querySelector(".mobile-tag-sentinel")).toBeNull();
    expect(wrap).not.toHaveAttribute("data-stuck");
    expect(screen.getByRole("button", { name: "全部" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "文件夹" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "标签" })).toBeInTheDocument();
  });
});
