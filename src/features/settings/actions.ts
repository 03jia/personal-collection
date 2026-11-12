"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import {
  consumeFetchQuota,
  consumeRateLimit,
  FETCH_QUOTA_MESSAGE,
  rateLimitMessage,
} from "@/server/auth/rate-limit";
import {
  clearAiKey,
  getAiCredentials,
  saveAiKey,
  saveAiPrompt,
  saveProfile,
} from "@/server/db/user-settings";
import { findBookmarkByExternalId } from "@/server/db/bookmarks";
import { parseSkillMeta } from "@/lib/kinds";
import { normalizeUrl } from "@/lib/validation";
import { fetchSiteContent, PreviewError } from "@/features/sites/preview";
import {
  fetchSkillDetail,
  isSafeSkillId,
  isSafeSource,
  SkillsError,
} from "@/features/skills/skills";
import { AiError, generateIntro, isInsufficientText, testDeepSeekKey } from "@/server/ai/deepseek";
import { AiKeyConfigError, apiKeyHint, decryptApiKey, encryptApiKey } from "@/server/ai/key-crypto";
import { buildIntroMessages, hasEnoughContent } from "@/server/ai/prompt";

type Failure = { ok: false; message: string };
type Result<T = null> = { ok: true; value?: T } | Failure;

const AI_HOURLY_LIMIT = 30;

const profileSchema = z.object({
  displayName: z.string().max(40).nullable().default(null),
  avatarUrl: z.string().max(500).nullable().default(null),
});

const aiKeySchema = z.object({
  apiKey: z.string().trim().min(20).max(200),
});

const aiPromptSchema = z.object({
  prompt: z.string().max(2000),
});

const skillTargetSchema = z.object({
  source: z.string().min(1).max(120),
  skillId: z.string().min(1).max(120),
});

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function revalidateSettings() {
  revalidatePath("/sites");
  revalidatePath("/skills");
}

async function guard<T>(run: () => Promise<T>): Promise<T | Failure> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") {
      return { ok: false, message: "登录状态已失效，请重新登录" };
    }
    if (error instanceof AiError || error instanceof AiKeyConfigError) {
      return { ok: false, message: error.message };
    }
    return { ok: false, message: "操作失败，请稍后重试" };
  }
}

export async function updateProfileAction(raw: unknown): Promise<Result> {
  return guard(async () => {
    const user = await requireUser();
    const parsed = profileSchema.safeParse(raw);
    if (!parsed.success) return { ok: false as const, message: "填写内容不完整" };

    const displayName = parsed.data.displayName?.trim() || null;
    const avatarUrl = parsed.data.avatarUrl?.trim() || null;
    if (avatarUrl && !isHttpUrl(avatarUrl)) {
      return { ok: false as const, message: "头像链接需为 http/https 地址" };
    }

    await saveProfile(user.id, { displayName, avatarUrl });
    revalidateSettings();
    return { ok: true as const };
  });
}

export async function saveAiKeyAction(raw: unknown): Promise<Result<string>> {
  return guard(async () => {
    const user = await requireUser();
    const parsed = aiKeySchema.safeParse(raw);
    if (!parsed.success) return { ok: false as const, message: "API Key 格式不正确" };

    const encrypted = encryptApiKey(parsed.data.apiKey);
    const hint = apiKeyHint(parsed.data.apiKey);
    await saveAiKey(user.id, { encrypted, hint });
    return { ok: true as const, value: hint };
  });
}

export async function clearAiKeyAction(): Promise<Result> {
  return guard(async () => {
    const user = await requireUser();
    await clearAiKey(user.id);
    return { ok: true as const };
  });
}

export async function updateAiPromptAction(raw: unknown): Promise<Result> {
  return guard(async () => {
    const user = await requireUser();
    const parsed = aiPromptSchema.safeParse(raw);
    if (!parsed.success) return { ok: false as const, message: "Prompt 最多 2000 个字符" };

    await saveAiPrompt(user.id, parsed.data.prompt.trim() || null);
    return { ok: true as const };
  });
}

export async function testAiKeyAction(): Promise<Result> {
  return guard(async () => {
    const user = await requireUser();
    const credentials = await getAiCredentials(user.id);
    if (!credentials.aiKeyEncrypted) {
      return { ok: false as const, message: "请先保存 DeepSeek API Key" };
    }

    await testDeepSeekKey(decryptApiKey(credentials.aiKeyEncrypted));
    return { ok: true as const };
  });
}

async function readyToGenerate(userId: string): Promise<
  | { ok: true; apiKey: string; prompt: string | null }
  | Failure
> {
  const credentials = await getAiCredentials(userId);
  if (!credentials.aiKeyEncrypted) {
    return { ok: false, message: "请先在设置中配置 DeepSeek API Key" };
  }

  const limited = await consumeRateLimit({
    bucket: "ai-user",
    key: userId,
    limit: AI_HOURLY_LIMIT,
    windowSeconds: 60 * 60,
  });
  if (!limited.ok) {
    return { ok: false, message: rateLimitMessage(limited.retryAfterSeconds) };
  }

  return {
    ok: true,
    apiKey: decryptApiKey(credentials.aiKeyEncrypted),
    prompt: credentials.aiPrompt,
  };
}

export async function generateSiteIntroAction(rawUrl: string): Promise<Result<string>> {
  return guard(async () => {
    const user = await requireUser();
    const normalized = normalizeUrl(rawUrl);
    if (!normalized) return { ok: false as const, message: "链接格式不正确" };

    const ready = await readyToGenerate(user.id);
    if (!ready.ok) return ready;
    if (!(await consumeFetchQuota(user.id))) {
      return { ok: false as const, message: FETCH_QUOTA_MESSAGE };
    }

    let content: Awaited<ReturnType<typeof fetchSiteContent>>;
    try {
      content = await fetchSiteContent(normalized);
    } catch (error) {
      const reason = error instanceof PreviewError ? error.message : "无法访问该链接";
      return { ok: false as const, message: `无法读取页面内容：${reason}` };
    }

    const body = [content.description, content.text].filter(Boolean).join("\n");
    if (!hasEnoughContent(body)) {
      return { ok: false as const, message: "页面内容不足，无法生成，请手动填写" };
    }

    const text = await generateIntro(
      ready.apiKey,
      buildIntroMessages(
        {
          kind: "site",
          title: content.title,
          url: normalized,
          content: body,
        },
        ready.prompt,
      ),
    );
    if (isInsufficientText(text)) {
      return { ok: false as const, message: "页面信息不足，无法可靠生成，请手动填写" };
    }

    return { ok: true as const, value: text };
  });
}

export async function generateSkillIntroAction(raw: unknown): Promise<Result<string>> {
  return guard(async () => {
    const user = await requireUser();
    const parsed = skillTargetSchema.safeParse(raw);
    if (!parsed.success) return { ok: false as const, message: "技能标识不合法" };
    if (!isSafeSource(parsed.data.source) || !isSafeSkillId(parsed.data.skillId)) {
      return { ok: false as const, message: "技能标识不合法" };
    }

    const ready = await readyToGenerate(user.id);
    if (!ready.ok) return ready;

    const externalId = `${parsed.data.source}/${parsed.data.skillId}`;
    const saved = await findBookmarkByExternalId(user.id, "skill", externalId);
    const meta = saved ? parseSkillMeta(saved.meta) : null;

    let title = saved?.title ?? parsed.data.skillId;
    let summary = saved?.summary ?? "";
    let skillMd = meta?.skillMd ?? "";
    let installCommand = meta?.installCommand ?? "";
    let detailUrl = saved?.url ?? "";

    if (!skillMd) {
      if (!(await consumeFetchQuota(user.id))) {
        return { ok: false as const, message: FETCH_QUOTA_MESSAGE };
      }
      try {
        const detail = await fetchSkillDetail(parsed.data.source, parsed.data.skillId);
        title = detail.name;
        summary = detail.summary ?? summary;
        skillMd = detail.skillMd ?? "";
        installCommand = detail.installCommand ?? installCommand;
        detailUrl = detail.detailUrl;
      } catch (error) {
        const reason = error instanceof SkillsError ? error.message : "技能详情读取失败";
        return { ok: false as const, message: `无法读取 Skill 内容：${reason}` };
      }
    }

    const body = [
      summary,
      installCommand ? `安装命令：${installCommand}` : "",
      skillMd,
    ]
      .filter(Boolean)
      .join("\n");
    if (!hasEnoughContent(body)) {
      return { ok: false as const, message: "Skill 信息不足，无法生成，请手动填写" };
    }

    const text = await generateIntro(
      ready.apiKey,
      buildIntroMessages(
        {
          kind: "skill",
          title,
          url: detailUrl,
          source: externalId,
          content: body,
        },
        ready.prompt,
      ),
    );
    if (isInsufficientText(text)) {
      return { ok: false as const, message: "Skill 信息不足，无法可靠生成，请手动填写" };
    }

    return { ok: true as const, value: text };
  });
}
