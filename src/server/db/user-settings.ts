import { eq } from "drizzle-orm";
import { getDb } from "./client";
import { userSettings } from "./schema";

export type PublicUserSettings = {
  displayName: string | null;
  avatarUrl: string | null;
  aiKeyHint: string | null;
  aiPrompt: string | null;
};

export type AiCredentials = {
  aiKeyEncrypted: string | null;
  aiPrompt: string | null;
};

export async function getPublicSettings(userId: string): Promise<PublicUserSettings> {
  const rows = await getDb()
    .select({
      displayName: userSettings.displayName,
      avatarUrl: userSettings.avatarUrl,
      aiKeyHint: userSettings.aiKeyHint,
      aiPrompt: userSettings.aiPrompt,
    })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1);

  return (
    rows[0] ?? { displayName: null, avatarUrl: null, aiKeyHint: null, aiPrompt: null }
  );
}

export async function getAiCredentials(userId: string): Promise<AiCredentials> {
  const rows = await getDb()
    .select({
      aiKeyEncrypted: userSettings.aiKeyEncrypted,
      aiPrompt: userSettings.aiPrompt,
    })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1);

  return rows[0] ?? { aiKeyEncrypted: null, aiPrompt: null };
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

export async function saveAiKey(
  userId: string,
  input: { encrypted: string; hint: string },
): Promise<void> {
  await getDb()
    .insert(userSettings)
    .values({ userId, aiKeyEncrypted: input.encrypted, aiKeyHint: input.hint })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: {
        aiKeyEncrypted: input.encrypted,
        aiKeyHint: input.hint,
        updatedAt: new Date(),
      },
    });
}

export async function clearAiKey(userId: string): Promise<void> {
  await getDb()
    .insert(userSettings)
    .values({ userId })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: { aiKeyEncrypted: null, aiKeyHint: null, updatedAt: new Date() },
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
