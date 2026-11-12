"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/server/db/client";
import { users } from "@/server/db/schema";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { createSession, destroySession, getSessionUser } from "@/server/auth/session";
import {
  clientIp,
  consumeRateLimit,
  rateLimitMessage,
  resetRateLimit,
} from "@/server/auth/rate-limit";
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

const LOGIN_IP_LIMIT = 30;
const LOGIN_EMAIL_LIMIT = 10;
const LOGIN_WINDOW_SECONDS = 600;
const REGISTER_IP_LIMIT = 10;
const REGISTER_WINDOW_SECONDS = 3600;
const LOGIN_FAILURE_DELAY_MS = 300;

export async function registerAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const expectedInvite = process.env.SIGNUP_INVITE_CODE?.trim();
  if (!expectedInvite) return { error: "注册已关闭" };

  const registerLimit = await consumeRateLimit({
    bucket: "register-ip",
    key: await clientIp(),
    limit: REGISTER_IP_LIMIT,
    windowSeconds: REGISTER_WINDOW_SECONDS,
  });
  if (!registerLimit.ok) return { error: rateLimitMessage(registerLimit.retryAfterSeconds) };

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
  const ipLimit = await consumeRateLimit({
    bucket: "login-ip",
    key: await clientIp(),
    limit: LOGIN_IP_LIMIT,
    windowSeconds: LOGIN_WINDOW_SECONDS,
  });
  if (!ipLimit.ok) return { error: rateLimitMessage(ipLimit.retryAfterSeconds) };

  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: "请输入邮箱和密码" };

  const emailLimit = await consumeRateLimit({
    bucket: "login-email",
    key: parsed.data.email,
    limit: LOGIN_EMAIL_LIMIT,
    windowSeconds: LOGIN_WINDOW_SECONDS,
  });
  if (!emailLimit.ok) return { error: rateLimitMessage(emailLimit.retryAfterSeconds) };

  const rows = await getDb()
    .select({ id: users.id, passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.email, parsed.data.email))
    .limit(1);

  const user = rows[0];
  if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
    await new Promise((resolve) => setTimeout(resolve, LOGIN_FAILURE_DELAY_MS));
    return { error: "邮箱或密码不正确" };
  }

  await resetRateLimit("login-email", parsed.data.email);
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
