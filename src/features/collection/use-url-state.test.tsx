import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";
import { CollectionView } from "@/features/sites/components/collection-view";
import { SkillsView } from "@/features/skills/components/skills-view";
import { readBookmarks, readCollectionDataset } from "./reads";

vi.mock("./reads", () => ({
  readBookmarks: vi.fn(),
  readCollectionDataset: vi.fn(),
}));
vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  for (const method of ["pushState", "replaceState"] as const) {
    const original = window.history[method].bind(window.history);
    window.history[method] = (...args: Parameters<History[typeof method]>) => {
      original(args[0], args[1], args[2]);
      window.dispatchEvent(new PopStateEvent("popstate"));
    };
  }
  return {
    usePathname: () => window.location.pathname,
    useSearchParams: () => new URLSearchParams(useSyncExternalStore(listener => {
      window.addEventListener("popstate", listener);
      return () => window.removeEventListener("popstate", listener);
    }, () => window.location.search)),
  };
});

vi.mock("./components/collection-shell", () => ({
  CollectionShell: ({ sidebar, children }: {
    sidebar: { onTag: (tag: string) => void };
    children: ReactNode;
  }) => <>
    <button onClick={() => sidebar.onTag("blue")}>选择蓝色</button>
    {children}
  </>,
}));

it.each(["site", "skill"] as const)("restores %s filters and results from history without GETs", async kind => {
  const user = userEvent.setup();
  window.history.replaceState(null, "", kind === "site" ? "/sites?tag=red" : "/ai/skills?tag=red");
  const initialDataset = ["red", "blue"].map(color => ({
    id: color, title: color + " title", kind, tags: [color], folderId: null, externalId: null,
    url: "https://example.com/" + color, summary: null, note: null, siteName: null,
    faviconUrl: null, coverUrl: null, createdAt: "2026-01-01", updatedAt: "2026-01-01", meta: {},
  }));
  const props = {
    userId: "owner", email: "a@example.com", settings: { displayName: null, avatarUrl: null },
    initialDataset, initialFetchedAt: Date.now(), initialItems: [initialDataset[0]], initialTotal: 1,
    initialKey: "initial", folders: [], tags: [], unfiledCount: 2, stats: { total: 2, thisWeek: 0 },
    initialUrlState: { tag: "red", q: "", folder: null, sort: "recent" as const },
  };
  render(kind === "site" ? <CollectionView {...props} kind="site" />
    : <SkillsView {...props} partialCount={0} savedExternalIds={[]} />);
  const check = async (color: string, other: string) => {
    await waitFor(() => expect(new URLSearchParams(location.search).get("tag")).toBe(color));
    expect(await screen.findByText(color + " title")).toBeVisible();
    expect(screen.queryByText(other + " title")).toBeNull();
  };
  await check("red", "blue");
  await user.click(screen.getByRole("button", { name: "选择蓝色" }));
  await check("blue", "red");
  await act(async () => window.history.back());
  await check("red", "blue");
  await act(async () => window.history.forward());
  await check("blue", "red");
  expect(readBookmarks).not.toHaveBeenCalled();
  expect(readCollectionDataset).not.toHaveBeenCalled();
});
