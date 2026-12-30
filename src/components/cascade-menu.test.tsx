import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CASCADE_HOVER_DELAY, CascadeMenu, type CascadeLevel } from "./cascade-menu";

function setup(compact = false) {
  const enterDesign = vi.fn();
  const onExpand = vi.fn();
  const onDone = vi.fn();
  const root: CascadeLevel = {
    items: [
      {
        id: "design",
        label: "设计",
        meta: 3,
        onSelect: enterDesign,
        onExpand,
        submenu: () => ({
          items: [
            { id: "ref", label: "参考", meta: 0, submenu: () => ({ items: [], empty: "这里还没有收藏" }) },
            { id: "figma", label: "Figma", href: "https://figma.com/" },
          ],
        }),
      },
      { id: "unfiled", label: "未分类", meta: 2, onSelect: vi.fn() },
    ],
  };
  render(<CascadeMenu root={root} ariaLabel="文件夹" compact={compact} onDone={onDone} />);
  return { enterDesign, onExpand, onDone };
}

const item = (name: RegExp | string) => screen.getByRole("menuitem", { name });
const row = (name: RegExp) => item(name).closest(".cascade-row") as HTMLElement;

afterEach(() => vi.useRealTimers());

describe("CascadeMenu (desktop)", () => {
  it("expands the next level after a short hover and collapses when moving to a leaf", () => {
    vi.useFakeTimers();
    const { onExpand } = setup();
    fireEvent.pointerEnter(row(/^设计/));
    act(() => vi.advanceTimersByTime(CASCADE_HOVER_DELAY - 1));
    expect(screen.queryByRole("menu", { name: "设计" })).toBeNull();
    act(() => vi.advanceTimersByTime(1));
    const sub = screen.getByRole("menu", { name: "设计" });
    expect(within(sub).getByRole("menuitem", { name: /^参考/ })).toBeInTheDocument();
    expect(item(/^设计/)).toHaveAttribute("aria-expanded", "true");
    expect(onExpand).toHaveBeenCalledTimes(1);

    fireEvent.pointerEnter(row(/^设计/));
    act(() => vi.advanceTimersByTime(CASCADE_HOVER_DELAY));
    expect(onExpand).toHaveBeenCalledTimes(1);

    fireEvent.pointerEnter(row(/^未分类/));
    act(() => vi.advanceTimersByTime(CASCADE_HOVER_DELAY));
    expect(screen.queryByRole("menu", { name: "设计" })).toBeNull();
  });

  it("moves between levels with the arrow keys", async () => {
    const user = userEvent.setup();
    setup();
    item(/^设计/).focus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("menu", { name: "设计" })).toBeInTheDocument();
    expect(item(/^参考/)).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(item(/^Figma/)).toHaveFocus();
    expect(item(/^Figma/)).toHaveAttribute("href", "https://figma.com/");
    expect(item(/^Figma/)).toHaveAttribute("target", "_blank");
    await user.keyboard("{ArrowLeft}");
    expect(item(/^设计/)).toHaveFocus();
    expect(screen.queryByRole("menu", { name: "设计" })).toBeNull();
  });

  it("selects an item on click and reports completion", async () => {
    const user = userEvent.setup();
    const { enterDesign, onDone } = setup();
    await user.click(item(/^设计/));
    expect(enterDesign).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("shows the empty message of a loaded level", async () => {
    const user = userEvent.setup();
    setup();
    item(/^设计/).focus();
    await user.keyboard("{ArrowRight}{ArrowRight}");
    expect(screen.getByRole("menu", { name: "参考" })).toHaveTextContent("这里还没有收藏");
    expect(item("这里还没有收藏")).toHaveAttribute("aria-disabled", "true");
  });
});

describe("CascadeMenu (phone)", () => {
  it("drills down one level at a time with a back button and an explicit open row", async () => {
    const user = userEvent.setup();
    const { enterDesign, onExpand, onDone } = setup(true);
    await user.click(item(/^设计/));
    expect(enterDesign).not.toHaveBeenCalled();
    expect(onExpand).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("menu", { name: "设计" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /^未分类/ })).toBeNull();

    await user.click(item(/^参考/));
    expect(screen.getByText("这里还没有收藏")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "返回上一级" }));
    await user.click(item("打开「设计」"));
    expect(enterDesign).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("does not auto-focus the next or previous level item on pointer click, but preserves keyboard focus", async () => {
    const user = userEvent.setup();
    setup(true);

    await user.click(item(/^设计/));
    expect(item("打开「设计」")).not.toHaveFocus();
    expect(item(/^参考/)).not.toHaveFocus();

    await user.click(screen.getByRole("button", { name: "返回上一级" }));
    expect(item(/^设计/)).not.toHaveFocus();

    item(/^设计/).focus();
    await user.keyboard("{Enter}");
    expect(item("打开「设计」")).toHaveFocus();
  });
});
