import Link from "next/link";
import { AuthShell } from "@/features/auth/components/auth-shell";
import { ResendVerificationForm } from "@/features/auth/components/resend-verification-form";
import { verifyEmailAction } from "@/features/auth/actions";
import { safeNextPath } from "@/features/auth/next-path";

export const metadata = { title: "验证邮箱" };
export const dynamic = "force-dynamic";

export default async function VerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[]; state?: string | string[]; next?: string | string[] }>;
}) {
  const params = await searchParams;
  const token = typeof params.token === "string" ? params.token : "";
  const invalid = params.state === "invalid";
  const next = safeNextPath(params.next);

  if (token) {
    return (
      <AuthShell
        label="验证邮箱"
        title="确认这是你的邮箱"
        hint="点下面的按钮完成验证，验证后直接登录。链接 24 小时内有效，且只能使用一次。"
      >
        <form action={verifyEmailAction}>
          <input type="hidden" name="token" value={token} />
          {next && <input type="hidden" name="next" value={next} />}
          <button type="submit" className="btn btn-primary h-11 w-full">
            验证并登录
          </button>
        </form>
        <p className="mt-6 text-[11.5px] leading-relaxed text-muted">
          需要多点一次是故意的：邮件安全扫描会预取链接，自动验证会把链接提前用掉。
        </p>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      label="验证邮箱"
      title={invalid ? "链接无效或已过期" : "需要验证邮箱"}
      hint={
        invalid
          ? "验证链接只能使用一次，有效期 24 小时。填邮箱重新发一封即可。"
          : "未验证的账号不能登录。填注册时用的邮箱，重新发送验证邮件。"
      }
    >
      <ResendVerificationForm />
      <p className="mt-9 border-t border-border pt-5 text-[12.5px] text-muted">
        已验证？
        <Link
          href="/login"
          className="ml-1 text-ink underline decoration-border underline-offset-4 hover:decoration-ink"
        >
          返回登录
        </Link>
      </p>
    </AuthShell>
  );
}
