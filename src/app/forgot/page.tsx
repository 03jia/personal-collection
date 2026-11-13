import { AuthShell } from "@/features/auth/components/auth-shell";
import { ForgotForm } from "@/features/auth/components/forgot-form";

export const metadata = { title: "找回密码" };
export const dynamic = "force-dynamic";

export default function ForgotPage() {
  return (
    <AuthShell
      label="找回密码"
      title="重置密码"
      hint="填注册时用的邮箱，我们会发一封重置邮件。链接 1 小时内有效，只能使用一次。"
    >
      <ForgotForm />
    </AuthShell>
  );
}
