import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HOVER_CLOSE_DELAY, HOVER_OPEN_DELAY, HoverMenu } from "./hover-menu";

function renderMenu() {
  return render(
    <>
      <button type="button">外部</button>
      <HoverMenu label="文件夹" ariaLabel="文件夹">
        {({ close }) => (
          <div role="menu" aria-label="文件夹列表">
            <button type="button" role="menuitem" onClick={() => close(true)}>设计</button>
            <button type="button" role="menuitem">开发</button>
          </div>
        )}
      </HoverMenu>
    </>,
  );
}

const trigger = () => screen.getByRole("button", { name: "文件夹" });
const root = () => trigger().closest(".hover-menu") as HTMLElement;

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("HoverMenu", () => {
  it("opens after the hover delay and tolerates a brief exit", () => {
    vi.useFakeTimers();
    renderMenu();
    expect(trigger()).toHaveAttribute("aria-haspopup", "menu");
    fireEvent.pointerEnter(root());
    act(() => vi.advanceTimersByTime(HOVER_OPEN_DELAY - 1));
    expect(screen.queryByRole("menu")).toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByRole("menu", { name: "文件夹列表" })).toBeInTheDocument();
    expect(trigger()).toHaveAttribute("aria-expanded", "true");

    fireEvent.pointerLeave(root());
    act(() => vi.advanceTimersByTime(HOVER_CLOSE_DELAY - 1));
    fireEvent.pointerEnter(root());
    act(() => vi.advanceTimersByTime(HOVER_CLOSE_DELAY * 2));
    expect(screen.getByRole("menu")).toBeInTheDocument();

    fireEvent.pointerLeave(root());
    act(() => vi.advanceTimersByTime(HOVER_CLOSE_DELAY));
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("does not open when the pointer passes through quickly", () => {
    vi.useFakeTimers();
    renderMenu();
    fireEvent.pointerEnter(root());
    act(() => vi.advanceTimersByTime(HOVER_OPEN_DELAY - 50));
    fireEvent.pointerLeave(root());
    act(() => vi.advanceTimersByTime(HOVER_OPEN_DELAY * 2));
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("stays open when opened by click and closes on an outside press", () => {
    vi.useFakeTimers();
    renderMenu();
    fireEvent.click(trigger());
    fireEvent.pointerLeave(root());
    act(() => vi.advanceTimersByTime(HOVER_CLOSE_DELAY * 2));
    expect(screen.getByRole("menu")).toBeInTheDocument();
    fireEvent.pointerDown(screen.getByRole("button", { name: "外部" }));
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("supports keyboard opening, arrow movement and Escape", async () => {
    const user = userEvent.setup();
    renderMenu();
    trigger().focus();
    await user.keyboard("{ArrowDown}");
    const items = screen.getAllByRole("menuitem");
    expect(items[0]).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(items[1]).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(items[0]).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(trigger()).toHaveFocus();
  });

  it("returns focus to the trigger when an item closes the menu", async () => {
    const user = userEvent.setup();
    renderMenu();
    await user.click(trigger());
    await user.click(screen.getByRole("menuitem", { name: "设计" }));
    expect(screen.queryByRole("menu")).toBeNull();
    expect(trigger()).toHaveFocus();
  });

  it("renders as a bottom sheet on phones", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
    const user = userEvent.setup();
    renderMenu();
    expect(trigger()).toHaveAttribute("aria-haspopup", "dialog");
    await user.click(trigger());
    const dialog = screen.getByRole("dialog", { name: "文件夹" });
    expect(dialog).toContainElement(screen.getByRole("menu", { name: "文件夹列表" }));
    await user.click(screen.getByRole("button", { name: "关闭文件夹" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
