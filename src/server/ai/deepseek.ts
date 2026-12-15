const API_URL = "https://api.deepseek.com/chat/completions";
const MODELS_URL = "https://api.deepseek.com/models";
const DEFAULT_MODEL = "deepseek-chat";
const TIMEOUT_MS = 30_000;
const INSUFFICIENT = "信息不足";

export class AiError extends Error {}

function mapStatus(status: number): never {
  if (status === 401) throw new AiError("API Key 无效，请在设置中更新");
  if (status === 402) throw new AiError("DeepSeek 账户余额不足");
  if (status === 429) throw new AiError("DeepSeek 请求过于频繁，请稍后再试");
  if (status >= 500) throw new AiError("DeepSeek 服务暂时不可用");
  throw new AiError("AI 生成失败，请稍后重试");
}

/** 读取该 Key 可用的模型列表；Key 无效或接口异常时抛出可读错误。 */
export async function listDeepSeekModels(apiKey: string): Promise<string[]> {
  let response: Response;
  try {
    response = await fetch(MODELS_URL, {
      signal: AbortSignal.timeout(15_000),
      headers: { authorization: `Bearer ${apiKey}` },
    });
  } catch (error) {
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new AiError("读取模型列表超时，请稍后重试");
    }
    throw new AiError("无法连接 DeepSeek，请稍后重试");
  }

  if (!response.ok) mapStatus(response.status);

  let data: { data?: { id?: string }[] };
  try {
    data = (await response.json()) as typeof data;
  } catch {
    throw new AiError("DeepSeek 返回格式异常，请稍后重试");
  }

  const models = (data.data ?? [])
    .map((item) => item.id?.trim())
    .filter((id): id is string => Boolean(id));

  if (models.length === 0) throw new AiError("该 Key 没有可用模型");
  return Array.from(new Set(models));
}

/** 优先保留上游顺序中的 deepseek-chat，否则取第一个。 */
export function pickDefaultModel(models: string[]): string {
  return models.includes(DEFAULT_MODEL) ? DEFAULT_MODEL : models[0];
}

export function sanitizeAiText(raw: string): string {
  let text = raw
    .replace(/```[a-zA-Z]*\n?/g, "")
    .replace(/```/g, "")
    .trim();
  text = text.replace(/^(介绍|简介|摘要|总结)[：:]\s*/, "");
  text = text.replace(/^["'“”‘’`]+|["'“”‘’`]+$/g, "").trim();
  return text.replace(/\s+/g, " ").slice(0, 200);
}

const TITLE_PAIRS: [string, string][] = [
  ["**", "**"],
  ["*", "*"],
  ["《", "》"],
  ["「", "」"],
];

export function sanitizeAiTitle(raw: string): string {
  let text = sanitizeAiText(raw);
  while (text) {
    const stripped = text
      .replace(/^(?:#+\s*|标题\s*[：:]\s*|\d+、\s*|\d+[.)]\s+|["'“”‘’`]+)/u, "")
      .replace(/["'“”‘’`]+$/u, "")
      .trim();
    if (stripped !== text) {
      text = stripped;
      continue;
    }
    const pair = TITLE_PAIRS.find(
      ([open, close]) =>
        text.length >= open.length + close.length &&
        text.startsWith(open) &&
        text.endsWith(close) &&
        text.indexOf(close, open.length) === text.length - close.length,
    );
    if (pair) {
      text = text.slice(pair[0].length, text.length - pair[1].length).trim();
      continue;
    }
    break;
  }
  return text.slice(0, 120).trim();
}

export function isInsufficientText(text: string): boolean {
  return text.startsWith(INSUFFICIENT);
}

type DeepSeekReply = { content: string; finishReason: string | null };

async function callDeepSeek(
  apiKey: string,
  model: string,
  messages: { role: "system" | "user"; content: string }[],
  maxTokens: number,
): Promise<DeepSeekReply> {
  let response: Response;
  try {
    response = await fetch(API_URL, {
      method: "POST",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.3,
        max_tokens: maxTokens,
        stream: false,
      }),
    });
  } catch (error) {
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new AiError("DeepSeek 请求超时，请稍后重试");
    }
    throw new AiError("无法连接 DeepSeek，请稍后重试");
  }

  if (!response.ok) mapStatus(response.status);

  let data: {
    choices?: { message?: { content?: string }; finish_reason?: string }[];
  };
  try {
    data = (await response.json()) as typeof data;
  } catch {
    throw new AiError("AI 返回格式异常，请稍后重试");
  }

  const choice = data.choices?.[0];
  return {
    content: choice?.message?.content ?? "",
    finishReason: choice?.finish_reason ?? null,
  };
}

export async function generateIntro(
  apiKey: string,
  model: string,
  messages: { role: "system" | "user"; content: string }[],
): Promise<string> {
  let reply = await callDeepSeek(apiKey, model, messages, 160);
  const text = sanitizeAiText(reply.content);

  // 推理型模型会把 token 花在思考上，160 个 token 常常只剩空正文；
  // 这种情况下放宽上限重试一次，而不是直接报“没有返回内容”。
  if (!text && reply.finishReason === "length") {
    reply = await callDeepSeek(apiKey, model, messages, 1200);
  }

  const retried = sanitizeAiText(reply.content);
  if (!retried) throw new AiError("AI 没有返回有效内容，请稍后重试");
  return retried;
}

export async function testDeepSeekKey(apiKey: string, model: string): Promise<void> {
  await callDeepSeek(
    apiKey,
    model,
    [
      { role: "system", content: "只回复 ok" },
      { role: "user", content: "ping" },
    ],
    4,
  );
}
