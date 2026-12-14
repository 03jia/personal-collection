import { revalidatePath } from "next/cache";
import { expect, it, vi } from "vitest";
import { deleteTagAction, renameTagAction } from "./actions";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/auth/session", () => ({ requireUser: async () => ({ id: "owner" }) }));
vi.mock("@/server/db/tags", () => ({
  renameTag: async () => 1,
  deleteTag: async () => 1,
}));

it.each(["site", "skill"] as const)("only revalidates the %s path for tag writes", async kind => {
  for (const write of [() => renameTagAction(kind, "旧", "新"), () => deleteTagAction(kind, "新")]) {
    vi.clearAllMocks();
    expect(await write()).toEqual({ ok: true, updated: 1 });
    expect(revalidatePath).toHaveBeenCalledExactlyOnceWith(kind === "site" ? "/sites" : "/skills");
  }
});

it("does not revalidate a no-op rename", async () => {
  vi.clearAllMocks();
  expect(await renameTagAction("site", "旧", "旧")).toEqual({ ok: true, updated: 0 });
  expect(revalidatePath).not.toHaveBeenCalled();
});
