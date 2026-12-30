import { revalidatePath } from "next/cache";
import { expect, it, vi } from "vitest";
import { deleteTag, renameTag } from "@/server/db/tags";
import { deleteTagAction, renameTagAction } from "./actions";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/auth/session", async () => {
  const { assertWritableUser } = await import("@/server/auth/demo");
  const requireUser = async () => ({ id: "owner" });
  return {
    requireUser,
    requireWritableUser: async () => assertWritableUser(await requireUser()),
  };
});
vi.mock("@/server/db/tags", () => ({
  renameTag: vi.fn(async () => 1),
  deleteTag: vi.fn(async () => 1),
}));

it.each([["site", "/sites"], ["skill", "/ai/skills"], ["prompt", "/ai/prompts"]] as const)("only revalidates the %s path for tag writes", async (kind, path) => {
  vi.clearAllMocks();
  for (const write of [() => renameTagAction("owner", kind, "旧", "新"), () => deleteTagAction("owner", kind, "新")]) {
    vi.mocked(revalidatePath).mockClear();
    expect(await write()).toEqual({ ok: true, updated: 1 });
    expect(revalidatePath).toHaveBeenCalledExactlyOnceWith(path);
  }
  expect(renameTag).toHaveBeenCalledExactlyOnceWith("owner", kind, "旧", "新");
  expect(deleteTag).toHaveBeenCalledExactlyOnceWith("owner", kind, "新");
});

it("does not revalidate a no-op rename", async () => {
  vi.clearAllMocks();
  expect(await renameTagAction("owner", "site", "旧", "旧")).toEqual({ ok: true, updated: 0 });
  expect(revalidatePath).not.toHaveBeenCalled();
});
