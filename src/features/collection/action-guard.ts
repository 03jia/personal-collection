import { DEMO_READONLY_MESSAGE, isDemoReadOnlyError } from "@/server/auth/demo";
import { ACCOUNT_CHANGED } from "@/lib/read-api";

export type FailureCode = "UNAUTHENTICATED" | "DEMO_READ_ONLY" | "FOLDER_NAME_TAKEN" | "UNKNOWN";

export type Failure = { ok: false; message: string; code?: FailureCode };

type Options = {
  scope: string;
  fallbackMessage?: string;
  mapError?: (error: unknown) => string | null;
};

export function isFolderNameTaken(error: unknown): boolean {
  // Drizzle 包装 pg 异常，唯一索引名可能只在 cause.constraint 中。
  const cause = error instanceof Error ? error.cause : null;
  if (cause && typeof cause === "object" && "code" in cause && cause.code === "23505" && "constraint" in cause) {
    return cause.constraint === "folders_user_kind_parent_name_unique" || cause.constraint === "folders_user_root_name_unique";
  }
  return (
    error instanceof Error &&
    (error.message.includes("folders_user_kind_parent_name_unique") ||
      error.message.includes("folders_user_root_name_unique") ||
      error.message === "FOLDER_NAME_TAKEN")
  );
}

export async function guard<T>(run: () => Promise<T>, options: Options): Promise<T | Failure> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof Error && error.message === "ACCOUNT_CHANGED") return ACCOUNT_CHANGED;
    if (error instanceof Error && error.message === "UNAUTHENTICATED") {
      return { ok: false, code: "UNAUTHENTICATED", message: "登录状态已失效，请重新登录" };
    }
    if (isDemoReadOnlyError(error)) {
      return { ok: false, code: "DEMO_READ_ONLY", message: DEMO_READONLY_MESSAGE };
    }
    if (isFolderNameTaken(error)) {
      return { ok: false, code: "FOLDER_NAME_TAKEN", message: "已存在同名文件夹" };
    }
    const mapped = options.mapError?.(error);
    if (typeof mapped === "string") {
      return { ok: false, message: mapped };
    }
    console.error(`[${options.scope}]`, { code: "UNKNOWN" });
    return {
      ok: false,
      code: "UNKNOWN",
      message: options.fallbackMessage ?? "操作失败，请稍后重试",
    };
  }
}
