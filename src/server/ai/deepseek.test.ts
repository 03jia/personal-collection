import { afterEach, describe, expect, it, vi } from "vitest";
import { AiError, generateIntro, isInsufficientText, sanitizeAiText, testDeepSeekKey } from "./deepseek";

const messages = [
  { role: "system" as const, content: "prompt" },
  { role: "user" as const, content: "content" },
];

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("sanitizeAiText", () => {
  it("strips prefixes and wrapping quotes", () => {
    expect(sanitizeAiText('介绍： "一个用来拷问需求的技能。"')).toBe("一个用来拷问需求的技能。");
  });

  it("detects the insufficient marker", () => {
    expect(isInsufficientText("信息不足")).toBe(true);
    expect(isInsufficientText("信息不足，无法判断")).toBe(true);
    expect(isInsufficientText("一个具体的功能介绍")).toBe(false);
  });
});

describe("deepseek", () => {
  it("returns cleaned content", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({ choices: [{ message: { content: "`拒绝口水话，节约 token。`" } }] }),
      ),
    );

    await expect(generateIntro("sk-test", messages)).resolves.toBe("拒绝口水话，节约 token。");
  });

  it("maps an invalid key to a readable error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({}, 401)));

    await expect(generateIntro("sk-test", messages)).rejects.toThrow("API Key 无效");
  });

  it("maps balance and rate-limit errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({}, 402)));
    await expect(generateIntro("sk-test", messages)).rejects.toThrow("余额不足");

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({}, 429)));
    await expect(generateIntro("sk-test", messages)).rejects.toThrow("过于频繁");
  });

  it("reports timeout", async () => {
    const timeout = Object.assign(new Error("timeout"), { name: "TimeoutError" });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(timeout));

    await expect(generateIntro("sk-test", messages)).rejects.toBeInstanceOf(AiError);
  });

  it("accepts a successful test connection", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ choices: [{ message: { content: "ok" } }] })),
    );

    await expect(testDeepSeekKey("sk-test")).resolves.toBeUndefined();
  });
});
