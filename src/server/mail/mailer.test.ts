import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MailError, mailEnabled, sendMail } from "./mailer";

const message = { to: "user@example.com", subject: "验证你的邮箱", text: "https://example.com/verify?token=abc" };

describe("sendMail", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("posts the message to Resend when both variables are set", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("MAIL_FROM", "收藏夹 <noreply@mail.example.com>");
    const fetchMock = vi.fn<typeof fetch>(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    expect(mailEnabled()).toBe(true);
    await sendMail(message);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init?.headers).toMatchObject({ authorization: "Bearer re_test" });
    expect(JSON.parse(String(init?.body))).toEqual({
      from: "收藏夹 <noreply@mail.example.com>",
      to: ["user@example.com"],
      subject: message.subject,
      text: message.text,
    });
  });

  it("turns an unverified sender into a readable error", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("MAIL_FROM", "noreply@mail.example.com");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response('{"message":"domain not verified"}', { status: 422 })),
    );

    await expect(sendMail(message)).rejects.toThrow(MailError);
    await expect(sendMail(message)).rejects.toThrow("发件地址未验证");
  });

  it("treats a network failure as a send failure", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("MAIL_FROM", "noreply@mail.example.com");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    );

    await expect(sendMail(message)).rejects.toThrow("邮件发送失败，请稍后重试");
  });

  it("logs the mail in development instead of sending", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    expect(mailEnabled()).toBe(true);
    await sendMail(message);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining("user@example.com"));
  });

  it("is disabled in production without mail configuration", async () => {
    vi.stubEnv("NODE_ENV", "production");

    expect(mailEnabled()).toBe(false);
    await expect(sendMail(message)).rejects.toThrow("邮件服务未配置");
  });
});
