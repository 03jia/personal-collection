import { revalidatePath } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPromptAction, updatePromptAction } from "./actions";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  folderBelongsTo: vi.fn(),
  createBookmark: vi.fn(),
  updateBookmark: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/auth/session", async () => {
  const { assertWritableUser } = await import("@/server/auth/demo");
  return {
    requireUser: mocks.requireUser,
    requireWritableUser: async () => assertWritableUser(await mocks.requireUser()),
  };
});
vi.mock("@/server/db/folders", () => ({ folderBelongsTo: mocks.folderBelongsTo }));
vi.mock("@/server/db/bookmarks", async (importOriginal) => ({
  listBookmarkProjection: (await importOriginal<typeof import("@/server/db/bookmarks")>()).listBookmarkProjection,
  createBookmark: mocks.createBookmark,
  updateBookmark: mocks.updateBookmark,
}));

const id = "22222222-2222-4222-8222-222222222222";
const folderId = "33333333-3333-4333-8333-333333333333";
const input = { title: " 标题 ", body: " # 正文 ", folderId, tags: ["乙", " 甲 ", " 乙"] };
const fields = { title: "标题", note: "# 正文", folderId, tags: ["乙", "甲"] };
const row = { id, ...fields, userId: "owner", meta: {} };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue({ id: "owner" });
  mocks.folderBelongsTo.mockResolvedValue(true);
  mocks.createBookmark.mockResolvedValue(row);
  mocks.updateBookmark.mockResolvedValue(row);
});

describe.each([
  ["create", (value: unknown) => createPromptAction("owner", value)],
  ["update", (value: unknown) => updatePromptAction("owner", id, value)],
] as const)("%s prompt validation", (_, write) => {
  function expectNoWrite() {
    expect(mocks.createBookmark).not.toHaveBeenCalled();
    expect(mocks.updateBookmark).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  }

  it("requires authentication before validation", async () => {
    mocks.requireUser.mockRejectedValueOnce(new Error("UNAUTHENTICATED"));
    expect(await write(null)).toMatchObject({ ok: false, code: "UNAUTHENTICATED" });
    expectNoWrite();
  });

  it.each([
    ["blank title", { title: " " }],
    ["long title", { title: "a".repeat(121) }],
    ["blank body", { body: " " }],
    ["long body", { body: "a".repeat(20_001) }],
    ["invalid folder", { folderId: "bad" }],
    ["too many tags", { tags: Array(9).fill("重复") }],
    ["empty tag", { tags: [" "] }],
    ["long tag", { tags: ["a".repeat(21)] }],
  ] as const)("rejects %s", async (_, patch) => {
    expect(await write({ ...input, ...patch })).toMatchObject({ ok: false });
    expect(mocks.folderBelongsTo).not.toHaveBeenCalled();
    expectNoWrite();
  });

  it("rejects folders outside the owner's prompt collection", async () => {
    mocks.folderBelongsTo.mockResolvedValueOnce(false);
    expect(await write(input)).toEqual({ ok: false, message: "文件夹不存在" });
    expect(mocks.folderBelongsTo).toHaveBeenCalledExactlyOnceWith("owner", "prompt", folderId);
    expectNoWrite();
  });
});

it("creates unique prompt URIs and returns only list fields", async () => {
  expect(await createPromptAction("owner", input)).toEqual({ ok: true, id, bookmark: { id, ...fields, meta: {} } });
  expect(mocks.createBookmark).toHaveBeenCalledExactlyOnceWith({
    ...fields, userId: "owner", kind: "prompt", externalId: null,
    url: expect.stringMatching(/^prompt:\/\/[0-9a-f-]{36}$/),
    summary: null, siteName: null, faviconUrl: null, coverUrl: null, meta: {},
  });
  expect(revalidatePath).toHaveBeenCalledExactlyOnceWith("/ai/prompts");
  await createPromptAction("owner", { title: input.title, body: input.body });
  const [[first], [second]] = mocks.createBookmark.mock.calls;
  expect(second.url).not.toBe(first.url);
  expect(second).toMatchObject({ folderId: null, tags: [] });
});

it("updates only editable fields in the owner's prompt collection", async () => {
  expect(await updatePromptAction("owner", id, input)).toEqual({ ok: true, bookmark: { id, ...fields, meta: {} } });
  expect(mocks.updateBookmark).toHaveBeenCalledExactlyOnceWith("owner", "prompt", id, fields);
  expect(revalidatePath).toHaveBeenCalledExactlyOnceWith("/ai/prompts");
});

it("rejects invalid IDs before querying and handles missing prompts", async () => {
  const missing = { ok: false, message: "条目不存在" };
  expect(await updatePromptAction("owner", "bad", input)).toEqual(missing);
  expect(mocks.updateBookmark).not.toHaveBeenCalled();
  expect(mocks.folderBelongsTo).not.toHaveBeenCalled();
  mocks.updateBookmark.mockResolvedValueOnce(null);
  expect(await updatePromptAction("owner", id, input)).toEqual(missing);
  expect(revalidatePath).not.toHaveBeenCalled();
});

it("passes the initial text unchanged to the atomic update and reports an edit conflict", async () => {
  const original = { title: "原题", note: " 旧正文 ", tags: ["甲"], folderId: null };
  mocks.updateBookmark.mockResolvedValueOnce(null);
  const result = await updatePromptAction("owner", id, { ...input, original });
  expect(mocks.updateBookmark).toHaveBeenCalledExactlyOnceWith("owner", "prompt", id, { ...fields, original });
  expect(result).toMatchObject({ ok: false, message: expect.stringContaining("其他") });
  expect(revalidatePath).not.toHaveBeenCalled();
});
