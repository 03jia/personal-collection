import type { Failure } from "@/features/collection/action-guard";

// 查询词、导入地址不进入 URL 或访问日志。自定义头也可防止普通链接触发外部抓取。
const INPUT_HEADER = "X-Collection-Query";
export const READ_INPUT_MAX_LENGTH = 7168;
export const SESSION_EXPIRED_EVENT = "pc:read-session-expired";
export const ACCOUNT_CHANGED = {
  ok: false, code: "UNAUTHENTICATED", message: "账号已切换，请刷新页面后重试",
} as const;

export async function readApi<T>(path: string, input: unknown): Promise<T | Failure> {
  try {
    const json = JSON.stringify(input);
    const encoded = encodeURIComponent(json);
    const header = encoded.length <= READ_INPUT_MAX_LENGTH || encoded.length <= json.length * 1.34
      ? encoded
      : "b64:" + btoa(Array.from(new TextEncoder().encode(json), (byte) => String.fromCharCode(byte)).join(""));
    const response = await fetch(path, {
      method: "GET",
      cache: "no-store",
      headers: { [INPUT_HEADER]: header },
    });
    const result = await response.json();
    if (result?.ok === false && typeof result.message === "string") {
      if (result.code === "UNAUTHENTICATED" && input && typeof input === "object" && "expectedUserId" in input) {
        window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT, { detail: input.expectedUserId }));
      }
      return result;
    }
    if (response.ok && result?.ok === true) return result;
  } catch {
    // 网络中断或网关返回的非 JSON 页面不暴露给用户。
  }
  return { ok: false, code: "UNKNOWN", message: "加载失败，请检查网络后重试" };
}

export function readInput(request: Request): unknown {
  const raw = request.headers.get(INPUT_HEADER);
  if (!raw) return null;
  try {
    return JSON.parse(raw.startsWith("b64:")
      ? new TextDecoder().decode(Uint8Array.from(atob(raw.slice(4)), (ch) => ch.charCodeAt(0)))
      : decodeURIComponent(raw));
  } catch {
    return null;
  }
}

export function readResponse<T extends { ok: boolean; code?: string }>(result: T): Response {
  return Response.json(result, {
    status: result.ok ? 200 : result.code === "UNAUTHENTICATED" ? 401 : 400,
    headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
