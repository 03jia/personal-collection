import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NavigationProgress, startNavigationProgress } from "./navigation-progress";

let pathname = "/";
let query = "";
vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useSearchParams: () => new URLSearchParams(query),
}));

const navigating = () => document.documentElement.dataset.navigating;
const cancel = (event: Event) => event.preventDefault();
beforeEach(() => {
  pathname = "/";
  query = "";
  vi.useFakeTimers();
  // After the document listener, suppress jsdom's native navigation.
  window.addEventListener("click", cancel);
});
afterEach(() => {
  window.removeEventListener("click", cancel);
  vi.useRealTimers();
});

it.each(["/sites", "?q=a"])("finishes when %s commits", href => {
  const tree = () => <><NavigationProgress /><a href={href}><span>go</span></a></>;
  const { rerender } = render(tree());
  fireEvent.click(screen.getByText("go"));
  expect(navigating()).toBe("true");
  const bar = screen.getByRole("progressbar", { name: "页面加载中" });
  if (href.startsWith("?")) query = href;
  else pathname = href;
  rerender(tree());
  expect(navigating()).toBeUndefined();
  expect(bar).toHaveAttribute("data-state", "done");
  act(() => vi.advanceTimersByTime(300));
  expect(bar).toHaveAttribute("data-state", "idle");
});

it("ignores local anchors, external links, other targets and cancelled clicks", () => {
  render(<><NavigationProgress />
    <a href={location.href}>current</a><a href="#main">skip</a>
    <a href="https://example.org/">external</a><a href="mailto:test@example.org">email</a>
    <a href="/sites" target="_blank">blank</a><a href="/sites" download>download</a>
    <a href="/sites" onClick={event => event.preventDefault()}>cancel</a>
    <button>button</button>
  </>);
  for (const item of screen.getAllByRole("link").concat(screen.getByRole("button"))) {
    fireEvent.click(item);
    expect(navigating()).toBeUndefined();
  }
});

it("ignores modified clicks and secondary buttons", () => {
  render(<><NavigationProgress /><a href="/me">me</a></>);
  for (const options of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
    fireEvent.click(screen.getByText("me"), options);
    expect(navigating()).toBeUndefined();
  }
});

it.each(["pageshow", "popstate"])("recovers on %s and cancels stale timers", event => {
  const { unmount } = render(<NavigationProgress />);
  act(startNavigationProgress);
  expect(navigating()).toBe("true");
  fireEvent(window, new Event(event));
  expect(navigating()).toBeUndefined();
  act(startNavigationProgress);
  act(() => vi.advanceTimersByTime(350));
  expect(screen.getByRole("progressbar")).toBeVisible();
  unmount();
  expect(navigating()).toBeUndefined();
  expect(vi.getTimerCount()).toBe(0);
});

it("times out stalled navigation", () => {
  render(<NavigationProgress />);
  act(startNavigationProgress);
  act(() => vi.advanceTimersByTime(12_000));
  expect(navigating()).toBeUndefined();
  expect(screen.queryByRole("progressbar")).toBeNull();
});
