import { act, fireEvent, render } from "@testing-library/react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RelativeTime, RelativeTimeProvider } from "./relative-time";

const item = "2026-12-01T20:00:00.000Z";
const initialTime = Date.parse(item) + 59_950;
const list = (
  <RelativeTimeProvider initialTime={initialTime}>
    <RelativeTime value={item} />
    <RelativeTime value="2026-11-10T19:00:00.000Z" prefix="更新于 " />
  </RelativeTimeProvider>
);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(initialTime);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it("hydrates the same text across a minute boundary and then follows the device", async () => {
  const container = document.createElement("div");
  container.innerHTML = renderToString(list);
  expect(container.querySelector("time")).toHaveTextContent("刚刚");
  expect(container).toHaveTextContent("更新于 2026-11-10");
  vi.setSystemTime(initialTime + 500);
  const onRecoverableError = vi.fn();
  let root!: Root;
  await act(async () => { root = hydrateRoot(container, list, { onRecoverableError }); });
  try {
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(container.querySelector("time")).toHaveTextContent("1 分钟前");
    expect(container.querySelector("time")).toHaveAttribute("datetime", item);
  } finally {
    act(() => root.unmount());
  }
});

it("shares one timer across labels, pauses in the background and catches up on return", () => {
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  const view = render(list);
  expect(vi.getTimerCount()).toBe(1);
  act(() => { vi.advanceTimersByTime(60_000); });
  expect(view.container.querySelector("time")).toHaveTextContent("1 分钟前");
  visibility.mockReturnValue("hidden");
  fireEvent(document, new Event("visibilitychange"));
  expect(vi.getTimerCount()).toBe(0);
  act(() => { vi.advanceTimersByTime(5 * 60_000); });
  visibility.mockReturnValue("visible");
  fireEvent(document, new Event("visibilitychange"));
  expect(view.container.querySelector("time")).toHaveTextContent("6 分钟前");
  view.unmount();
  expect(vi.getTimerCount()).toBe(0);
});
