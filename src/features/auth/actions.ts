"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/server/db/client";
import { users } from "@/server/db/schema";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { createSession, destroySession, getSessionUser } from "@/server/auth/session";
import { safeNextPath } from "./next-path";

export type AuthState = { error: string | null };

const emailSchema = z.string().trim().toLowerCase().email().max(200);
const passwordSchema = z.string().min(10).max(200);

const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  confirmPassword: passwordSchema,
  invite: z.string(),
});

const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(200),
});

export async function registerAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const expectedInvite = process.env.SIGNUP_INVITE_CODE?.trim();
  if (!expectedInvite) return { error: "注册已关闭" };

  const parsed = registerSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
    invite: formData.get("invite"),
  });
  if (!parsed.success) {
    return { error: "邮箱格式不正确，或密码少于 10 位" };
  }
  if (parsed.data.password !== parsed.data.confirmPassword) {
    return { error: "两次输入的密码不一致" };
  }
  if (parsed.data.invite.trim() !== expectedInvite) {
    return { error: "邀请码不正确" };
  }

  const db = getDb();
  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, parsed.data.email))
    .limit(1);
  if (existing[0]) return { error: "该邮箱已注册" };

  const rows = await db
    .insert(users)
    .values({ email: parsed.data.email, passwordHash: hashPassword(parsed.data.password) })
    .returning({ id: users.id });

  await createSession(rows[0].id);
  revalidatePath("/", "layout");
  redirect(safeNextPath(formData.get("next")) ?? "/");
}

export async function loginAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: "请输入邮箱和密码" };

  const rows = await getDb()
    .select({ id: users.id, passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.email, parsed.data.email))
    .limit(1);

  const user = rows[0];
  if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
    return { error: "邮箱或密码不正确" };
  }

  await createSession(user.id);
  revalidatePath("/", "layout");
  redirect(safeNextPath(formData.get("next")) ?? "/");
}

export async function logoutAction(): Promise<void> {
  await destroySession();
  revalidatePath("/", "layout");
  redirect("/login");
}

export async function requirePageUser(nextPath?: string) {
  const user = await getSessionUser();
  if (!user) {
    redirect(
      nextPath ? `/login?next=${encodeURIComponent(nextPath)}` : "/login",
    );
  }
  return user;
}
