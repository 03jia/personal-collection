import { startNavigationProgress } from "@/components/navigation-progress";
import { usePathname } from "next/navigation";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearDockPrefetch } from "./dock-prefetch";
import { AppDock } from "./app-dock";

import { setMemosInbox } from "@/features/memos/components/memos-inbox-store";
import { clearMemoCache } from "@/features/memos/components/memo-cache";
import { SESSION_EXPIRED_EVENT } from "@/lib/read-api";

vi.mock("@/components/navigation-progress", () => ({ startNavigationProgress: vi.fn() }));
vi.mock("next/link", () => ({
  default: ({ prefetch, onNavigate, ...props }: React.ComponentProps<"a"> & {
    prefetch?: boolean;
    onNavigate?: () => void;
  }) => (
    <a {...props} data-prefetch={String(prefetch)} onClick={event => {
      event.preventDefault();
      onNavigate?.();
    }} />
  ),
}));
vi.mock("next/navigation", () => ({
  usePathname: vi.fn(() => "/memos"),
  useSearchParams: () => new URLSearchParams("view=inbox&tag=%E7%A8%8D%E5%90%8E"),
}));

it("uses four real destinations and preserves the active page's filters", () => {
  render(<AppDock active="memos" memosInbox={3} />);
  const nav = within(screen.getByRole("navigation", { name: "主导航" }));
  expect(nav.getAllByRole("link").map((link) => link.getAttribute("aria-label"))).toEqual(["网站", "AI", "随记", "我的"]);
  expect(nav.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
    "/sites",
    "/ai/skills",
    "/memos?view=inbox&tag=%E7%A8%8D%E5%90%8E",
    "/me",
  ]);
  expect(nav.getByRole("link", { name: "随记" })).toHaveAttribute("aria-current", "page");
  expect(within(nav.getByRole("link", { name: "随记" })).getByText("3")).toBeInTheDocument();
  expect(nav.getByRole("link", { name: "我的" })).not.toHaveAttribute("aria-current");
});

const messages = vi.hoisted(() => new EventTarget());
vi.mock("@/lib/cache-sync", () => ({
  subscribeChanges: (owner: string, domain: string, refresh: () => void) => {
    const key = owner + domain;
    messages.addEventListener(key, refresh);
    return () => messages.removeEventListener(key, refresh);
  },
}));

describe("Dock prefetch", () => {
  const link = (name: string) => screen.getByRole("link", { name });
  const enabled = () => screen.getAllByRole("link")
    .filter(item => item.dataset.prefetch === "true").map(item => item.dataset.kind);
  const tick = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

  beforeEach(() => {
    clearDockPrefetch();
    vi.useFakeTimers();
    vi.stubGlobal("requestIdleCallback", undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it.each(["mouseEnter", "pointerDown", "focus"] as const)("prioritizes %s and delays the idle queue", event => {
    render(<AppDock active="memos" />);
    for (const item of screen.getAllByRole("link")) expect(item.dataset.prefetch).toBe("false");
    fireEvent[event](link("随记"));
    expect(enabled()).toEqual([]);
    tick(550);
    fireEvent[event](link("AI"));
    expect(enabled()).toEqual(["ai"]);
    tick(799);
    expect(enabled()).toEqual(["ai"]);
    tick(1);
    expect(enabled()).toEqual(["ai", "me"]);
  });

  it.each([
    ["site", ["me", "ai", "memos"]],
    ["ai", ["me", "site", "memos"]],
    ["memos", ["me", "site", "ai"]],
    ["me", ["site", "memos", "ai"]],
  ] as const)("serializes warmup from %s", (active, order) => {
    render(<AppDock active={active} />);
    order.forEach((target, index) => {
      tick(index ? 799 : 599);
      expect(enabled()).toHaveLength(index);
      tick(1);
      expect(enabled()).toContain(target);
      expect(enabled()).toHaveLength(index + 1);
    });
    expect(enabled()).not.toContain(active);
  });

  it.each([{ saveData: true }, { effectiveType: "2g" }, { effectiveType: "slow-2g" }])("respects %o except on intent", connection => {
    vi.stubGlobal("navigator", { connection });
    render(<AppDock active="site" />);
    tick(5000);
    expect(enabled()).toEqual([]);
    fireEvent.focus(link("我的"));
    expect(enabled()).toEqual(["me"]);
  });

  it("stops prefetching offline without disabling navigation and resumes on reconnect", () => {
    const online = vi.spyOn(navigator, "onLine", "get");
    const view = render(<AppDock active="memos" />);
    tick(500);
    online.mockReturnValue(false);
    fireEvent(window, new Event("offline"));
    tick(3000);
    expect(enabled()).toEqual([]);
    fireEvent.focus(link("AI"));
    expect(enabled()).toEqual([]);
    expect(link("AI")).toHaveAttribute("href", "/ai/skills");
    online.mockReturnValue(true);
    fireEvent(window, new Event("online"));
    tick(600);
    expect(enabled()).toEqual(["me"]);
    view.unmount();
    fireEvent(window, new Event("online"));
    expect(vi.getTimerCount()).toBe(0);
  });

  it("cancels idle work on hide and unmount and resumes only when visible", () => {
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    const request = vi.fn(() => 7);
    const cancel = vi.fn();
    vi.stubGlobal("requestIdleCallback", request);
    vi.stubGlobal("cancelIdleCallback", cancel);
    const view = render(<AppDock active="me" />);
    tick(600);
    expect(request).toHaveBeenCalledTimes(1);
    expect(enabled()).toEqual([]);
    visibility.mockReturnValue("hidden");
    fireEvent(document, new Event("visibilitychange"));
    expect(cancel).toHaveBeenCalledWith(7);
    tick(5000);
    expect(request).toHaveBeenCalledTimes(1);
    visibility.mockReturnValue("visible");
    fireEvent(document, new Event("visibilitychange"));
    tick(600);
    expect(request).toHaveBeenCalledTimes(2);
    view.unmount();
    expect(cancel).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("deduplicates for 30s per account and never shares anonymous state", () => {
    function visit(owner?: string) {
      const view = render(<AppDock active="me" userId={owner} />);
      tick(2200);
      const targets = enabled();
      view.unmount();
      return targets;
    }
    expect(visit("a")).toHaveLength(3);
    expect(visit("a")).toEqual([]);
    expect(visit("b")).toHaveLength(3);
    expect(visit()).toHaveLength(3);
    expect(visit()).toHaveLength(3);
    tick(30000);
    expect(visit("a")).toHaveLength(3);
  });

  it("releases a skipped destination when its 30-second window expires", () => {
    const dock = <AppDock active="site" userId="a" />;
    const first = render(dock);
    tick(2200);
    first.unmount();
    render(dock);
    tick(28399);
    expect(enabled()).toEqual([]);
    tick(1);
    expect(enabled()).toEqual(["me"]);
  });

  it("measures elapsed time even when the device clock moves backwards", () => {
    const dock = <AppDock active="site" userId="a" />;
    const first = render(dock);
    tick(2200);
    first.unmount();
    vi.setSystemTime(Date.now() - 31 * 86_400_000);
    render(dock);
    tick(28399);
    expect(enabled()).toEqual([]);
    tick(1);
    expect(enabled()).toEqual(["me"]);
  });

  it.each(["skill", "prompt"])("invalidates AI for %s changes and resets expired owners", domain => {
    const dock = <AppDock active="me" userId="a" />;
    const view = render(dock);
    tick(2200);
    view.unmount();
    const second = render(dock);
    tick(2200);
    expect(enabled()).toEqual([]);
    fireEvent.mouseEnter(link("网站"));
    expect(enabled()).toEqual(["site"]);
    act(() => { messages.dispatchEvent(new Event("bsite")); });
    expect(enabled()).toEqual(["site"]);
    act(() => { messages.dispatchEvent(new Event("a" + domain)); });
    tick(800);
    expect(enabled()).toEqual(["site", "ai"]);
    fireEvent(window, new CustomEvent(SESSION_EXPIRED_EVENT, { detail: "b" }));
    expect(enabled()).toHaveLength(2);
    fireEvent(window, new CustomEvent(SESSION_EXPIRED_EVENT, { detail: "a" }));
    expect(enabled()).toEqual([]);
    second.unmount();
    render(dock);
    tick(2200);
    expect(enabled()).toHaveLength(3);
    act(() => clearDockPrefetch("a"));
    expect(enabled()).toEqual([]);
  });
});

it.each([0, undefined])("does not invent a badge when inbox is %s", (memosInbox) => {
  render(<AppDock active="me" memosInbox={memosInbox} />);
  expect(screen.getByRole("link", { name: "随记" })).toHaveTextContent(/^随记$/);
  expect(screen.getByRole("link", { name: "我的" })).toHaveAttribute("aria-current", "page");
});

it("separates navigation and the sole Skills action without a search box", () => {
  const { rerender, container } = render(<AppDock active="me" />);
  expect(container.querySelector(".dock-divider")).toBeNull();
  rerender(<AppDock active="ai" primary={<button type="button">发现 Skill</button>} />);
  expect(container.querySelector(".dock-divider")).toBeInTheDocument();
  expect(screen.queryByRole("searchbox")).toBeNull();
  expect(screen.getByRole("button", { name: "发现 Skill" })).toBeInTheDocument();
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

it.each(["/ai/skills", "/ai/prompts"])("preserves %s and its query when AI is active", path => {
  vi.mocked(usePathname).mockReturnValueOnce(path);
  render(<AppDock active="ai" />);
  expect(screen.getByRole("link", { name: "AI" })).toHaveAttribute("href", path + "?view=inbox&tag=%E7%A8%8D%E5%90%8E");
});

it("starts progress only when leaving the active Dock page", () => {
  render(<AppDock active="memos" />);
  fireEvent.click(screen.getByRole("link", { name: "随记" }));
  expect(startNavigationProgress).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("link", { name: "AI" }));
  expect(startNavigationProgress).toHaveBeenCalledOnce();
});

it("renders mini UserAvatar in the Me tab when avatar prop is provided and falls back to UserIcon otherwise", () => {
  const { rerender } = render(<AppDock active="site" />);
  const meLinkDefault = screen.getByRole("link", { name: "我的" });
  expect(meLinkDefault.querySelector(".dock-avatar")).toBeNull();
  expect(meLinkDefault.querySelector("svg")).not.toBeNull();

  rerender(
    <AppDock
      active="me"
      avatar={{ name: "书桌", email: "desk@example.com", avatarUrl: null }}
    />,
  );
  const meLinkAvatar = screen.getByRole("link", { name: "我的" });
  const avatar = meLinkAvatar.querySelector(".dock-avatar") as HTMLElement;
  expect(avatar).not.toBeNull();
  expect(avatar).toHaveClass("is-active", "md:hidden");
  expect(avatar).toHaveTextContent("书");
  const desktopIcon = meLinkAvatar.querySelector("svg");
  expect(desktopIcon).not.toBeNull();
  expect(desktopIcon).toHaveClass("hidden", "md:block");
});
