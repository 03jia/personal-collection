import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { TagNavMenu } from "./tag-nav-menu";

const tags = [{ name: "设计", count: 3 }, { name: "阅读", count: 1 }];

it("filters by a tag, toggles it off and closes after each choice", async () => {
  const user = userEvent.setup();
  const onTag = vi.fn();
  const { rerender } = render(<TagNavMenu tags={tags} current={null} active={false} onTag={onTag} />);
  await user.click(screen.getByRole("button", { name: "标签" }));
  await user.click(screen.getByRole("menuitem", { name: "筛选标签 设计" }));
  expect(onTag).toHaveBeenLastCalledWith("设计");
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());

  rerender(<TagNavMenu tags={tags} current="设计" active onTag={onTag} />);
  await user.click(screen.getByRole("button", { name: "标签" }));
  expect(screen.getByRole("menuitem", { name: "筛选标签 设计" })).toHaveAttribute("aria-current", "true");
  await user.click(screen.getByRole("menuitem", { name: "筛选标签 设计" }));
  expect(onTag).toHaveBeenLastCalledWith(null);
});

it("offers tag management and clearing from the footer", async () => {
  const user = userEvent.setup();
  const onTag = vi.fn();
  const onManage = vi.fn();
  render(<TagNavMenu tags={tags} current="阅读" active onTag={onTag} onManage={onManage} />);
  await user.click(screen.getByRole("button", { name: "标签" }));
  await user.click(screen.getByRole("menuitem", { name: "管理标签" }));
  expect(onManage).toHaveBeenCalledTimes(1);
  await user.click(screen.getByRole("button", { name: "标签" }));
  await user.click(screen.getByRole("menuitem", { name: "清除筛选" }));
  expect(onTag).toHaveBeenLastCalledWith(null);
});
