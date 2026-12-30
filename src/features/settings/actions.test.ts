import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  generateIntro: vi.fn(),
  resolveActiveAccount: vi.fn(),
  consumeRateLimit: vi.fn(),
  consumeFetchQuota: vi.fn(),
  rateLimitMessage: vi.fn((seconds: number) => `请求过于频繁，请 ${seconds} 秒后再试`),
  getAccountCredentials: vi.fn(),
  listAccountModels: vi.fn(),
  updateAiAccountModel: vi.fn(),
  createAiAccount: vi.fn(),
  listDeepSeekModels: vi.fn(),
  testDeepSeekKey: vi.fn(),
  encryptApiKey: vi.fn(() => "encrypted"),
  decryptApiKey: vi.fn(() => "sk-test"),
  apiKeyHint: vi.fn(() => "test"),
  pickDefaultModel: vi.fn(() => "deepseek-chat"),
  getAiSettings: vi.fn(),
}));

vi.mock("@/server/auth/session", async () => {
  const { assertWritableUser } = await import("@/server/auth/demo");
  return {
    requireUser: mocks.requireUser,
    requireWritableUser: async () => assertWritableUser(await mocks.requireUser()),
  };
});
vi.mock("@/server/auth/rate-limit", () => ({
  consumeRateLimit: mocks.consumeRateLimit,
  consumeFetchQuota: mocks.consumeFetchQuota,
  FETCH_QUOTA_MESSAGE: "抓取次数已达上限，请稍后再试",
  rateLimitMessage: mocks.rateLimitMessage,
}));
vi.mock("@/server/db/ai-accounts", () => ({
  createAiAccount: mocks.createAiAccount,
  deleteAiAccount: vi.fn(),
  getAccountCredentials: mocks.getAccountCredentials,
  listAccountModels: mocks.listAccountModels,
  listAiAccounts: vi.fn(),
  resolveActiveAccount: mocks.resolveActiveAccount,
  setActiveAccount: vi.fn(),
  updateAiAccountModel: mocks.updateAiAccountModel,
}));
vi.mock("@/server/db/user-settings", () => ({
  getAiSettings: mocks.getAiSettings,
  saveAiPrompt: vi.fn(),
  saveProfile: vi.fn(async (_id, { displayName, avatarUrl }) => ({ displayName, avatarUrl })),
}));
vi.mock("@/server/db/users", () => ({
  findUserById: vi.fn(),
  updatePasswordHash: vi.fn(),
}));
vi.mock("@/server/db/auth-tokens", () => ({ deleteUserAuthTokens: vi.fn() }));
vi.mock("@/server/db/bookmarks", () => ({ findBookmarkByExternalId: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/ai/deepseek", async importOriginal => ({
  ...await importOriginal<typeof import("@/server/ai/deepseek")>(),
  AiError: class AiError extends Error {},
  generateIntro: mocks.generateIntro,
  listDeepSeekModels: mocks.listDeepSeekModels,
  pickDefaultModel: mocks.pickDefaultModel,
  testDeepSeekKey: mocks.testDeepSeekKey,
}));
vi.mock("@/server/ai/key-crypto", () => ({
  AiKeyConfigError: class AiKeyConfigError extends Error {},
  apiKeyHint: mocks.apiKeyHint,
  decryptApiKey: mocks.decryptApiKey,
  encryptApiKey: mocks.encryptApiKey,
}));

import {
  addAiAccountAction,
  generateTitleAction,
  testAiAccountAction,
  updateAiModelAction,
} from "./actions";

import { GET } from "@/app/api/settings/route";

const user = { id: "11111111-1111-4111-8111-111111111111", email: "me@example.com" };
const accountId = "22222222-2222-4222-8222-222222222222";

describe("AI account actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireUser.mockResolvedValue(user);
    mocks.consumeRateLimit.mockResolvedValue({ ok: true });
    mocks.getAccountCredentials.mockResolvedValue({ keyEncrypted: "enc", model: "deepseek-chat" });
    mocks.listAccountModels.mockResolvedValue(["deepseek-chat"]);
  });

  it("charges the ai-user quota before calling DeepSeek when adding an account", async () => {
    mocks.consumeRateLimit.mockResolvedValue({ ok: false, retryAfterSeconds: 60 });
    mocks.listDeepSeekModels.mockResolvedValue(["deepseek-chat"]);

    const result = await addAiAccountAction(user.id, { apiKey: "sk-".padEnd(30, "x"), label: null });

    expect(mocks.consumeRateLimit).toHaveBeenCalledWith(
      expect.objectContaining({ bucket: "ai-user", key: user.id, limit: 30 }),
    );
    expect(result).toEqual({ ok: false, message: "请求过于频繁，请 60 秒后再试" });
    expect(mocks.listDeepSeekModels).not.toHaveBeenCalled();
    expect(mocks.createAiAccount).not.toHaveBeenCalled();
  });

  it("rejects models that the account did not receive from DeepSeek", async () => {
    mocks.listAccountModels.mockResolvedValue(["deepseek-chat"]);

    const result = await updateAiModelAction(user.id, { id: accountId, model: "gpt-4" });

    expect(result).toEqual({ ok: false, message: "模型不可用" });
    expect(mocks.updateAiAccountModel).not.toHaveBeenCalled();
  });

  it("accepts a model from the saved list", async () => {
    mocks.listAccountModels.mockResolvedValue(["deepseek-chat", "deepseek-reasoner"]);

    const result = await updateAiModelAction(user.id, { id: accountId, model: "deepseek-reasoner" });

    expect(result).toEqual({ ok: true });
    expect(mocks.updateAiAccountModel).toHaveBeenCalledWith(user.id, accountId, {
      model: "deepseek-reasoner",
    });
  });

  it("charges the ai-user quota before testing an account", async () => {
    mocks.consumeRateLimit.mockResolvedValue({ ok: false, retryAfterSeconds: 120 });

    const result = await testAiAccountAction(user.id, accountId);

    expect(result).toEqual({ ok: false, message: "请求过于频繁，请 120 秒后再试" });
    expect(mocks.testDeepSeekKey).not.toHaveBeenCalled();
  });

  it("reads the AI settings of the session user only when the settings tab asks for them", async () => {
    const value = { accounts: [], activeId: null, prompt: "只写一句" };
    mocks.getAiSettings.mockResolvedValue(value);

    const request = (expectedUserId: string) => new Request("https://example.org/api/settings", {
      headers: { "X-Collection-Query": encodeURIComponent(JSON.stringify({ expectedUserId })) },
    });
    const response = await GET(request(user.id));
    expect(await response.json()).toEqual({ ok: true, value });
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(mocks.requireUser).toHaveBeenCalledTimes(1);
    expect((await GET(request(accountId))).status).toBe(401);
    expect(mocks.getAiSettings).toHaveBeenCalledExactlyOnceWith(user.id);
  });
});

describe("generateTitleAction", () => {
  const input = { kind: "prompt", content: "请把会议记录整理为行动清单" };
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireUser.mockResolvedValue(user);
    mocks.resolveActiveAccount.mockResolvedValue({ model: "active-model", prompt: "特殊备注格式" });
    mocks.consumeRateLimit.mockResolvedValue({ ok: true });
    mocks.generateIntro.mockResolvedValue("## 标题：“会议行动清单”");
  });

  it("requires a session before resolving the account", async () => {
    mocks.requireUser.mockRejectedValueOnce(new Error("UNAUTHENTICATED"));
    expect(await generateTitleAction(user.id, input)).toMatchObject({ ok: false, code: "UNAUTHENTICATED" });
    expect(mocks.resolveActiveAccount).not.toHaveBeenCalled();
  });

  it("rejects short and invalid input before charging quota", async () => {
    for (const raw of [{ ...input, content: "一 二 三 四 五 六 七 " }, { ...input, kind: "site" },
      { ...input, content: "字".repeat(20001) }]) {
      expect(await generateTitleAction(user.id, raw)).toMatchObject({ ok: false });
    }
    expect(mocks.consumeRateLimit).not.toHaveBeenCalled();
    expect(mocks.generateIntro).not.toHaveBeenCalled();
  });

  it("guides users without an account and enforces the shared quota", async () => {
    mocks.resolveActiveAccount.mockResolvedValueOnce(null);
    expect(await generateTitleAction(user.id, input)).toEqual({ ok: false, message: "请先在设置中添加 DeepSeek 账户" });
    expect(mocks.consumeRateLimit).not.toHaveBeenCalled();
    mocks.consumeRateLimit.mockResolvedValueOnce({ ok: false, retryAfterSeconds: 60 });
    expect(await generateTitleAction(user.id, input)).toMatchObject({ ok: false, message: expect.stringContaining("请求过于频繁") });
    expect(mocks.generateIntro).not.toHaveBeenCalled();
  });

  it.each(["memo", "prompt"])("uses only the active model and dedicated prompt for %s", async kind => {
    expect(await generateTitleAction(user.id, { ...input, kind })).toEqual({ ok: true, value: "会议行动清单" });
    expect(mocks.resolveActiveAccount).toHaveBeenCalledWith(user.id);
    expect(mocks.consumeRateLimit).toHaveBeenCalledExactlyOnceWith({
      bucket: "ai-user", key: user.id, limit: 30, windowSeconds: 3600,
    });
    expect(mocks.consumeFetchQuota).not.toHaveBeenCalled();
    expect(mocks.generateIntro).toHaveBeenCalledWith(expect.any(String), "active-model", [
      { role: "system", content: expect.not.stringContaining("特殊备注格式") },
      { role: "user", content: expect.stringContaining(input.content) },
    ]);
  });

  it.each(["## 标题：信息不足", "标题："])("does not return unusable output %s", async reply => {
    mocks.generateIntro.mockResolvedValueOnce(reply);
    expect(await generateTitleAction(user.id, input)).toEqual({ ok: false, message: "正文信息不足，无法提取标题，请手动填写" });
  });

  it("blocks demo accounts from AI and settings write actions", async () => {
    mocks.requireUser.mockResolvedValueOnce({ id: user.id, email: "demo@example.com", isDemo: true });
    expect(await generateTitleAction(user.id, input)).toEqual({
      ok: false,
      code: "DEMO_READ_ONLY",
      message: "演示模式仅支持浏览，无法保存修改",
    });
    expect(mocks.resolveActiveAccount).not.toHaveBeenCalled();
    expect(mocks.generateIntro).not.toHaveBeenCalled();
  });

  it("rejects external avatar URLs in updateProfileAction while allowing local uploaded avatars or null", async () => {
    const { updateProfileAction } = await import("./actions");

    expect(
      await updateProfileAction(user.id, {
        displayName: "小林",
        avatarUrl: "https://example.com/avatar.png",
      }),
    ).toEqual({
      ok: false,
      message: "请通过上传头像更新头像",
    });

    expect(
      await updateProfileAction(user.id, {
        displayName: "小林",
        avatarUrl: "/api/avatar?v=0123456789ab",
      }),
    ).toEqual({ ok: true, value: { displayName: "小林", avatarUrl: "/api/avatar?v=0123456789ab" } });

    expect(
      await updateProfileAction(user.id, {
        displayName: "小林",
        avatarUrl: null,
      }),
    ).toEqual({ ok: true, value: { displayName: "小林", avatarUrl: null } });
  });

  it("preserves an unchanged legacy link when editing the name, but cannot set a new link", async () => {
    const { updateProfileAction } = await import("./actions");
    const original = { displayName: "原名", avatarUrl: "https://legacy.invalid/a.png" };
    const updates = { displayName: "新名", avatarUrl: original.avatarUrl, original };
    expect(await updateProfileAction(user.id, updates)).toMatchObject({ ok: true });
    expect(await updateProfileAction(user.id, { ...updates, avatarUrl: "https://other.invalid/b.png" }))
      .toMatchObject({ ok: false, message: "请通过上传头像更新头像" });
  });

  it("reports a conflicting name change without claiming that the profile was saved", async () => {
    const { saveProfile } = await import("@/server/db/user-settings");
    const { updateProfileAction } = await import("./actions");
    vi.mocked(saveProfile).mockResolvedValueOnce(null);
    const original = { displayName: "之前", avatarUrl: null };
    const input = { displayName: "修改", avatarUrl: null, original };
    expect(await updateProfileAction(user.id, input)).toMatchObject({ ok: false, message: expect.stringContaining("其他") });
    expect(saveProfile).toHaveBeenCalledWith(user.id, input);
  });
});
