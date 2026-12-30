"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { DEMO_SESSION_DAYS, getDemoUserEmail, isDemoEmail } from "@/server/auth/demo";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import {
  createSession,
  deleteUserSessions,
  destroySession,
  getSessionUser,
} from "@/server/auth/session";
import {
  clientIp,
  consumeRateLimit,
  rateLimitMessage,
  resetRateLimit,
} from "@/server/auth/rate-limit";
import { createAuthToken, hashAuthToken } from "@/server/auth/token";
import { consumeAuthToken, deleteUserAuthTokens, issueAuthToken } from "@/server/db/auth-tokens";
import {
  createUnverifiedUser,
  findUserByEmail,
  markEmailVerified,
  updatePasswordHash,
} from "@/server/db/users";
import { MailError, mailConfigured, mailEnabled, sendMail } from "@/server/mail/mailer";
import { resetMail, verificationMail } from "./mail";
import { safeNextPath } from "./next-path";

export type AuthState = {
  error: string | null;
  /** 注册成功后待验证的邮箱，客户端据此显示「请查收邮件」面板。 */
  pendingEmail?: string | null;
  /** 开发模式下没有真实发信，直接把链接带回页面便于自测。 */
  devLink?: string | null;
  notice?: string | null;
};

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
const REGISTER_INVITE_LIMIT = 20;
const REGISTER_WINDOW_SECONDS = 3600;
const LOGIN_FAILURE_DELAY_MS = 300;

const SEND_EMAIL_LIMIT = 3;
const SEND_IP_LIMIT = 10;
const SEND_WINDOW_SECONDS = 3600;
const DEMO_ENTER_IP_LIMIT = 30;
const DEMO_ENTER_WINDOW_SECONDS = 600;

const VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TTL_MS = 60 * 60 * 1000;

const tokenSchema = z.string().min(1).max(200);

function trimSlash(value: string): string {
  return value.replace(/\/+$/, "");
}

/**
 * 邮件里的链接必须指向本站。优先用显式配置的地址，其次 Vercel 注入的域名；
 * 都没有时（仅本地开发）才读 Host 头，生产环境宁可报错也不把链接交给请求头决定。
 */
async function siteOrigin(): Promise<string> {
  const configured = process.env.APP_URL?.trim();
  if (configured) return trimSlash(configured);

  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) return `https://${trimSlash(vercelUrl)}`;

  if (process.env.NODE_ENV === "production") throw new MailError("站点地址未配置");

  const store = await headers();
  const host = store.get("host") ?? "localhost:3000";
  const proto = store.get("x-forwarded-proto") === "https" ? "https" : "http";
  return `${proto}://${host}`;
}

/** 签发验证 token 并发出邮件，返回链接（没配发信渠道时由调用方回显到页面）。 */
async function sendVerification(
  user: { id: string; email: string },
  next?: string | null,
): Promise<string> {
  const { token, tokenHash } = createAuthToken();
  await issueAuthToken(user.id, "verify_email", tokenHash, VERIFY_TTL_MS);
  const query = `token=${encodeURIComponent(token)}${next ? `&next=${encodeURIComponent(next)}` : ""}`;
  const link = `${await siteOrigin()}/verify?${query}`;
  await sendMail({ to: user.email, ...verificationMail(link) });
  return link;
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

export async function registerAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const expectedInvite = process.env.SIGNUP_INVITE_CODE?.trim();
  if (!expectedInvite) return { error: "注册已关闭" };
  if (!mailEnabled()) return { error: "注册暂未开放：邮件服务未配置" };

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
  // 输错邀请码不占用建号额度，但单独计数，避免无限猜邀请码。
  if (parsed.data.invite.trim() !== expectedInvite) {
    const guessLimit = await consumeRateLimit({
      bucket: "register-invite",
      key: await clientIp(),
      limit: REGISTER_INVITE_LIMIT,
      windowSeconds: REGISTER_WINDOW_SECONDS,
    });
    if (!guessLimit.ok) return { error: rateLimitMessage(guessLimit.retryAfterSeconds) };
    return { error: "邀请码不正确" };
  }

  if (await findUserByEmail(parsed.data.email)) return { error: "该邮箱已注册" };

  // 只有真正要建号时才扣额度：格式错误、密码不一致、邀请码错误、邮箱已存在都不计数。
  const registerLimit = await consumeRateLimit({
    bucket: "register-ip",
    key: await clientIp(),
    limit: REGISTER_IP_LIMIT,
    windowSeconds: REGISTER_WINDOW_SECONDS,
  });
  if (!registerLimit.ok) return { error: rateLimitMessage(registerLimit.retryAfterSeconds) };

  let userId: string;
  try {
    userId = await createUnverifiedUser(parsed.data.email, hashPassword(parsed.data.password));
  } catch (error) {
    // 并发提交同一邮箱时先查后插会漏过去，交给唯一索引兜底。
    if (isUniqueViolation(error)) return { error: "该邮箱已注册" };
    throw error;
  }

  try {
    const link = await sendVerification(
      { id: userId, email: parsed.data.email },
      safeNextPath(formData.get("next")),
    );
    return {
      error: null,
      pendingEmail: parsed.data.email,
      devLink: mailConfigured() ? null : link,
    };
  } catch (error) {
    // 账号已经建好：仍然返回待验证状态，让用户能在面板里重新发送。
    return {
      error: error instanceof MailError ? error.message : "验证邮件发送失败，请稍后重新发送",
      pendingEmail: parsed.data.email,
    };
  }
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

  const user = await findUserByEmail(parsed.data.email);

  if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
    await new Promise((resolve) => setTimeout(resolve, LOGIN_FAILURE_DELAY_MS));
    return { error: "邮箱或密码不正确" };
  }

  if (!user.emailVerifiedAt) {
    // 密码是对的，失败计数不该继续累积，否则用户还没验证就被自己锁住。
    await resetRateLimit("login-email", parsed.data.email);
    return { error: "邮箱尚未验证，请查收验证邮件后再登录。" };
  }

  await resetRateLimit("login-email", parsed.data.email);
  await createSession(user.id);
  revalidatePath("/", "layout");
  redirect(safeNextPath(formData.get("next")) ?? "/sites");
}

/** `/verify` 页面的确认按钮：一次性消费 token，验证邮箱并直接登录。 */
export async function verifyEmailAction(formData: FormData): Promise<void> {
  const next = safeNextPath(formData.get("next"));
  const parsedToken = tokenSchema.safeParse(formData.get("token"));
  if (!parsedToken.success) redirect("/verify?state=invalid");
  const token = parsedToken.data;

  const userId = await consumeAuthToken(hashAuthToken(token), "verify_email");
  if (!userId) redirect("/verify?state=invalid");

  await markEmailVerified(userId);
  await createSession(userId);
  revalidatePath("/", "layout");
  redirect(next ?? "/sites");
}

export async function resendVerificationAction(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  if (!mailEnabled()) return { error: "邮件服务未配置，请联系站点主人" };

  const parsed = emailSchema.safeParse(formData.get("email"));
  if (!parsed.success) return { error: "请输入有效的邮箱地址" };
  const email = parsed.data;

  const ipLimit = await consumeRateLimit({
    bucket: "verify-send-ip",
    key: await clientIp(),
    limit: SEND_IP_LIMIT,
    windowSeconds: SEND_WINDOW_SECONDS,
  });
  if (!ipLimit.ok) return { error: rateLimitMessage(ipLimit.retryAfterSeconds) };

  const emailLimit = await consumeRateLimit({
    bucket: "verify-send-email",
    key: email,
    limit: SEND_EMAIL_LIMIT,
    windowSeconds: SEND_WINDOW_SECONDS,
  });
  if (!emailLimit.ok) return { error: rateLimitMessage(emailLimit.retryAfterSeconds) };

  if (isDemoEmail(email)) {
    return { error: null, notice: "如果该邮箱有待验证的账号，验证邮件已重新发送。", devLink: null };
  }

  const user = await findUserByEmail(email);
  let devLink: string | null = null;
  if (user && !user.emailVerifiedAt) {
    // 发信失败也只回同一句话，否则响应差异会暴露账号是否存在。
    const link = await sendVerification(user).catch(() => null);
    devLink = link && !mailConfigured() ? link : null;
  }

  return { error: null, notice: "如果该邮箱有待验证的账号，验证邮件已重新发送。", devLink };
}

export async function requestPasswordResetAction(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  if (!mailEnabled()) return { error: "邮件服务未配置，请联系站点主人重置密码" };

  const parsed = emailSchema.safeParse(formData.get("email"));
  if (!parsed.success) return { error: "请输入有效的邮箱地址" };
  const email = parsed.data;

  const ipLimit = await consumeRateLimit({
    bucket: "reset-send-ip",
    key: await clientIp(),
    limit: SEND_IP_LIMIT,
    windowSeconds: SEND_WINDOW_SECONDS,
  });
  if (!ipLimit.ok) return { error: rateLimitMessage(ipLimit.retryAfterSeconds) };

  const emailLimit = await consumeRateLimit({
    bucket: "reset-send-email",
    key: email,
    limit: SEND_EMAIL_LIMIT,
    windowSeconds: SEND_WINDOW_SECONDS,
  });
  if (!emailLimit.ok) return { error: rateLimitMessage(emailLimit.retryAfterSeconds) };

  // 无论邮箱是否存在都返回同一提示，避免账号探测；演示账号同样静默跳过不发信不写 token。
  if (isDemoEmail(email)) {
    return { error: null, notice: "如果该邮箱已注册，重置链接已发送。", devLink: null };
  }

  const user = await findUserByEmail(email);
  let devLink: string | null = null;
  if (user) {
    const { token, tokenHash } = createAuthToken();
    await issueAuthToken(user.id, "reset_password", tokenHash, RESET_TTL_MS);
    // 组链接或发信失败同样只回中性提示，避免账号探测。
    const link = await siteOrigin()
      .then((origin) => `${origin}/reset?token=${encodeURIComponent(token)}`)
      .catch(() => null);
    const sent =
      link !== null &&
      (await sendMail({ to: user.email, ...resetMail(link) }).then(
        () => true,
        () => false,
      ));
    if (sent && link && !mailConfigured()) devLink = link;
  }

  return { error: null, notice: "如果该邮箱已注册，重置链接已发送。", devLink };
}

export async function resetPasswordAction(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const parsedToken = tokenSchema.safeParse(formData.get("token"));
  if (!parsedToken.success) return { error: "链接无效或已过期，请重新申请" };
  const token = parsedToken.data;

  const parsed = z
    .object({ password: passwordSchema, confirmPassword: passwordSchema })
    .safeParse({
      password: formData.get("password"),
      confirmPassword: formData.get("confirmPassword"),
    });
  if (!parsed.success) return { error: "新密码至少 10 位" };
  if (parsed.data.password !== parsed.data.confirmPassword) {
    return { error: "两次输入的密码不一致" };
  }

  const userId = await consumeAuthToken(hashAuthToken(token), "reset_password");
  if (!userId) return { error: "链接无效或已过期，请重新申请" };

  await updatePasswordHash(userId, hashPassword(parsed.data.password));
  await markEmailVerified(userId);
  // 密码已换，之前签发的验证/重置链接一并作废。
  await deleteUserAuthTokens(userId);
  await deleteUserSessions(userId);
  revalidatePath("/", "layout");
  redirect("/login?reset=1");
}

export async function enterDemoAction(next?: string | null): Promise<void> {
  const target = safeNextPath(next) ?? "/sites";
  const current = await getSessionUser();
  if (current) redirect(target);

  const demoEmail = getDemoUserEmail();
  if (!demoEmail) redirect("/login");

  const ipLimit = await consumeRateLimit({
    bucket: "demo-enter-ip",
    key: await clientIp(),
    limit: DEMO_ENTER_IP_LIMIT,
    windowSeconds: DEMO_ENTER_WINDOW_SECONDS,
  });
  if (!ipLimit.ok) redirect("/login");

  const demoUser = await findUserByEmail(demoEmail);
  if (!demoUser || !demoUser.emailVerifiedAt) redirect("/login");

  await createSession(demoUser.id, { days: DEMO_SESSION_DAYS });
  revalidatePath("/", "layout");
  redirect(target);
}

export async function logoutAction(expectedUserId: string): Promise<void> {
  const current = await getSessionUser();
  if (current && current.id !== expectedUserId) redirect("/me");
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
