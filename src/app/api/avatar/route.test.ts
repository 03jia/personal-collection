// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_READONLY_ERROR, DEMO_READONLY_MESSAGE } from "@/server/auth/demo";

const mocks = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
  requireWritableUser: vi.fn(),
  getUserAvatar: vi.fn(),
  saveUploadedAvatar: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/server/auth/session", () => ({
  getSessionUser: mocks.getSessionUser,
  requireWritableUser: mocks.requireWritableUser,
}));
vi.mock("@/server/db/user-settings", () => ({
  getUserAvatar: mocks.getUserAvatar,
  saveUploadedAvatar: mocks.saveUploadedAvatar,
}));

import { GET, POST } from "./route";

const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const WEBP_BYTES = Buffer.from("RIFF\x10\x00\x00\x00WEBPVP8 ", "binary");

function postWithFile(bytes: Buffer, name = "avatar.png", type = "image/png") {
  const form = new FormData();
  form.append("file", new File([new Uint8Array(bytes)], name, { type }));
  return new Request("http://localhost/api/avatar", { method: "POST", body: form, headers: { "X-Expected-User-Id": "u1" } });
}

describe("GET /api/avatar", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns 401 when unauthenticated", async () => {
    mocks.getSessionUser.mockResolvedValue(null);
    const res = await GET(new Request("http://localhost/api/avatar?expectedUserId=u1"));
    expect(res.status).toBe(401);
    expect(mocks.getUserAvatar).not.toHaveBeenCalled();
  });

  it("returns 404 when the user has no uploaded avatar", async () => {
    mocks.getSessionUser.mockResolvedValue({ id: "u1", email: "me@example.com" });
    mocks.getUserAvatar.mockResolvedValue(null);
    const res = await GET(new Request("http://localhost/api/avatar?expectedUserId=u1"));
    expect(res.status).toBe(404);
  });

  it("does not return an avatar to an old tab", async () => {
    mocks.getSessionUser.mockResolvedValue({ id: "u2" });
    const response = await GET(new Request("http://localhost/api/avatar?expectedUserId=u1"));
    expect(response.status).toBe(401);
    expect(mocks.getUserAvatar).not.toHaveBeenCalled();
  });

  it("does not persist session-dependent avatar bytes in the browser cache", async () => {
    mocks.getSessionUser.mockResolvedValue({ id: "u1", email: "me@example.com" });
    mocks.getUserAvatar.mockResolvedValue({
      data: WEBP_BYTES.toString("base64"),
      mime: "image/webp",
    });

    const res = await GET(new Request("http://localhost/api/avatar?expectedUserId=u1"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/webp");
    expect(res.headers.get("cache-control")).toBe("private, no-store, max-age=0");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(Buffer.from(await res.arrayBuffer())).toEqual(WEBP_BYTES);
  });
});

describe("POST /api/avatar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireWritableUser.mockResolvedValue({ id: "u1", email: "me@example.com" });
    mocks.saveUploadedAvatar.mockResolvedValue(undefined);
  });

  it("returns 401 when unauthenticated and 403 for demo accounts", async () => {
    mocks.requireWritableUser.mockRejectedValueOnce(new Error("UNAUTHENTICATED"));
    const unauth = await POST(postWithFile(PNG_BYTES));
    expect(unauth.status).toBe(401);

    mocks.requireWritableUser.mockRejectedValueOnce(new Error(DEMO_READONLY_ERROR));
    const demo = await POST(postWithFile(PNG_BYTES));
    expect(demo.status).toBe(403);
    await expect(demo.json()).resolves.toMatchObject({
      ok: false,
      code: "DEMO_READ_ONLY",
      message: DEMO_READONLY_MESSAGE,
    });
    expect(mocks.saveUploadedAvatar).not.toHaveBeenCalled();
  });

  it("checks the upload owner before reading or saving an image", async () => {
    mocks.requireWritableUser.mockRejectedValueOnce(new Error("ACCOUNT_CHANGED"));
    const request = postWithFile(PNG_BYTES);
    const response = await POST(request);
    expect(mocks.requireWritableUser).toHaveBeenCalledWith("u1");
    expect(request.bodyUsed).toBe(false);
    expect(response.status).toBe(401);
    expect(mocks.saveUploadedAvatar).not.toHaveBeenCalled();
  });

  it("rejects empty files, oversized files, and spoofed non-image magic bytes", async () => {
    const empty = await POST(new Request("http://localhost/api/avatar", { method: "POST", body: new FormData() }));
    expect(empty.status).toBe(400);

    const oversized = await POST(postWithFile(Buffer.concat([PNG_BYTES, Buffer.alloc(32 * 1024)])));
    expect(oversized.status).toBe(400);

    const spoofed = await POST(postWithFile(Buffer.from("<svg onload=alert(1)></svg>"), "fake.png", "image/png"));
    expect(spoofed.status).toBe(400);
    expect(mocks.saveUploadedAvatar).not.toHaveBeenCalled();
  });

  it.each([
    ["image/webp", WEBP_BYTES],
    ["image/jpeg", JPEG_BYTES],
    ["image/png", PNG_BYTES],
  ] as const)("saves valid %s bytes with versioned avatarUrl and revalidates pages", async (mime, bytes) => {
    const res = await POST(postWithFile(bytes));
    expect(res.status).toBe(200);
    const data = (await res.json()) as { ok: true; avatarUrl: string };
    expect(data.ok).toBe(true);
    expect(data.avatarUrl).toMatch(/^\/api\/avatar\?v=[a-f0-9]{12}$/);

    expect(mocks.saveUploadedAvatar).toHaveBeenCalledWith("u1", {
      data: bytes.toString("base64"),
      mime,
      avatarUrl: data.avatarUrl,
    });
    for (const path of ["/sites", "/ai/skills", "/ai/prompts", "/memos", "/me"]) {
      expect(mocks.revalidatePath).toHaveBeenCalledWith(path);
    }
  });
});
