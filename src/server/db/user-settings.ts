import { eq } from "drizzle-orm";
import { getDb } from "./client";
import { userSettings } from "./schema";
import { listAiAccounts } from "./ai-accounts";

export type PublicUserSettings = {
  displayName: string | null;
  avatarUrl: string | null;
  aiPrompt: string | null;
  aiActiveAccountId: string | null;
  aiAccounts: {
    id: string;
    label: string | null;
    keyHint: string;
    model: string;
    models: string[];
    createdAt: string;
  }[];
};

export async function getPublicSettings(userId: string): Promise<PublicUserSettings> {
  const [rows, accounts] = await Promise.all([
    getDb()
      .select({
        displayName: userSettings.displayName,
        avatarUrl: userSettings.avatarUrl,
        aiPrompt: userSettings.aiPrompt,
        aiActiveAccountId: userSettings.aiActiveAccountId,
      })
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1),
    listAiAccounts(userId),
  ]);

  return {
    displayName: rows[0]?.displayName ?? null,
    avatarUrl: rows[0]?.avatarUrl ?? null,
    aiPrompt: rows[0]?.aiPrompt ?? null,
    aiActiveAccountId: rows[0]?.aiActiveAccountId ?? null,
    aiAccounts: accounts.map((account) => ({
      ...account,
      createdAt: account.createdAt.toISOString(),
    })),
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
