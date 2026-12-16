import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MobileTagBar } from "./mobile-tag-bar";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("MobileTagBar", () => {
  it("renders navigation children inside the sticky capsule wrapper", () => {
    const { container } = render(
      <MobileTagBar>
        <nav aria-label="收藏导航">
          <button type="button">全部</button>
          <button type="button">文件夹</button>
          <button type="button">标签</button>
        </nav>
      </MobileTagBar>,
    );

    expect(container.querySelector(".mobile-tag-sentinel")).not.toBeNull();
    expect(container.querySelector(".mobile-tag-bar-wrap")).toHaveAttribute("data-stuck", "false");
    expect(screen.getByRole("button", { name: "全部" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "文件夹" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "标签" })).toBeInTheDocument();
  });

  it("toggles data-stuck when IntersectionObserver reports sentinel leaving viewport", () => {
    let callback: IntersectionObserverCallback | null = null;
    class MockIntersectionObserver {
      constructor(cb: IntersectionObserverCallback) {
        callback = cb;
      }
      observe = vi.fn();
      disconnect = vi.fn();
      unobserve = vi.fn();
    }
    vi.stubGlobal("IntersectionObserver", MockIntersectionObserver);

    const { container } = render(
      <MobileTagBar>
        <span>导航</span>
      </MobileTagBar>,
    );
    const wrap = container.querySelector(".mobile-tag-bar-wrap");
    expect(wrap).toHaveAttribute("data-stuck", "false");

    act(() => {
      callback?.(
        [{ isIntersecting: false } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
    });
    expect(wrap).toHaveAttribute("data-stuck", "true");

    act(() => {
      callback?.(
        [{ isIntersecting: true } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
    });
    expect(wrap).toHaveAttribute("data-stuck", "false");
  });
});
