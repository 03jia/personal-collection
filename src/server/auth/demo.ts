import { DEMO_READONLY_MESSAGE } from "@/lib/demo";

export const DEMO_READONLY_ERROR = "DEMO_READ_ONLY";
export { DEMO_READONLY_MESSAGE };
export const DEMO_SESSION_DAYS = 1;

export function getDemoUserEmail(): string | null {
  const value = process.env.DEMO_USER_EMAIL?.trim().toLowerCase();
  return value || null;
}

export function isDemoEmail(email: string | null | undefined): boolean {
  const demoEmail = getDemoUserEmail();
  if (!demoEmail || !email) return false;
  return email.trim().toLowerCase() === demoEmail;
}

export function isDemoReadOnlyError(error: unknown): boolean {
  return error instanceof Error && error.message === DEMO_READONLY_ERROR;
}

export function assertWritableUser<T extends { id: string; isDemo?: boolean }>(user: T): T {
  if (user.isDemo) throw new Error(DEMO_READONLY_ERROR);
  return user;
}
