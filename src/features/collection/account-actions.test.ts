import { expect, it, vi } from "vitest";
import * as collection from "./actions";
import * as sites from "@/features/sites/actions";
import * as prompts from "@/features/prompts/actions";
import * as skills from "@/features/skills/actions";
import * as settings from "@/features/settings/actions";
import * as terms from "@/features/terms/actions";
import * as memos from "@/features/memos/actions";
import { ACCOUNT_CHANGED } from "@/lib/read-api";

const check = vi.hoisted(() => vi.fn());
vi.mock("@/server/auth/session", () => ({ requireWritableUser: check }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const owner = "11111111-1111-4111-8111-111111111111";
const actions = { ...collection, ...sites, ...prompts, ...skills, ...settings, ...terms, ...memos };

it.each(Object.entries(actions))("%s checks the originating account before work", async (name, action) => {
  check.mockReset().mockRejectedValueOnce(new Error("ACCOUNT_CHANGED"));
  const input = name === "syncMemoAction" ? {
    clientId: "22222222-2222-4222-8222-222222222222",
    expectedUserId: owner, createdAt: "2026-01-01T00:00:00.000Z", body: "未上传", status: "note", tags: [],
  } : owner;
  const result = await Reflect.apply(action, null, [input]);
  expect(check).toHaveBeenCalledExactlyOnceWith(owner);
  expect(result).toEqual(ACCOUNT_CHANGED);
});
