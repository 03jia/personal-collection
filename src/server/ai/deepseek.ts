const API_URL = "https://api.deepseek.com/chat/completions";
const MODEL = "deepseek-chat";
const TIMEOUT_MS = 30_000;
const INSUFFICIENT = "信息不足";

export class AiError extends Error {}

export function sanitizeAiText(raw: string): string {
  let text = raw
    .replace(/```[a-zA-Z]*\n?/g, "")
    .replace(/```/g, "")
    .trim();
  text = text.replace(/^(介绍|简介|摘要|总结)[：:]\s*/, "");
  text = text.replace(/^["'“”‘’`]+|["'“”‘’`]+$/g, "").trim();
  return text.replace(/\s+/g, " ").slice(0, 200);
}

export function isInsufficientText(text: string): boolean {
  return text.startsWith(INSUFFICIENT);
}

async function callDeepSeek(
  apiKey: string,
  messages: { role: "system" | "user"; content: string }[],
  maxTokens: number,
): Promise<string> {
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
        model: MODEL,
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

  if (!response.ok) {
    if (response.status === 401) throw new AiError("API Key 无效，请在设置中更新");
    if (response.status === 402) throw new AiError("DeepSeek 账户余额不足");
    if (response.status === 429) throw new AiError("DeepSeek 请求过于频繁，请稍后再试");
    if (response.status >= 500) throw new AiError("DeepSeek 服务暂时不可用");
    throw new AiError("AI 生成失败，请稍后重试");
  }

  let data: { choices?: { message?: { content?: string } }[] };
  try {
    data = (await response.json()) as typeof data;
  } catch {
    throw new AiError("AI 返回格式异常，请稍后重试");
  }

  return data.choices?.[0]?.message?.content ?? "";
}

export async function generateIntro(
  apiKey: string,
  messages: { role: "system" | "user"; content: string }[],
): Promise<string> {
  const raw = await callDeepSeek(apiKey, messages, 160);
  const text = sanitizeAiText(raw);
  if (!text) throw new AiError("AI 没有返回有效内容，请稍后重试");
  return text;
}

export async function testDeepSeekKey(apiKey: string): Promise<void> {
  await callDeepSeek(
    apiKey,
    [
      { role: "system", content: "只回复 ok" },
      { role: "user", content: "ping" },
    ],
    4,
  );
}
