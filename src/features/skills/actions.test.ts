import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  revalidatePath: vi.fn(),
  requireUser: vi.fn(),
  folderBelongsTo: vi.fn(),
  updateBookmark: vi.fn(),
  findBookmarkByExternalId: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/server/auth/session", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/server/auth/rate-limit", () => ({}));
vi.mock("@/server/db/folders", () => ({ folderBelongsTo: mocks.folderBelongsTo }));
vi.mock("@/server/db/bookmarks", () => ({
  updateBookmark: mocks.updateBookmark,
  findBookmarkByExternalId: mocks.findBookmarkByExternalId,
}));

import { saveSkillAction, updateSavedSkillAction } from "./actions";

const userId = "11111111-1111-4111-8111-111111111111";
const id = "22222222-2222-4222-8222-222222222222";
const folderId = "33333333-3333-4333-8333-333333333333";
const input = { folderId, tagNames: ["开发"], note: " 新备注 " };

describe("organizing saved Skills", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireUser.mockResolvedValue({ id: userId });
    mocks.folderBelongsTo.mockResolvedValue(true);
    mocks.updateBookmark.mockResolvedValue(true);
  });

  it("writes only the organizing fields even if a stale snapshot is supplied", async () => {
    await expect(updateSavedSkillAction(id, {
      ...input,
      title: "过期标题",
      meta: { skillMd: null },
    })).resolves.toEqual({ ok: true });

    expect(mocks.folderBelongsTo).toHaveBeenCalledExactlyOnceWith(userId, "skill", folderId);
    expect(mocks.updateBookmark).toHaveBeenCalledExactlyOnceWith(userId, "skill", id, {
      folderId,
      tags: ["开发"],
      note: "新备注",
    });
    expect(mocks.revalidatePath).toHaveBeenCalledExactlyOnceWith("/skills");
  });

  it("rejects an unavailable folder or bookmark", async () => {
    mocks.folderBelongsTo.mockResolvedValueOnce(false);
    await expect(updateSavedSkillAction(id, input)).resolves.toEqual({ ok: false, message: "文件夹不存在" });
    expect(mocks.updateBookmark).not.toHaveBeenCalled();

    mocks.updateBookmark.mockResolvedValueOnce(false);
    await expect(updateSavedSkillAction(id, input)).resolves.toEqual({ ok: false, message: "条目不存在" });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("preserves snapshot updates when a saved Skill is opened through discovery", async () => {
    mocks.findBookmarkByExternalId.mockResolvedValue({ id, summary: null });
    const detail = {
      source: "owner/repo",
      skillId: "tdd",
      name: "TDD",
      summary: "要点",
      installCommand: null,
      installs: null,
      stars: null,
      firstSeen: null,
      repository: null,
      skillMd: "# 新快照",
      detailUrl: "https://www.skills.sh/owner/repo/tdd",
      partial: false,
    };

    await expect(saveSkillAction({ ...input, detail })).resolves.toEqual({ ok: true, created: false, id });
    expect(mocks.updateBookmark).toHaveBeenCalledExactlyOnceWith(userId, "skill", id, {
      title: "TDD",
      summary: "要点",
      folderId,
      tags: ["开发"],
      note: "新备注",
      meta: expect.objectContaining({ skillMd: "# 新快照" }),
    });
  });
});
