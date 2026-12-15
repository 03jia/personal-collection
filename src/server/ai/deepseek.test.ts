import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AiError,
  generateIntro,
  isInsufficientText,
  listDeepSeekModels,
  pickDefaultModel,
  sanitizeAiText,
  sanitizeAiTitle,
  testDeepSeekKey,
} from "./deepseek";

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

    await expect(generateIntro("sk-test", "deepseek-chat", messages)).resolves.toBe("拒绝口水话，节约 token。");
  });

  it("maps an invalid key to a readable error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({}, 401)));

    await expect(generateIntro("sk-test", "deepseek-chat", messages)).rejects.toThrow("API Key 无效");
  });

  it("maps balance and rate-limit errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({}, 402)));
    await expect(generateIntro("sk-test", "deepseek-chat", messages)).rejects.toThrow("余额不足");

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({}, 429)));
    await expect(generateIntro("sk-test", "deepseek-chat", messages)).rejects.toThrow("过于频繁");
  });

  it("reports timeout", async () => {
    const timeout = Object.assign(new Error("timeout"), { name: "TimeoutError" });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(timeout));

    await expect(generateIntro("sk-test", "deepseek-chat", messages)).rejects.toBeInstanceOf(AiError);
  });

  it("lists available models and drops duplicates", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          data: [{ id: "deepseek-reasoner" }, { id: "deepseek-chat" }, { id: "deepseek-chat" }],
        }),
      ),
    );

    await expect(listDeepSeekModels("sk-test")).resolves.toEqual([
      "deepseek-reasoner",
      "deepseek-chat",
    ]);
  });

  it("rejects an invalid key when listing models", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({}, 401)));
    await expect(listDeepSeekModels("sk-test")).rejects.toThrow("API Key 无效");
  });

  it("rejects an empty model list", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ data: [] })));
    await expect(listDeepSeekModels("sk-test")).rejects.toThrow("没有可用模型");
  });

  it("prefers deepseek-chat as the default model", () => {
    expect(pickDefaultModel(["deepseek-reasoner", "deepseek-chat"])).toBe("deepseek-chat");
    expect(pickDefaultModel(["custom-model"])).toBe("custom-model");
  });

  it("retries with a larger budget when a reasoning model spends all tokens", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ choices: [{ message: { content: "" }, finish_reason: "length" }] }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          choices: [
            { message: { content: "一个用来看清需求边界的功能。" }, finish_reason: "stop" },
          ],
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(generateIntro("sk-test", "deepseek-reasoner", messages)).resolves.toBe(
      "一个用来看清需求边界的功能。",
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("accepts a successful test connection", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ choices: [{ message: { content: "ok" } }] })),
    );

    await expect(testDeepSeekKey("sk-test", "deepseek-chat")).resolves.toBeUndefined();
  });
});

it("cleans heading markers, numbering, quotes and title prefixes without changing intro cleanup", () => {
  expect(sanitizeAiTitle("## 标题： “城市\n   慢行指南”")).toBe("城市 慢行指南");
  expect(sanitizeAiTitle("1、**标题:《项目回顾》**")).toBe("项目回顾");
  expect(sanitizeAiTitle("解读《红楼梦》")).toBe("解读《红楼梦》");
  expect(sanitizeAiTitle("《红楼梦》与《西游记》")).toBe("《红楼梦》与《西游记》");
  expect(sanitizeAiTitle("标题：# “信息不足”")).toBe("信息不足");
  expect(sanitizeAiTitle("标题：")).toBe("");
  expect(sanitizeAiTitle("长".repeat(150))).toHaveLength(120);
  expect(sanitizeAiText("标题：城市漫步")).toBe("标题：城市漫步");
});
