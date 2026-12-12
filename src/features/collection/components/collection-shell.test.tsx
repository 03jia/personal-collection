import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { CollectionShell } from "./collection-shell";
import type { SidebarConfig } from "./collection-sidebar";

vi.mock("next/link", () => ({ default: ({ prefetch, ...props }: React.ComponentProps<"a"> & { prefetch?: boolean }) => <a {...props} data-prefetch={String(prefetch)} />, useLinkStatus: () => ({ pending: false }) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/sites", useSearchParams: () => new URLSearchParams("folder=design") }));
vi.mock("./folder-rail", () => ({ FolderRail: () => null }));
vi.mock("./logout-button", () => ({ LogoutButton: () => null }));
vi.mock("@/features/settings/components/settings-dialog", () => ({ SettingsDialog: () => null }));

const sidebar: SidebarConfig = {
  kind: "site", email: "test@example.com",
  settings: { displayName: null, avatarUrl: null },
  folders: [], tags: [], folder: null, tag: null,
  stats: { total: 0, thisWeek: 0 }, unfiledCount: 0,
  onFolder: vi.fn(), onTag: vi.fn(),
};

it("closes mobile navigation from inside or with Escape and returns focus to its trigger", async () => {
  const user = userEvent.setup();
  render(<CollectionShell sidebar={sidebar} path={[]} onRoot={vi.fn()} search={null} primary={{ label: "新增收藏", icon: null, onClick: vi.fn() }}>内容</CollectionShell>);
  const trigger = screen.getByRole("button", { name: "打开目录" });
  await user.click(trigger);
  let dialog = screen.getByRole("dialog", { name: "目录" });
  expect(dialog).toContainElement(document.activeElement as HTMLElement);
  expect(document.body.style.overflow).toBe("hidden");
  await user.click(within(dialog).getByRole("button", { name: "关闭目录" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
  expect(document.body.style.overflow).not.toBe("hidden");

  await user.click(trigger);
  dialog = screen.getByRole("dialog", { name: "目录" });
  const buttons = within(dialog).getAllByRole("button");
  buttons.at(-1)!.focus();
  await user.tab();
  expect(dialog).toContainElement(document.activeElement as HTMLElement);
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
});

it("closes the directory and releases scroll lock when switching to desktop, then removes the listener", async () => {
  const listeners = new Set<() => void>();
  const media = { matches: false, addEventListener: (_: string, fn: () => void) => listeners.add(fn), removeEventListener: (_: string, fn: () => void) => listeners.delete(fn) };
  vi.stubGlobal("matchMedia", () => media);
  try {
    const { unmount } = render(<CollectionShell sidebar={sidebar} path={[]} onRoot={vi.fn()} search={null} primary={{ label: "新增收藏", icon: null, onClick: vi.fn() }}>内容</CollectionShell>);
    await userEvent.setup().click(screen.getByRole("button", { name: "打开目录" }));
    expect(document.body.style.overflow).toBe("hidden");
    act(() => { media.matches = true; listeners.forEach((fn) => fn()); });
    expect(screen.queryByRole("dialog", { name: "目录" })).not.toBeInTheDocument();
    expect(document.body.style.overflow).not.toBe("hidden");
    await waitFor(() => expect(document.getElementById("main")).toHaveFocus());
    unmount(); expect(listeners.size).toBe(0);
  } finally { vi.unstubAllGlobals(); }
});
