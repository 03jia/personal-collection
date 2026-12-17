import { z } from "zod";
import { guard } from "@/features/collection/action-guard";
import { readInput, readResponse } from "@/lib/read-api";
import { requireUser } from "@/server/auth/session";
import { getAiSettings } from "@/server/db/user-settings";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const result = await guard(async () => {
    const user = await requireUser();
    const input = z.object({ expectedUserId: z.string().uuid() }).safeParse(readInput(request));
    if (!input.success || user.id !== input.data.expectedUserId) {
      return { ok: false as const, code: "UNAUTHENTICATED" as const, message: "账号已切换，请刷新页面后重试" };
    }
    if (user.isDemo) {
      return { ok: true as const, value: { accounts: [], activeId: null, prompt: null } };
    }
    return { ok: true as const, value: await getAiSettings(user.id) };
  }, { scope: "settings.read", fallbackMessage: "AI 设置读取失败，请稍后重试" });
  return readResponse(result);
}
