import { beforeEach, expect, it, vi } from "vitest";
import { requirePageUser } from "@/features/auth/actions";
import { countBookmarksByKind } from "@/server/db/bookmarks";
import { countMemoTotals } from "@/server/db/memos";
import { getPublicSettings } from "@/server/db/user-settings";
import type { PublicUserSettings } from "@/server/db/user-settings";
import MePage from "./page";

vi.mock("@/features/auth/actions", () => ({ requirePageUser: vi.fn() }));
vi.mock("@/server/db/user-settings", () => ({ getPublicSettings: vi.fn() }));
vi.mock("@/server/db/bookmarks", () => ({ countBookmarksByKind: vi.fn() }));
vi.mock("@/server/db/memos", () => ({ countMemoTotals: vi.fn() }));
vi.mock("@/features/settings/components/account-view", () => ({ AccountView: vi.fn() }));
beforeEach(() => vi.resetAllMocks());

it("authenticates /me before reading the current user's public snapshot and library stats", async () => {
  const order: string[] = [];
  vi.mocked(requirePageUser).mockImplementation(async () => { order.push("auth"); return { id: "user-a", email: "test@example.com" }; });
  const settings: PublicUserSettings = { displayName: "测试", avatarUrl: null };
  vi.mocked(getPublicSettings).mockImplementation(async () => { order.push("settings"); return settings; });
  vi.mocked(countBookmarksByKind).mockImplementation(async () => {
    order.push("bookmarks");
    return { site: 12, skill: 5, prompt: 8, term: 7 };
  });
  vi.mocked(countMemoTotals).mockImplementation(async () => {
    order.push("memos");
    return { note: 4, inbox: 3, done: 2, today: 1 };
  });
  const page = await MePage();
  expect(requirePageUser).toHaveBeenCalledWith("/me");
  expect(getPublicSettings).toHaveBeenCalledExactlyOnceWith("user-a");
  expect(countBookmarksByKind).toHaveBeenCalledExactlyOnceWith("user-a");
  expect(countMemoTotals).toHaveBeenCalledExactlyOnceWith("user-a");
  expect(order[0]).toBe("auth");
  expect(order).toEqual(expect.arrayContaining(["auth", "settings", "bookmarks", "memos"]));
  expect(page.props).toEqual({
    userId: "user-a",
    email: "test@example.com",
    settings,
    memosInbox: 3,
    isDemo: false,
    stats: {
      sites: 12,
      skills: 5,
      prompts: 8,
      terms: 7,
      memos: 9,
      memosInbox: 3,
    },
  });
});

it("does not read any user data if authentication redirects", async () => {
  vi.mocked(requirePageUser).mockRejectedValue(new Error("login redirect"));
  await expect(MePage()).rejects.toThrow("login redirect");
  expect(getPublicSettings).not.toHaveBeenCalled();
  expect(countBookmarksByKind).not.toHaveBeenCalled();
  expect(countMemoTotals).not.toHaveBeenCalled();
});
