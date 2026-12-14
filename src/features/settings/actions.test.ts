import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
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

vi.mock("@/server/auth/session", () => ({ requireUser: mocks.requireUser }));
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
  resolveActiveAccount: vi.fn(),
  setActiveAccount: vi.fn(),
  updateAiAccountModel: mocks.updateAiAccountModel,
}));
vi.mock("@/server/db/user-settings", () => ({
  getAiSettings: mocks.getAiSettings,
  saveAiPrompt: vi.fn(),
  saveProfile: vi.fn(),
}));
vi.mock("@/server/db/users", () => ({
  findUserById: vi.fn(),
  updatePasswordHash: vi.fn(),
}));
vi.mock("@/server/db/auth-tokens", () => ({ deleteUserAuthTokens: vi.fn() }));
vi.mock("@/server/db/bookmarks", () => ({ findBookmarkByExternalId: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/ai/deepseek", () => ({
  AiError: class AiError extends Error {},
  generateIntro: vi.fn(),
  isInsufficientText: vi.fn(),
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

    const result = await addAiAccountAction({ apiKey: "sk-".padEnd(30, "x"), label: null });

    expect(mocks.consumeRateLimit).toHaveBeenCalledWith(
      expect.objectContaining({ bucket: "ai-user", key: user.id, limit: 30 }),
    );
    expect(result).toEqual({ ok: false, message: "请求过于频繁，请 60 秒后再试" });
    expect(mocks.listDeepSeekModels).not.toHaveBeenCalled();
    expect(mocks.createAiAccount).not.toHaveBeenCalled();
  });

  it("rejects models that the account did not receive from DeepSeek", async () => {
    mocks.listAccountModels.mockResolvedValue(["deepseek-chat"]);

    const result = await updateAiModelAction({ id: accountId, model: "gpt-4" });

    expect(result).toEqual({ ok: false, message: "模型不可用" });
    expect(mocks.updateAiAccountModel).not.toHaveBeenCalled();
  });

  it("accepts a model from the saved list", async () => {
    mocks.listAccountModels.mockResolvedValue(["deepseek-chat", "deepseek-reasoner"]);

    const result = await updateAiModelAction({ id: accountId, model: "deepseek-reasoner" });

    expect(result).toEqual({ ok: true });
    expect(mocks.updateAiAccountModel).toHaveBeenCalledWith(user.id, accountId, {
      model: "deepseek-reasoner",
    });
  });

  it("charges the ai-user quota before testing an account", async () => {
    mocks.consumeRateLimit.mockResolvedValue({ ok: false, retryAfterSeconds: 120 });

    const result = await testAiAccountAction(accountId);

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
