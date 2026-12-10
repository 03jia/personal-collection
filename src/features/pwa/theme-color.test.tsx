import { act, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PwaProvider } from "./pwa-provider";

const root = document.documentElement;

afterEach(() => {
  document.head.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.remove());
  root.style.removeProperty("--bg");
  delete root.dataset.theme;
  vi.unstubAllGlobals();
});

it("syncs both theme-color tags with the actual theme, including system changes, and cleans up", async () => {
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
    meta.media = `(prefers-color-scheme: ${scheme})`;
    document.head.append(meta);
  }
  const colors = () => Array.from(document.head.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')).map((meta) => meta.content);
  root.style.setProperty("--bg", "#f2ede5");
  const { unmount } = render(<PwaProvider>页面</PwaProvider>);
  expect(colors()).toEqual(["#f2ede5", "#f2ede5"]);

  await act(async () => {
    root.style.setProperty("--bg", "#16130f");
    root.dataset.theme = "dark";
  });
  await waitFor(() => expect(colors()).toEqual(["#16130f", "#16130f"]));

  await act(async () => {
    root.style.setProperty("--bg", "#f2ede5");
    delete root.dataset.theme;
  });
  expect(colors()).toEqual(["#f2ede5", "#f2ede5"]);
  root.style.setProperty("--bg", "#16130f");
  act(() => change?.());
  expect(colors()).toEqual(["#16130f", "#16130f"]);

  unmount();
  expect(remove).toHaveBeenCalledWith("change", change);
  await act(async () => {
    root.style.setProperty("--bg", "#f2ede5");
    root.dataset.theme = "light";
  });
  expect(colors()).toEqual(["#16130f", "#16130f"]);
});

it("resyncs theme-color after route changes re-render head metadata", async () => {
  vi.stubGlobal("matchMedia", vi.fn(() => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })));
  const addMeta = (scheme: string, content: string) => {
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    meta.media = `(prefers-color-scheme: ${scheme})`;
    meta.content = content;
    document.head.append(meta);
    return meta;
  };
  const colors = () => Array.from(document.head.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')).map((meta) => meta.content);
  const light = addMeta("light", "#f2ede5");
  addMeta("dark", "#16130f");
  root.style.setProperty("--bg", "#16130f");
  render(<PwaProvider>页面</PwaProvider>);
  expect(colors()).toEqual(["#16130f", "#16130f"]);

  // 路由切换后 Next 把属性改回根布局声明的值。
  light.content = "#f2ede5";
  await waitFor(() => expect(colors()).toEqual(["#16130f", "#16130f"]));

  // 或者把元素整体替换成新的。
  document.head.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.remove());
  addMeta("light", "#f2ede5");
  addMeta("dark", "#16130f");
  await waitFor(() => expect(colors()).toEqual(["#16130f", "#16130f"]));
});
