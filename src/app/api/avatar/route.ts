import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { DEMO_READONLY_MESSAGE, isDemoReadOnlyError } from "@/server/auth/demo";
import { getSessionUser, requireWritableUser } from "@/server/auth/session";
import { getUserAvatar, saveUploadedAvatar } from "@/server/db/user-settings";
import { ACCOUNT_CHANGED } from "@/lib/read-api";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_AVATAR_BYTES = 32 * 1024;
const NO_STORE_HEADERS = { "cache-control": "private, no-store, max-age=0" };

type AvatarMime = "image/webp" | "image/jpeg" | "image/png";

function detectImageMime(buf: Buffer): AvatarMime | null {
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }
  return null;
}

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, code: "UNAUTHENTICATED", message: "登录状态已失效，请重新登录" },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  if (new URL(request.url).searchParams.get("expectedUserId") !== user.id) {
    return NextResponse.json(ACCOUNT_CHANGED, { status: 401, headers: NO_STORE_HEADERS });
  }
  const avatar = await getUserAvatar(user.id);
  if (!avatar) {
    return NextResponse.json(
      { ok: false, message: "未设置本地头像" },
      { status: 404, headers: NO_STORE_HEADERS },
    );
  }

  const bytes = Buffer.from(avatar.data, "base64");
  return new NextResponse(bytes, {
    status: 200,
    headers: {
      "content-type": avatar.mime,
      ...NO_STORE_HEADERS,
      "x-content-type-options": "nosniff",
    },
  });
}

export async function POST(request: Request) {
  let user: Awaited<ReturnType<typeof requireWritableUser>>;
  try {
    user = await requireWritableUser(request.headers.get("X-Expected-User-Id") ?? "");
  } catch (error) {
    if (error instanceof Error && error.message === "ACCOUNT_CHANGED") {
      return NextResponse.json(ACCOUNT_CHANGED, { status: 401, headers: NO_STORE_HEADERS });
    }
    if (isDemoReadOnlyError(error)) {
      return NextResponse.json(
        { ok: false, code: "DEMO_READ_ONLY", message: DEMO_READONLY_MESSAGE },
        { status: 403, headers: NO_STORE_HEADERS },
      );
    }
    return NextResponse.json(
      { ok: false, code: "UNAUTHENTICATED", message: "登录状态已失效，请重新登录" },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  // 在解析 multipart 之前拦下明显超限的请求，留出文件名与分隔符开销。
  if (Number(request.headers.get("content-length")) > MAX_AVATAR_BYTES + 8192) {
    return NextResponse.json(
      { ok: false, message: "头像文件不能超过 32 KB" },
      { status: 413, headers: NO_STORE_HEADERS },
    );
  }
  const formData = await request.formData().catch(() => null);
  const file = formData?.get("file");
  if (!(file instanceof Blob) || file.size <= 0) {
    return NextResponse.json(
      { ok: false, message: "请选择头像图片" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }
  if (file.size > MAX_AVATAR_BYTES) {
    return NextResponse.json(
      { ok: false, message: "头像文件不能超过 32 KB" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const buf = Buffer.from(await file.arrayBuffer());
  if (buf.length <= 0 || buf.length > MAX_AVATAR_BYTES) {
    return NextResponse.json(
      { ok: false, message: "头像文件不能超过 32 KB" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const mime = detectImageMime(buf);
  if (!mime) {
    return NextResponse.json(
      { ok: false, message: "仅支持 PNG、JPEG 或 WebP 格式图片" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const hash = createHash("sha256").update(buf).digest("hex").slice(0, 12);
  const avatarUrl = `/api/avatar?v=${hash}`;

  await saveUploadedAvatar(user.id, {
    data: buf.toString("base64"),
    mime,
    avatarUrl,
  });

  revalidatePath("/sites");
  revalidatePath("/ai/skills");
  revalidatePath("/ai/prompts");
  revalidatePath("/memos");
  revalidatePath("/me");

  return NextResponse.json(
    { ok: true, avatarUrl },
    { status: 200, headers: NO_STORE_HEADERS },
  );
}
