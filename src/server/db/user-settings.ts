import { eq } from "drizzle-orm";
import { isLocalAvatarUrl } from "@/lib/validation";
import { getDb } from "./client";
import { userSettings } from "./schema";
import { listAiAccounts } from "./ai-accounts";

export type PublicUserSettings = {
  displayName: string | null;
  avatarUrl: string | null;
};

export type UserAiSettings = {
  accounts: {
    id: string;
    label: string | null;
    keyHint: string;
    model: string;
    models: string[];
    createdAt: string;
  }[];
  activeId: string | null;
  prompt: string | null;
};

/** 页面首屏只需要侧栏的头像与名称；AI 设置由设置弹窗按需读取（`getAiSettings`）。 */
export async function getPublicSettings(userId: string): Promise<PublicUserSettings> {
  const rows = await getDb()
    .select({ displayName: userSettings.displayName, avatarUrl: userSettings.avatarUrl })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1);

  return {
    displayName: rows[0]?.displayName ?? null,
    avatarUrl: rows[0]?.avatarUrl ?? null,
  };
}

export async function getAiSettings(userId: string): Promise<UserAiSettings> {
  const [rows, accounts] = await Promise.all([
    getDb()
      .select({ aiPrompt: userSettings.aiPrompt, aiActiveAccountId: userSettings.aiActiveAccountId })
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1),
    listAiAccounts(userId),
  ]);

  return {
    accounts: accounts.map((account) => ({
      ...account,
      createdAt: account.createdAt.toISOString(),
    })),
    activeId: rows[0]?.aiActiveAccountId ?? null,
    prompt: rows[0]?.aiPrompt ?? null,
  };
}

export async function getUserAvatar(
  userId: string,
): Promise<{ data: string; mime: string } | null> {
  const rows = await getDb()
    .select({ avatarData: userSettings.avatarData, avatarMime: userSettings.avatarMime })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1);

  const row = rows[0];
  if (!row?.avatarData || !row.avatarMime) return null;
  return { data: row.avatarData, mime: row.avatarMime };
}

export async function saveUploadedAvatar(
  userId: string,
  input: { data: string; mime: string; avatarUrl: string },
): Promise<void> {
  await getDb()
    .insert(userSettings)
    .values({
      userId,
      avatarData: input.data,
      avatarMime: input.mime,
      avatarUrl: input.avatarUrl,
    })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: {
        avatarData: input.data,
        avatarMime: input.mime,
        avatarUrl: input.avatarUrl,
        updatedAt: new Date(),
      },
    });
}

export async function saveProfile(
  userId: string,
  input: { displayName: string | null; avatarUrl: string | null },
): Promise<void> {
  const keepUploaded = Boolean(input.avatarUrl && isLocalAvatarUrl(input.avatarUrl));
  const payload = keepUploaded
    ? input
    : { ...input, avatarData: null, avatarMime: null };

  await getDb()
    .insert(userSettings)
    .values({ userId, ...payload })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: { ...payload, updatedAt: new Date() },
    });
}

export async function saveAiPrompt(userId: string, prompt: string | null): Promise<void> {
  await getDb()
    .insert(userSettings)
    .values({ userId, aiPrompt: prompt })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: { aiPrompt: prompt, updatedAt: new Date() },
    });
}
