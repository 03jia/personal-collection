const RESEND_ENDPOINT = "https://api.resend.com/emails";
const SEND_TIMEOUT_MS = 8000;

export type MailMessage = { to: string; subject: string; text: string };

/** 发信失败时只回传可读文案。服务端仅记录上游状态码。 */
export class MailError extends Error {}

function resendConfig(): { apiKey: string; from: string } | null {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.MAIL_FROM?.trim();
  if (!apiKey || !from) return null;
  return { apiKey, from };
}

/** 配好 Resend 就发送。开发环境未配置时页面提供本机链接，生产环境视为不可用。 */
export function mailEnabled(): boolean {
  return resendConfig() !== null || process.env.NODE_ENV !== "production";
}

/** 邮件是否真的会发出去。只有为 false 时才需要把链接回显到页面上自测。 */
export function mailConfigured(): boolean {
  return resendConfig() !== null;
}

function mailErrorMessage(status: number): string {
  if (status === 401 || status === 403) return "邮件服务鉴权失败，请联系站点主人";
  if (status === 422) return "发件地址未验证，请联系站点主人";
  if (status === 429) return "发信过于频繁，请稍后再试";
  return "邮件发送失败，请稍后重试";
}

export async function sendMail(message: MailMessage): Promise<void> {
  const config = resendConfig();

  if (!config) {
    if (process.env.NODE_ENV === "production") throw new MailError("邮件服务未配置");
    console.log("[mail] 未配置发信渠道，开发邮件未发送");
    return;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);

  try {
    const response = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: {
        authorization: `Bearer ${config.apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from: config.from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      // 上游错误正文可能回显收件人或请求内容。
      await response.body?.cancel().catch(() => {});
      console.error("[mail] resend", { status: response.status });
      throw new MailError(mailErrorMessage(response.status));
    }
  } catch (error) {
    if (error instanceof MailError) throw error;
    throw new MailError("邮件发送失败，请稍后重试");
  } finally {
    clearTimeout(timer);
  }
}
