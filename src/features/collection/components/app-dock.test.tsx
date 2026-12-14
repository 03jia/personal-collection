import { act, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { AppDock } from "./app-dock";

import { setMemosInbox } from "@/features/memos/components/memos-inbox-store";
import { clearMemoCache } from "@/features/memos/components/memo-cache";
import { SESSION_EXPIRED_EVENT } from "@/lib/read-api";

vi.mock("next/link", () => ({
  default: ({ prefetch, ...props }: React.ComponentProps<"a"> & { prefetch?: boolean }) => (
    <a {...props} data-prefetch={String(prefetch)} />
  ),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/memos",
  useSearchParams: () => new URLSearchParams("view=inbox&tag=%E7%A8%8D%E5%90%8E"),
}));

it("uses four real destinations and preserves the active page's filters", () => {
  render(<AppDock active="memos" memosInbox={3} />);
  const nav = within(screen.getByRole("navigation", { name: "主导航" }));
  expect(nav.getAllByRole("link").map((link) => link.getAttribute("aria-label"))).toEqual(["网站", "Skills", "随记", "我的"]);
  expect(nav.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
    "/sites",
    "/skills",
    "/memos?view=inbox&tag=%E7%A8%8D%E5%90%8E",
    "/me",
  ]);
  expect(nav.getByRole("link", { name: "随记" })).toHaveAttribute("aria-current", "page");
  expect(within(nav.getByRole("link", { name: "随记" })).getByText("3")).toBeInTheDocument();
  expect(nav.getByRole("link", { name: "我的" })).not.toHaveAttribute("aria-current");
});

it("does not prefetch each local filter URL while keeping the other collection warm", () => {
  render(<AppDock active="site" />);
  expect(screen.getByRole("link", { name: "网站" })).toHaveAttribute("data-prefetch", "false");
  expect(screen.getByRole("link", { name: "Skills" })).toHaveAttribute("data-prefetch", "true");
});

it.each([0, undefined])("does not invent a badge when inbox is %s", (memosInbox) => {
  render(<AppDock active="me" memosInbox={memosInbox} />);
  expect(screen.getByRole("link", { name: "随记" })).toHaveTextContent(/^随记$/);
  expect(screen.getByRole("link", { name: "我的" })).toHaveAttribute("aria-current", "page");
});

it("renders the page's search and primary action slots only when given", () => {
  const { rerender, container } = render(<AppDock active="me" />);
  expect(container.querySelector(".dock-divider")).toBeNull();
  rerender(<AppDock active="site" search={<input aria-label="搜索收藏" />} primary={<button type="button">新增收藏</button>} />);
  expect(screen.getByLabelText("搜索收藏")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "新增收藏" })).toBeInTheDocument();
});

it("shares counts by account and clears overrides on expiry and cache reset", () => {
  const dock = (userId: string) => <AppDock active="me" userId={userId} memosInbox={1} />;
  const { rerender } = render(<>{dock("a")}{dock("a")}</>);
  act(() => setMemosInbox("a", 7));
  expect(screen.getAllByText("7")).toHaveLength(2);
  rerender(dock("b"));
  expect(screen.getByText("1")).toBeVisible();
  act(() => setMemosInbox("b", 3));
  act(() => { window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT, { detail: "b" })); });
  expect(screen.getByText("1")).toBeVisible();
  rerender(dock("a"));
  expect(screen.getByText("7")).toBeVisible();
  act(() => clearMemoCache());
  expect(screen.getByText("1")).toBeVisible();
});
