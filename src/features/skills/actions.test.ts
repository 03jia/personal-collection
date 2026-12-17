import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  revalidatePath: vi.fn(),
  requireUser: vi.fn(),
  folderBelongsTo: vi.fn(),
  updateBookmark: vi.fn(),
  getBookmark: vi.fn(),
  fetchSkillDetail: vi.fn(),
  findBookmarkByExternalId: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/server/auth/session", async () => {
  const { assertWritableUser } = await import("@/server/auth/demo");
  return {
    requireUser: mocks.requireUser,
    requireWritableUser: async () => assertWritableUser(await mocks.requireUser()),
  };
});
vi.mock("@/server/auth/rate-limit", () => ({ consumeFetchQuota: async () => true }));
vi.mock("./skills", async (importOriginal) => ({
  ...await importOriginal<typeof import("./skills")>(),
  fetchSkillDetail: mocks.fetchSkillDetail,
}));
vi.mock("@/server/db/folders", () => ({ folderBelongsTo: mocks.folderBelongsTo }));
vi.mock("@/server/db/bookmarks", async (importOriginal) => ({
  listBookmarkProjection: (await importOriginal<typeof import("@/server/db/bookmarks")>()).listBookmarkProjection,
  updateBookmark: mocks.updateBookmark,
  getBookmark: mocks.getBookmark,
  createBookmark: mocks.updateBookmark,
  findBookmarkByExternalId: mocks.findBookmarkByExternalId,
}));

import { refreshSkillAction, saveSkillAction, updateSavedSkillAction } from "./actions";

const userId = "11111111-1111-4111-8111-111111111111";
const id = "22222222-2222-4222-8222-222222222222";
const folderId = "33333333-3333-4333-8333-333333333333";
const input = { folderId, tagNames: ["开发"], note: " 新备注 " };

describe("organizing saved Skills", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireUser.mockResolvedValue({ id: userId });
    mocks.folderBelongsTo.mockResolvedValue(true);
    mocks.updateBookmark.mockResolvedValue({ id, userId, meta: { skillMd: "private", partial: true } });
  });

  it("writes only the organizing fields even if a stale snapshot is supplied", async () => {
    await expect(updateSavedSkillAction(id, {
      ...input,
      title: "过期标题",
      meta: { skillMd: null },
    })).resolves.toEqual({ ok: true, bookmark: { id, meta: { partial: true } } });

    expect(mocks.folderBelongsTo).toHaveBeenCalledExactlyOnceWith(userId, "skill", folderId);
    expect(mocks.updateBookmark).toHaveBeenCalledExactlyOnceWith(userId, "skill", id, {
      folderId,
      tags: ["开发"],
      note: "新备注",
    });
    expect(mocks.revalidatePath).toHaveBeenCalledExactlyOnceWith("/ai/skills");
  });

  it("projects the new and refreshed Skill without private fields", async () => {
    const detail = {
      source: "owner/repo", skillId: "tdd", name: "TDD", summary: null, installCommand: null,
      installs: null, stars: null, firstSeen: null, repository: null, skillMd: "# private",
      detailUrl: "https://www.skills.sh/owner/repo/tdd", partial: false,
    };
    const bookmark = { id, meta: { partial: true } };
    expect(await saveSkillAction({ ...input, detail })).toEqual({ ok: true, id, created: true, bookmark });
    mocks.getBookmark.mockResolvedValue({ id, kind: "skill", meta: {
      source: detail.source, skillId: detail.skillId, detailUrl: detail.detailUrl, snapshotAt: new Date().toISOString(),
    } });
    mocks.fetchSkillDetail.mockResolvedValue(detail);
    expect(await refreshSkillAction(id)).toEqual({ ok: true, bookmark });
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

    await expect(saveSkillAction({ ...input, detail })).resolves.toEqual({ ok: true, created: false, id, bookmark: { id, meta: { partial: true } } });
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
