import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  revalidatePath: vi.fn(),
  requireUser: vi.fn(),
  folderBelongsTo: vi.fn(),
  updateBookmark: vi.fn(),
  refreshSkillMetadata: vi.fn(),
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
  refreshSkillMetadata: mocks.refreshSkillMetadata,
  getBookmark: mocks.getBookmark,
  createBookmark: mocks.updateBookmark,
  findBookmarkByExternalId: mocks.findBookmarkByExternalId,
}));

import { refreshSkillAction, refreshSkillsAction, saveSkillAction, updateSavedSkillAction } from "./actions";

const userId = "11111111-1111-4111-8111-111111111111";
const id = "22222222-2222-4222-8222-222222222222";
const folderId = "33333333-3333-4333-8333-333333333333";
const input = { folderId, tagNames: ["开发"], note: " 新备注 " };
const snapshot = {
  source: "owner/repo", skillId: "check", detailUrl: "https://www.skills.sh/owner/repo/check",
  snapshotAt: "2026-12-01T00:00:00.000Z", skillMd: "旧正文", summary: "旧简介",
  installCommand: "npx skills add owner/repo --skill check", installs: 12, stars: "7",
  firstSeen: "2026-11-01", repository: "https://github.com/owner/repo",
};
const partial = {
  source: snapshot.source, skillId: snapshot.skillId, detailUrl: snapshot.detailUrl, name: "check",
  summary: null, installCommand: null, installs: null, stars: null, firstSeen: null, repository: null,
  skillMd: null, partial: true,
};
const stored = { id, kind: "skill", title: "完整标题", summary: snapshot.summary, meta: snapshot };

describe("organizing saved Skills", () => {
  it("refuses to persist an installation command for a different repository", async () => {
    const result = await saveSkillAction(userId, {
      ...input, original: null, detail: { ...partial, installCommand: "npx skills add other/repo --skill check" },
    });
    expect(result).toEqual({ ok: false, message: "安装命令与技能不匹配，请刷新详情后重试" });
    expect(mocks.updateBookmark).not.toHaveBeenCalled();
  });

  beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireUser.mockResolvedValue({ id: userId });
    mocks.folderBelongsTo.mockResolvedValue(true);
    mocks.updateBookmark.mockResolvedValue({ id, userId, meta: { skillMd: "private", partial: true } });
    mocks.refreshSkillMetadata.mockResolvedValue({ id, userId, meta: { skillMd: "private", partial: true } });
  });

  it("writes only the organizing fields even if a stale snapshot is supplied", async () => {
    await expect(updateSavedSkillAction(userId, id, {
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
    expect(await saveSkillAction(userId, { ...input, detail })).toEqual({ ok: true, id, created: true, bookmark });
    mocks.getBookmark.mockResolvedValue({ id, kind: "skill", meta: {
      source: detail.source, skillId: detail.skillId, detailUrl: detail.detailUrl, snapshotAt: new Date().toISOString(),
    } });
    mocks.fetchSkillDetail.mockResolvedValue(detail);
    expect(await refreshSkillAction(userId, id)).toEqual({ ok: true, bookmark });
    expect(mocks.refreshSkillMetadata).toHaveBeenCalledWith(userId, id, expect.objectContaining({ title: "TDD" }));
    const refresh = mocks.refreshSkillMetadata.mock.calls.at(-1)![2];
    for (const name of ["folderId", "note", "tags"]) expect(refresh).not.toHaveProperty(name);
  });

  it("blocks stale organizing changes and a discovery save made after another window added the skill", async () => {
    const original = { id, folderId: null, tags: [], note: "旧备注" };
    mocks.updateBookmark.mockResolvedValueOnce(null);
    expect(await updateSavedSkillAction(userId, id, { ...input, original }))
      .toMatchObject({ ok: false, message: expect.stringContaining("其他") });
    expect(mocks.updateBookmark).toHaveBeenCalledWith(userId, "skill", id, expect.objectContaining({ original }));
    mocks.findBookmarkByExternalId.mockResolvedValue({ id, summary: null });
    const detail = {
      source: "owner/repo", skillId: "tdd", name: "TDD", summary: null, installCommand: null,
      installs: null, stars: null, firstSeen: null, repository: null, skillMd: null,
      detailUrl: "https://www.skills.sh/owner/repo/tdd", partial: false,
    };
    expect(await saveSkillAction(userId, { ...input, detail, original: null }))
      .toMatchObject({ ok: false, message: expect.stringContaining("其他") });
    expect(mocks.updateBookmark).toHaveBeenCalledTimes(1);
  });

  it("rejects an unavailable folder or bookmark", async () => {
    mocks.folderBelongsTo.mockResolvedValueOnce(false);
    await expect(updateSavedSkillAction(userId, id, input)).resolves.toEqual({ ok: false, message: "文件夹不存在" });
    expect(mocks.updateBookmark).not.toHaveBeenCalled();

    mocks.updateBookmark.mockResolvedValueOnce(false);
    await expect(updateSavedSkillAction(userId, id, input)).resolves.toEqual({ ok: false, message: "条目不存在" });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("saves organization only if a rediscovered Skill has no usable detail", async () => {
    mocks.findBookmarkByExternalId.mockResolvedValue(stored);
    const original = { id, folderId: null, tags: [], note: null };
    expect(await saveSkillAction(userId, { ...input, detail: partial, original })).toMatchObject({ ok: true, created: false });
    expect(mocks.updateBookmark).toHaveBeenCalledWith(userId, "skill", id, {
      original, folderId, tags: ["开发"], note: "新备注",
    });
  });

  it("retains old fields on a successful rediscovery that lacks markdown or installation data", async () => {
    mocks.findBookmarkByExternalId.mockResolvedValue(stored);
    await saveSkillAction(userId, { ...input, detail: { ...partial, name: "更新标题", installs: 0, partial: false } });
    expect(mocks.updateBookmark.mock.calls[0][3]).toMatchObject({
      title: "更新标题", summary: snapshot.summary,
      meta: { ...snapshot, installs: 0, snapshotAt: expect.any(String) },
    });
  });

  it("counts partial upstream failures as failures without replacing existing snapshots", async () => {
    mocks.getBookmark.mockResolvedValue(stored);
    mocks.fetchSkillDetail.mockResolvedValue(partial);
    expect(await refreshSkillAction(userId, id)).toMatchObject({ ok: false, message: expect.stringContaining("原快照") });
    expect(await refreshSkillsAction(userId, [id])).toEqual({ ok: true, updated: 0, failed: 1 });
    expect(mocks.refreshSkillMetadata).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("merges newly fetched metadata without clearing omitted fields on the single or batch path", async () => {
    mocks.getBookmark.mockResolvedValue(stored);
    mocks.fetchSkillDetail.mockResolvedValue({ ...partial, partial: false, name: "更新标题", stars: "8" });
    expect(await refreshSkillAction(userId, id)).toMatchObject({ ok: true });
    expect(await refreshSkillsAction(userId, [id])).toEqual({ ok: true, updated: 1, failed: 0 });
    expect(mocks.refreshSkillMetadata).toHaveBeenCalledTimes(2);
    for (const [, , update] of mocks.refreshSkillMetadata.mock.calls) {
      expect(update).toMatchObject({ title: "更新标题", meta: { ...snapshot, stars: "8", snapshotAt: expect.any(String) } });
    }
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

    await expect(saveSkillAction(userId, { ...input, detail })).resolves.toEqual({ ok: true, created: false, id, bookmark: { id, meta: { partial: true } } });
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
