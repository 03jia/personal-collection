"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import {
  consumeFetchQuota,
  consumeRateLimit,
  FETCH_QUOTA_MESSAGE,
  rateLimitMessage,
} from "@/server/auth/rate-limit";
import {
  createAiAccount,
  deleteAiAccount,
  getAccountCredentials,
  listAccountModels,
  listAiAccounts,
  resolveActiveAccount,
  setActiveAccount,
  updateAiAccountModel,
} from "@/server/db/ai-accounts";
import { getPublicSettings, saveAiPrompt, saveProfile } from "@/server/db/user-settings";
import { findUserById, updatePasswordHash } from "@/server/db/users";
import { deleteUserAuthTokens } from "@/server/db/auth-tokens";
import type { PublicSettings } from "./types";
import { findBookmarkByExternalId } from "@/server/db/bookmarks";
import { parseSkillMeta } from "@/lib/kinds";
import { isHttpUrl, normalizeUrl } from "@/lib/validation";
import { fetchSiteContent, PreviewError } from "@/features/sites/preview";
import {
  fetchSkillDetail,
  isSafeSkillId,
  isSafeSource,
  SkillsError,
} from "@/features/skills/skills";
import {
  AiError,
  generateIntro,
  isInsufficientText,
  listDeepSeekModels,
  pickDefaultModel,
  testDeepSeekKey,
} from "@/server/ai/deepseek";
import { AiKeyConfigError, apiKeyHint, decryptApiKey, encryptApiKey } from "@/server/ai/key-crypto";
import { buildIntroMessages, hasEnoughContent } from "@/server/ai/prompt";

type Failure = { ok: false; message: string };
type Result<T = null> = { ok: true; value?: T } | Failure;

const AI_HOURLY_LIMIT = 30;

const profileSchema = z.object({
  displayName: z.string().max(40).nullable().default(null),
  avatarUrl: z.string().max(500).nullable().default(null),
});

const aiAccountSchema = z.object({
  apiKey: z.string().trim().min(20).max(200),
  label: z.string().max(40).nullable().default(null),
});

const aiPromptSchema = z.object({
  prompt: z.string().max(2000),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  password: z.string().min(10).max(200),
  confirmPassword: z.string().min(10).max(200),
});

const idSchema = z.string().uuid();

const modelSchema = z.object({
  id: z.string().uuid(),
  model: z.string().trim().min(1).max(120),
});

const skillTargetSchema = z.object({
  source: z.string().min(1).max(120),
  skillId: z.string().min(1).max(120),
});

async function consumeAiQuota(userId: string): Promise<Failure | null> {
  const limited = await consumeRateLimit({
    bucket: "ai-user",
    key: userId,
    limit: AI_HOURLY_LIMIT,
    windowSeconds: 60 * 60,
  });
  return limited.ok ? null : { ok: false, message: rateLimitMessage(limited.retryAfterSeconds) };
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

export async function getAiSettingsAction(): Promise<
  Result<{ accounts: PublicSettings["aiAccounts"]; activeId: string | null }>
> {
  return guard(async () => {
    const user = await requireUser();
    const settings = await getPublicSettings(user.id);
    return {
      ok: true as const,
      value: { accounts: settings.aiAccounts, activeId: settings.aiActiveAccountId },
    };
  });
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

export async function addAiAccountAction(raw: unknown): Promise<Result<string>> {
  return guard(async () => {
    const user = await requireUser();
    const parsed = aiAccountSchema.safeParse(raw);
    if (!parsed.success) return { ok: false as const, message: "API Key 格式不正确" };

    const limited = await consumeAiQuota(user.id);
    if (limited) return limited;

    // 先用上游模型列表验证 Key：无效的 Key 不落库。
    const models = await listDeepSeekModels(parsed.data.apiKey);

    const id = await createAiAccount(user.id, {
      label: parsed.data.label?.trim() || null,
      keyEncrypted: encryptApiKey(parsed.data.apiKey),
      keyHint: apiKeyHint(parsed.data.apiKey),
      model: pickDefaultModel(models),
      models,
    });

    return { ok: true as const, value: id };
  });
}

export async function deleteAiAccountAction(raw: unknown): Promise<Result> {
  return guard(async () => {
    const user = await requireUser();
    const parsed = idSchema.safeParse(raw);
    if (!parsed.success) return { ok: false as const, message: "账户不存在" };

    await deleteAiAccount(user.id, parsed.data);

    const remaining = await listAiAccounts(user.id);
    await setActiveAccount(user.id, remaining[0]?.id ?? null);
    return { ok: true as const };
  });
}

export async function setActiveAiAccountAction(raw: unknown): Promise<Result> {
  return guard(async () => {
    const user = await requireUser();
    const parsed = idSchema.safeParse(raw);
    if (!parsed.success) return { ok: false as const, message: "账户不存在" };

    const account = await getAccountCredentials(user.id, parsed.data);
    if (!account) return { ok: false as const, message: "账户不存在" };

    await setActiveAccount(user.id, parsed.data);
    return { ok: true as const };
  });
}

export async function updateAiModelAction(raw: unknown): Promise<Result> {
  return guard(async () => {
    const user = await requireUser();
    const parsed = modelSchema.safeParse(raw);
    if (!parsed.success) return { ok: false as const, message: "模型不可用" };

    const account = await getAccountCredentials(user.id, parsed.data.id);
    if (!account) return { ok: false as const, message: "账户不存在" };
    const models = await listAccountModels(user.id, parsed.data.id);
    if (!models?.includes(parsed.data.model)) {
      return { ok: false as const, message: "模型不可用" };
    }

    await updateAiAccountModel(user.id, parsed.data.id, { model: parsed.data.model });
    return { ok: true as const };
  });
}

export async function refreshAiModelsAction(raw: unknown): Promise<Result<string[]>> {
  return guard(async () => {
    const user = await requireUser();
    const parsed = idSchema.safeParse(raw);
    if (!parsed.success) return { ok: false as const, message: "账户不存在" };

    const account = await getAccountCredentials(user.id, parsed.data);
    if (!account) return { ok: false as const, message: "账户不存在" };
    const limited = await consumeAiQuota(user.id);
    if (limited) return limited;

    const models = await listDeepSeekModels(decryptApiKey(account.keyEncrypted));
    const model = models.includes(account.model) ? account.model : pickDefaultModel(models);
    await updateAiAccountModel(user.id, parsed.data, { model, models });
    return { ok: true as const, value: models };
  });
}

export async function testAiAccountAction(raw: unknown): Promise<Result> {
  return guard(async () => {
    const user = await requireUser();
    const parsed = idSchema.safeParse(raw);
    if (!parsed.success) return { ok: false as const, message: "账户不存在" };

    const account = await getAccountCredentials(user.id, parsed.data);
    if (!account) return { ok: false as const, message: "账户不存在" };
    const limited = await consumeAiQuota(user.id);
    if (limited) return limited;

    await testDeepSeekKey(decryptApiKey(account.keyEncrypted), account.model);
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

async function readyToGenerate(userId: string): Promise<
  | { ok: true; apiKey: string; model: string; prompt: string | null }
  | Failure
> {
  const account = await resolveActiveAccount(userId);
  if (!account) {
    return { ok: false, message: "请先在设置中添加 DeepSeek 账户" };
  }

  const limited = await consumeAiQuota(userId);
  if (limited) return limited;

  return {
    ok: true,
    apiKey: decryptApiKey(account.keyEncrypted),
    model: account.model,
    prompt: account.prompt,
  };
}

const siteIntroSchema = z.union([
  z.string().trim().min(1).max(2000),
  z.object({
    url: z.string().trim().min(1).max(2000),
    content: z.string().max(50_000).optional(),
  }),
]);

export async function generateSiteIntroAction(
  input: unknown,
): Promise<Result<string>> {
  return guard(async () => {
    const user = await requireUser();
    const parsed = siteIntroSchema.safeParse(input);
    if (!parsed.success) return { ok: false as const, message: "链接格式不正确" };
    const rawUrl = typeof parsed.data === "string" ? parsed.data : parsed.data.url;
    const pasted =
      typeof parsed.data === "string" ? "" : (parsed.data.content ?? "").trim().slice(0, 20_000);

    const normalized = normalizeUrl(rawUrl);
    if (!normalized) return { ok: false as const, message: "链接格式不正确" };

    const ready = await readyToGenerate(user.id);
    if (!ready.ok) return ready;

    let title = normalized;
    let body = pasted;

    if (!hasEnoughContent(pasted)) {
      // 没有可用的手动正文时才发起抓取，并扣减抓取配额。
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

      title = content.title;
      body = [content.description, content.text].filter(Boolean).join("\n");
    }

    if (!hasEnoughContent(body)) {
      return { ok: false as const, message: "页面内容不足，无法生成，请手动填写或粘贴正文" };
    }

    const text = await generateIntro(
      ready.apiKey,
      ready.model,
      buildIntroMessages(
        {
          kind: "site",
          title,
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

    const body = [summary, installCommand ? `安装命令：${installCommand}` : "", skillMd]
      .filter(Boolean)
      .join("\n");
    if (!hasEnoughContent(body)) {
      return { ok: false as const, message: "Skill 信息不足，无法生成，请手动填写" };
    }

    const text = await generateIntro(
      ready.apiKey,
      ready.model,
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

export async function changePasswordAction(raw: unknown): Promise<Result> {
  return guard(async () => {
    const user = await requireUser();
    const parsed = changePasswordSchema.safeParse(raw);
    if (!parsed.success) return { ok: false as const, message: "新密码至少 10 位" };
    if (parsed.data.password !== parsed.data.confirmPassword) {
      return { ok: false as const, message: "两次输入的新密码不一致" };
    }

    // 当前密码是唯一的凭证校验，限制猜测次数（scrypt 本身也很吃 CPU）。
    const limit = await consumeRateLimit({
      bucket: "change-password",
      key: user.id,
      limit: 10,
      windowSeconds: 600,
    });
    if (!limit.ok) return { ok: false as const, message: rateLimitMessage(limit.retryAfterSeconds) };

    const record = await findUserById(user.id);
    if (!record) return { ok: false as const, message: "账号不存在" };
    if (!verifyPassword(parsed.data.currentPassword, record.passwordHash)) {
      return { ok: false as const, message: "当前密码不正确" };
    }
    if (parsed.data.password === parsed.data.currentPassword) {
      return { ok: false as const, message: "新密码不能与当前密码相同" };
    }

    await updatePasswordHash(user.id, hashPassword(parsed.data.password));
    // 旧的重置链接不该还能改一次密码。
    await deleteUserAuthTokens(user.id);
    return { ok: true as const };
  });
}
