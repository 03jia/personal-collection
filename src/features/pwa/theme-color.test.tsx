import { act, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { usePathname } from "next/navigation";
import { PwaProvider } from "./pwa-provider";

vi.mock("next/navigation", () => ({ usePathname: vi.fn(() => "/memos") }));

function expectThemeColor(color: string) {
  const tags = document.head.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
  expect(tags).toHaveLength(1);
  expect(tags[0].hasAttribute("media")).toBe(false);
  expect(tags[0].content).toBe(color);
  return tags[0];
}

const root = document.documentElement;

afterEach(() => {
  document.head.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.remove());
  root.style.removeProperty("--bg");
  delete root.dataset.theme;
  vi.unstubAllGlobals();
});

it("syncs a single theme-color tag with the actual theme, including system changes, and cleans up", async () => {
  let change: (() => void) | undefined;
  const remove = vi.fn();
  vi.stubGlobal("matchMedia", vi.fn((query: string) => ({
    matches: false,
    addEventListener: vi.fn((_event, listener) => { if (query.includes("color-scheme")) change = listener; }),
    removeEventListener: remove,
  })));
  for (const scheme of ["light", "dark"]) {
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    meta.setAttribute("media", `(prefers-color-scheme: ${scheme})`);
    document.head.append(meta);
  }
  root.style.setProperty("--bg", "#f2ede5");
  const { unmount } = render(<PwaProvider>页面</PwaProvider>);
  expectThemeColor("#f2ede5");

  await act(async () => {
    root.style.setProperty("--bg", "#16130f");
    root.dataset.theme = "dark";
  });
  await waitFor(() => expectThemeColor("#16130f"));

  await act(async () => {
    root.style.setProperty("--bg", "#f2ede5");
    delete root.dataset.theme;
  });
  expectThemeColor("#f2ede5");
  root.style.setProperty("--bg", "#16130f");
  act(() => change?.());
  expectThemeColor("#16130f");

  unmount();
  expect(remove).toHaveBeenCalledWith("change", change);
  await act(async () => {
    root.style.setProperty("--bg", "#f2ede5");
    root.dataset.theme = "light";
    document.head.querySelector('meta[name="theme-color"]')?.remove();
  });
  expect(document.head.querySelector('meta[name="theme-color"]')).toBeNull();
});

it("resyncs on navigation and repairs late head updates without replacing a valid tag", async () => {
  root.style.setProperty("--bg", "#16130f");
  const { rerender, unmount } = render(<PwaProvider>随记</PwaProvider>);
  expectThemeColor("#16130f");

  root.style.setProperty("--bg", "#f2ede5");
  vi.mocked(usePathname).mockReturnValueOnce("/skills");
  rerender(<PwaProvider>Skills</PwaProvider>);
  expectThemeColor("#f2ede5");

  const extra = document.createElement("meta");
  extra.name = "theme-color";
  extra.content = "#16130f";
  extra.setAttribute("media", "(prefers-color-scheme: dark)");
  document.head.append(extra);
  await waitFor(() => expectThemeColor("#f2ede5"));
  // 模拟 React 在后续提交中卸载旧的路由元数据。
  extra.parentNode!.removeChild(extra);
  const tag = expectThemeColor("#f2ede5");
  await act(async () => { tag.content = "#16130f"; });
  const repaired = expectThemeColor("#f2ede5");
  await act(async () => { root.dataset.theme = "light"; });
  expect(expectThemeColor("#f2ede5")).toBe(repaired);
  unmount();
});
