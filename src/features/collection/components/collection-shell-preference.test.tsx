import { act, render } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { CollectionShell } from "./collection-shell";
import type { SidebarConfig } from "./collection-sidebar";

const sidebarRenders = vi.hoisted(() => ({ collapsed: [] as boolean[], toggle: undefined as undefined | (() => void) }));
vi.mock("./collection-sidebar", () => ({
  CollectionSidebar: (props: { collapsed?: boolean; onToggleCollapsed?: () => void }) => {
    sidebarRenders.collapsed.push(Boolean(props.collapsed));
    sidebarRenders.toggle = props.onToggleCollapsed;
    return null;
  },
}));
vi.mock("./mobile-bottom-nav", () => ({ MobileBottomNav: () => null }));
vi.mock("./mobile-directory-sheet", () => ({ MobileDirectorySheet: () => null }));

const sidebar = { kind: "site", email: "test@example.com", tags: [], tag: null, onTag: vi.fn() } as unknown as SidebarConfig;
const shell = <CollectionShell sidebar={sidebar} path={[]} onRoot={vi.fn()} search={null} primary={{ label: "新增收藏", icon: null, onClick: vi.fn() }}>内容</CollectionShell>;

afterEach(() => {
  sidebarRenders.collapsed = [];
  window.localStorage.clear();
  vi.restoreAllMocks();
});

it("renders the collapsed preference on the very first client render after navigation", () => {
  window.localStorage.setItem("pc.sidebar", "collapsed");
  const { container } = render(shell);
  expect(sidebarRenders.collapsed[0]).toBe(true);
  expect(sidebarRenders.collapsed).not.toContain(false);
  expect(container.querySelector("aside")).toHaveClass("is-collapsed");
});

it("keeps server markup expanded so hydration matches", () => {
  window.localStorage.setItem("pc.sidebar", "collapsed");
  expect(renderToString(shell)).toContain('data-sidebar="open"');
});

it("still toggles within the page when storage is unavailable", () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
  const { container } = render(shell);
  act(() => sidebarRenders.toggle?.());
  expect(container.querySelector("aside")).toHaveClass("is-collapsed");
  act(() => sidebarRenders.toggle?.());
  expect(container.querySelector("aside")).not.toHaveClass("is-collapsed");
});
