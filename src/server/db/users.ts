import { eq } from "drizzle-orm";
import { getDb } from "./client";
import { users } from "./schema";

export type AuthUser = {
  id: string;
  email: string;
  passwordHash: string;
  emailVerifiedAt: Date | null;
};

const authUserColumns = {
  id: users.id,
  email: users.email,
  passwordHash: users.passwordHash,
  emailVerifiedAt: users.emailVerifiedAt,
};

export async function findUserByEmail(email: string): Promise<AuthUser | null> {
  const rows = await getDb()
    .select(authUserColumns)
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  return rows[0] ?? null;
}

export async function findUserById(id: string): Promise<AuthUser | null> {
  const rows = await getDb()
    .select(authUserColumns)
    .from(users)
    .where(eq(users.id, id))
    .limit(1);
  return rows[0] ?? null;
}

export async function createUnverifiedUser(email: string, passwordHash: string): Promise<string> {
  const rows = await getDb()
    .insert(users)
    .values({ email, passwordHash })
    .returning({ id: users.id });
  return rows[0].id;
}

export async function markEmailVerified(userId: string): Promise<void> {
  await getDb()
    .update(users)
    .set({ emailVerifiedAt: new Date() })
    .where(eq(users.id, userId));
}

export async function updatePasswordHash(userId: string, passwordHash: string): Promise<void> {
  await getDb().update(users).set({ passwordHash }).where(eq(users.id, userId));
}
