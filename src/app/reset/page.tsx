import Link from "next/link";
import { AuthShell } from "@/features/auth/components/auth-shell";
import { ResetForm } from "@/features/auth/components/reset-form";

export const metadata = { title: "设置新密码" };
export const dynamic = "force-dynamic";

export default async function ResetPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const params = await searchParams;
  const token = typeof params.token === "string" ? params.token : "";

  if (!token) {
    return (
      <AuthShell
        label="设置新密码"
        title="链接不完整"
        hint="请从重置邮件里的链接打开；链接 1 小时内有效，只能使用一次。"
      >
        <Link href="/forgot" className="btn btn-primary h-11 w-full">
          重新申请重置
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      label="找回密码"
      title="设置新密码"
      hint="新密码至少 10 位。保存后该账号在所有设备上退出登录。"
    >
      <ResetForm token={token} />
    </AuthShell>
  );
}
