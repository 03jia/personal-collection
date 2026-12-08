import { render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { MobileBottomNav } from "./mobile-bottom-nav";

vi.mock("next/link", () => ({ default: "a" }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/memos",
  useSearchParams: () => new URLSearchParams("view=inbox&tag=%E7%A8%8D%E5%90%8E"),
}));

it("uses four real destinations and preserves the active page's filters", () => {
  render(<MobileBottomNav active="memos" memosInbox={3} />);
  const nav = within(screen.getByRole("navigation", { name: "手机主导航" }));
  expect(nav.getAllByRole("link").map((link) => link.getAttribute("aria-label"))).toEqual(["网站", "Skill", "随记", "我的"]);
  expect(nav.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/sites", "/skills", "/memos?view=inbox&tag=%E7%A8%8D%E5%90%8E", "/me"]);
  expect(nav.getByRole("link", { name: "随记" })).toHaveAttribute("aria-current", "page");
  expect(within(nav.getByRole("link", { name: "随记" })).getByText("3")).toBeInTheDocument();
  expect(nav.getByRole("link", { name: "我的" })).not.toHaveAttribute("aria-current");
});

it.each([0, undefined])("does not invent a badge when inbox is %s", (memosInbox) => {
  render(<MobileBottomNav active="me" memosInbox={memosInbox} />);
  expect(screen.getByRole("link", { name: "随记" })).toHaveTextContent(/^随记$/);
  expect(screen.getByRole("link", { name: "我的" })).toHaveAttribute("aria-current", "page");
});
