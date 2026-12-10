import { eq } from "drizzle-orm";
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

export async function saveProfile(
  userId: string,
  input: { displayName: string | null; avatarUrl: string | null },
): Promise<void> {
  await getDb()
    .insert(userSettings)
    .values({ userId, ...input })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: { ...input, updatedAt: new Date() },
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
