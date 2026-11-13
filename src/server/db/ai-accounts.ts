import { and, desc, eq } from "drizzle-orm";
import { getDb } from "./client";
import { aiAccounts, userSettings } from "./schema";

export type AiAccountSummary = {
  id: string;
  label: string | null;
  keyHint: string;
  model: string;
  models: string[];
  createdAt: Date;
};

export type AiAccountCredentials = {
  id: string;
  keyEncrypted: string;
  model: string;
  prompt: string | null;
};

export async function listAiAccounts(userId: string): Promise<AiAccountSummary[]> {
  return getDb()
    .select({
      id: aiAccounts.id,
      label: aiAccounts.label,
      keyHint: aiAccounts.keyHint,
      model: aiAccounts.model,
      models: aiAccounts.models,
      createdAt: aiAccounts.createdAt,
    })
    .from(aiAccounts)
    .where(eq(aiAccounts.userId, userId))
    .orderBy(desc(aiAccounts.createdAt));
}

export async function createAiAccount(
  userId: string,
  input: {
    label: string | null;
    keyEncrypted: string;
    keyHint: string;
    model: string;
    models: string[];
  },
): Promise<string> {
  const rows = await getDb()
    .insert(aiAccounts)
    .values({ userId, ...input })
    .returning({ id: aiAccounts.id });

  const id = rows[0].id;
  const existing = await getActiveAccountId(userId);
  if (!existing) await setActiveAccount(userId, id);
  return id;
}

export async function deleteAiAccount(userId: string, id: string): Promise<void> {
  await getDb()
    .delete(aiAccounts)
    .where(and(eq(aiAccounts.id, id), eq(aiAccounts.userId, userId)));
}

export async function listAccountModels(userId: string, id: string): Promise<string[] | null> {
  const rows = await getDb()
    .select({ models: aiAccounts.models })
    .from(aiAccounts)
    .where(and(eq(aiAccounts.id, id), eq(aiAccounts.userId, userId)))
    .limit(1);
  return rows[0]?.models ?? null;
}

export async function updateAiAccountModel(
  userId: string,
  id: string,
  input: { model: string; models?: string[] },
): Promise<void> {
  await getDb()
    .update(aiAccounts)
    .set({ ...input, updatedAt: new Date() })
    .where(and(eq(aiAccounts.id, id), eq(aiAccounts.userId, userId)));
}

export async function getActiveAccountId(userId: string): Promise<string | null> {
  const rows = await getDb()
    .select({ aiActiveAccountId: userSettings.aiActiveAccountId })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1);
  return rows[0]?.aiActiveAccountId ?? null;
}

export async function setActiveAccount(userId: string, id: string | null): Promise<void> {
  await getDb()
    .insert(userSettings)
    .values({ userId, aiActiveAccountId: id })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: { aiActiveAccountId: id, updatedAt: new Date() },
    });
}

export async function getAccountCredentials(
  userId: string,
  id: string,
): Promise<AiAccountCredentials | null> {
  const rows = await getDb()
    .select({
      id: aiAccounts.id,
      keyEncrypted: aiAccounts.keyEncrypted,
      model: aiAccounts.model,
    })
    .from(aiAccounts)
    .where(and(eq(aiAccounts.id, id), eq(aiAccounts.userId, userId)))
    .limit(1);

  const row = rows[0];
  if (!row) return null;

  const settings = await getDb()
    .select({ aiPrompt: userSettings.aiPrompt })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1);

  return { ...row, prompt: settings[0]?.aiPrompt ?? null };
}

/** 当前生效账户；未设置或已被删除时回退到最近添加的账户。 */
export async function resolveActiveAccount(
  userId: string,
): Promise<AiAccountCredentials | null> {
  const activeId = await getActiveAccountId(userId);
  if (activeId) {
    const active = await getAccountCredentials(userId, activeId);
    if (active) return active;
  }

  const rows = await listAiAccounts(userId);
  const fallback = rows[0];
  if (!fallback) return null;

  await setActiveAccount(userId, fallback.id);
  return getAccountCredentials(userId, fallback.id);
}
