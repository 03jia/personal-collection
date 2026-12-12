import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LazyMotion, domMax } from "motion/react";
import { describe, expect, it, vi } from "vitest";
import { PrimaryAction } from "./primary-action";

function setup(withMenu = true) {
  const handlers = { main: vi.fn(), importBookmarks: vi.fn(), bookmarklet: vi.fn() };
  render(
    <LazyMotion features={domMax}>
      <button type="button">外部</button>
      <PrimaryAction
        label="新增收藏"
        icon={null}
        onClick={handlers.main}
        menu={
          withMenu
            ? [
                { label: "导入书签", icon: null, onSelect: handlers.importBookmarks },
                { label: "一键保存", icon: null, onSelect: handlers.bookmarklet },
              ]
            : undefined
        }
      />
    </LazyMotion>,
  );
  return handlers;
}

const trigger = () => screen.getByRole("button", { name: "更多操作" });

describe("PrimaryAction", () => {
  it("runs the primary action and has no menu trigger without secondary items", async () => {
    const handlers = setup(false);
    await userEvent.setup().click(screen.getByRole("button", { name: "新增收藏" }));
    expect(handlers.main).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "更多操作" })).not.toBeInTheDocument();
  });

  it("opens with ArrowDown, cycles items and returns focus on Escape", async () => {
    const user = userEvent.setup();
    setup();
    expect(trigger()).toHaveAttribute("aria-haspopup", "menu");
    expect(trigger()).toHaveAttribute("aria-expanded", "false");
    trigger().focus();
    await user.keyboard("{ArrowDown}");
    const items = screen.getAllByRole("menuitem");
    await waitFor(() => expect(items[0]).toHaveFocus());
    expect(trigger()).toHaveAttribute("aria-expanded", "true");
    await user.keyboard("{ArrowDown}");
    expect(items[1]).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(items[0]).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(trigger()).toHaveFocus();
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
  });

  it("runs a menu item, closes the menu and returns focus to the trigger", async () => {
    const user = userEvent.setup();
    const handlers = setup();
    await user.click(trigger());
    await user.click(screen.getByRole("menuitem", { name: "一键保存" }));
    expect(handlers.bookmarklet).toHaveBeenCalledTimes(1);
    expect(handlers.main).not.toHaveBeenCalled();
    expect(trigger()).toHaveFocus();
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
  });

  it("closes when clicking outside", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(trigger());
    expect(screen.getByRole("menu")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "外部" }));
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
  });
});
