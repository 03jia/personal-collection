import { NextResponse } from "next/server";
import { safeNextPath } from "@/features/auth/next-path";
import { DEMO_SESSION_DAYS, getDemoUserEmail } from "@/server/auth/demo";
import { clientIp, consumeRateLimit, rateLimitMessage } from "@/server/auth/rate-limit";
import { createSession, getSessionUser } from "@/server/auth/session";
import { findUserByEmail } from "@/server/db/users";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const DEMO_ENTER_IP_LIMIT = 30;
const DEMO_ENTER_WINDOW_SECONDS = 600;
const NO_STORE_HEADERS = { "cache-control": "private, no-store, max-age=0" };

function redirectNoStore(request: Request, path: string): NextResponse {
  const response = NextResponse.redirect(new URL(path, request.url));
  response.headers.set("cache-control", "private, no-store, max-age=0");
  return response;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const next = safeNextPath(url.searchParams.get("next")) ?? "/sites";

  const current = await getSessionUser();
  if (current) return redirectNoStore(request, next);

  const demoEmail = getDemoUserEmail();
  if (!demoEmail) return redirectNoStore(request, "/login");

  const ipLimit = await consumeRateLimit({
    bucket: "demo-enter-ip",
    key: await clientIp(),
    limit: DEMO_ENTER_IP_LIMIT,
    windowSeconds: DEMO_ENTER_WINDOW_SECONDS,
  });
  if (!ipLimit.ok) {
    return NextResponse.json(
      { error: rateLimitMessage(ipLimit.retryAfterSeconds) },
      { status: 429, headers: NO_STORE_HEADERS },
    );
  }

  const demoUser = await findUserByEmail(demoEmail);
  if (!demoUser || !demoUser.emailVerifiedAt) {
    return redirectNoStore(request, "/login");
  }

  await createSession(demoUser.id, { days: DEMO_SESSION_DAYS });
  return redirectNoStore(request, next);
}
