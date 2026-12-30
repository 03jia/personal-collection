import { beforeEach, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { requireWritableUser } from "@/server/auth/session";
import { createBookmark, findBookmarkByExternalId, updateBookmark } from "@/server/db/bookmarks";
import { folderBelongsTo } from "@/server/db/folders";
import { importTerms } from "@/server/db/terms-import";
import { createTermAction, importTermsAction, updateTermAction } from "./actions";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/auth/session", async importOriginal => ({
  ...await importOriginal<typeof import("@/server/auth/session")>(), requireWritableUser: vi.fn(),
}));
vi.mock("@/server/db/bookmarks", () => ({
  createBookmark: vi.fn(), findBookmarkByExternalId: vi.fn(), updateBookmark: vi.fn(),
  listBookmarkProjection: (row: unknown) => row,
}));
vi.mock("@/server/db/folders", () => ({ folderBelongsTo: vi.fn() }));
vi.mock("@/server/db/terms-import", () => ({ importTerms: vi.fn() }));

const id = "11111111-1111-4111-8111-111111111111";
const folderId = "22222222-2222-4222-8222-222222222222";
const input = { title: " Lazy  Loading ", note: "按需加载", summary: "延迟加载", tags: ["慢", " 慢 "] };
const record = {
  ...input, id, folderId, kind: "term" as const, meta: {}, externalId: "lazy loading",
  url: "term://1", siteName: null, faviconUrl: null, coverUrl: null, createdAt: "", updatedAt: "",
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(requireWritableUser).mockResolvedValue({ id: "owner", email: "owner@example.org" });
  vi.mocked(folderBelongsTo).mockResolvedValue(true);
  vi.mocked(findBookmarkByExternalId).mockResolvedValue(null);
  vi.mocked(createBookmark).mockResolvedValue(record);
  vi.mocked(updateBookmark).mockResolvedValue(record);
});

it("creates a scoped term after checking folder ownership and recomputing its key", async () => {
  expect(await createTermAction("owner", { ...input, folderId, externalId: "fake" })).toMatchObject({ ok: true, id });
  expect(folderBelongsTo).toHaveBeenCalledWith("owner", "term", folderId);
  expect(findBookmarkByExternalId).toHaveBeenCalledWith("owner", "term", "lazy loading");
  expect(createBookmark).toHaveBeenCalledWith(expect.objectContaining({
    userId: "owner", kind: "term", tags: ["慢"], externalId: "lazy loading", url: expect.stringMatching(/^term:\/\//),
  }));
  expect(revalidatePath).toHaveBeenCalledWith("/ai/terms");
});

it("rejects bad fields, invalid IDs and inaccessible folders before writing", async () => {
  vi.mocked(folderBelongsTo).mockResolvedValue(false);
  for (const patch of [{ title: " " }, { note: "" }, { meta: { en: "a".repeat(121) } }, { folderId }]) {
    expect(await createTermAction("owner", { ...input, ...patch })).toMatchObject({ ok: false });
  }
  expect(await updateTermAction("owner", "bad", input)).toMatchObject({ ok: false });
  expect(createBookmark).not.toHaveBeenCalled();
  expect(updateBookmark).not.toHaveBeenCalled();
  expect(revalidatePath).not.toHaveBeenCalled();
});

it("allows editing the same record, rejects duplicates and handles concurrent conflicts", async () => {
  const duplicate = { ok: false, message: "术语库中已存在同名术语" };
  vi.mocked(findBookmarkByExternalId).mockResolvedValue(record);
  expect(await createTermAction("owner", input)).toMatchObject(duplicate);
  expect(await updateTermAction("owner", folderId, input)).toMatchObject(duplicate);
  expect(await updateTermAction("owner", id, input)).toMatchObject({ ok: true, bookmark: record });
  expect(updateBookmark).toHaveBeenCalledWith("owner", "term", id, expect.objectContaining({ externalId: "lazy loading" }));
  vi.mocked(findBookmarkByExternalId).mockResolvedValue(null);
  vi.mocked(createBookmark).mockRejectedValue({ cause: { constraint: "bookmarks_user_kind_external_unique" } });
  expect(await createTermAction("owner", input)).toMatchObject(duplicate);
  vi.mocked(createBookmark).mockRejectedValue(new Error("violates bookmarks_user_kind_external_unique"));
  expect(await createTermAction("owner", input)).toMatchObject(duplicate);
});

it("validates the batch and passes only scoped normalized data to the transaction", async () => {
  for (const entries of [[], Array(101).fill(input), [{ ...input, folderPath: Array(9).fill("X") }]]) {
    expect(await importTermsAction("owner", { entries, conflictMode: "skip" })).toMatchObject({ ok: false });
  }
  expect(importTerms).not.toHaveBeenCalled();
  const stats = { created: 1, updated: 0, skipped: 0, foldersCreated: 1 };
  vi.mocked(importTerms).mockResolvedValue(stats);
  const entries = [{ ...input, folderPath: [" 前端 "], externalId: "fake", userId: "other" }];
  expect(await importTermsAction("owner", { entries, conflictMode: "overwrite" })).toEqual({ ok: true, ...stats });
  expect(importTerms).toHaveBeenCalledWith({
    userId: "owner", conflictMode: "overwrite",
    entries: [{ ...input, title: "Lazy  Loading", externalId: "lazy loading", tags: ["慢"], meta: {}, folderPath: ["前端"] }],
  });
  expect(revalidatePath).toHaveBeenCalledWith("/ai/terms");
});

it("blocks all three writes when the session is read-only", async () => {
  vi.mocked(requireWritableUser).mockRejectedValue(new Error("read-only"));
  const results = await Promise.all([
    createTermAction("owner", input), updateTermAction("owner", id, input), importTermsAction("owner", { entries: [input], conflictMode: "skip" }),
  ]);
  expect(results.every(result => !result.ok)).toBe(true);
  expect(requireWritableUser).toHaveBeenCalledTimes(3);
  expect(findBookmarkByExternalId).not.toHaveBeenCalled();
  expect(importTerms).not.toHaveBeenCalled();
});
