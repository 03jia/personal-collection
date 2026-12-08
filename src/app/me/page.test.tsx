import { beforeEach, expect, it, vi } from "vitest";
import { requirePageUser } from "@/features/auth/actions";
import { getPublicSettings } from "@/server/db/user-settings";
import { countMemos } from "@/server/db/memos";
import type { PublicUserSettings } from "@/server/db/user-settings";
import MePage from "./page";

vi.mock("@/features/auth/actions", () => ({ requirePageUser: vi.fn() }));
vi.mock("@/server/db/user-settings", () => ({ getPublicSettings: vi.fn() }));
vi.mock("@/server/db/memos", () => ({ countMemos: vi.fn() }));
vi.mock("@/features/settings/components/account-view", () => ({ AccountView: vi.fn() }));
beforeEach(() => vi.resetAllMocks());

it("authenticates /me before reading the current user's public snapshot and count", async () => {
  const order: string[] = [];
  vi.mocked(requirePageUser).mockImplementation(async () => { order.push("auth"); return { id: "user-a", email: "test@example.com" }; });
  const settings: PublicUserSettings = { displayName: "测试", avatarUrl: null, aiPrompt: null, aiActiveAccountId: null, aiAccounts: [] };
  vi.mocked(getPublicSettings).mockImplementation(async () => { order.push("settings"); return settings; });
  vi.mocked(countMemos).mockImplementation(async () => { order.push("count"); return 3; });
  const page = await MePage();
  expect(requirePageUser).toHaveBeenCalledWith("/me");
  expect(getPublicSettings).toHaveBeenCalledExactlyOnceWith("user-a");
  expect(countMemos).toHaveBeenCalledExactlyOnceWith({ userId: "user-a", status: "inbox" });
  expect(order).toEqual(["auth", "settings", "count"]);
  expect(page.props).toEqual({ email: "test@example.com", settings, memosInbox: 3 });
});

it("does not read any user data if authentication redirects", async () => {
  vi.mocked(requirePageUser).mockRejectedValue(new Error("login redirect"));
  await expect(MePage()).rejects.toThrow("login redirect");
  expect(getPublicSettings).not.toHaveBeenCalled(); expect(countMemos).not.toHaveBeenCalled();
});
