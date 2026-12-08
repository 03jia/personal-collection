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
