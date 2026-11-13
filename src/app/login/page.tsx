import { redirect } from "next/navigation";
import { Brand } from "@/components/brand";
import { getSessionUser } from "@/server/auth/session";
import { AuthForm } from "@/features/auth/components/auth-form";
import { safeNextPath } from "@/features/auth/next-path";

export const metadata = { title: "登录" };
export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[]; reset?: string | string[] }>;
}) {
  const params = await searchParams;
  const next = safeNextPath(params.next);
  const notice = params.reset === "1" ? "密码已重置，请用新密码登录。" : null;
  if (await getSessionUser()) redirect(next ?? "/sites");

  return (
    <main className="login-shell">
      <section className="login-aside">
        <Brand
          href={null}
          subtitle="PRIVATE LIBRARY"
          className="enter relative z-10"
        />

        <div className="enter enter-1 relative z-10 max-w-[38rem] py-14 lg:py-0">
          <p className="section-label">Private bookmark library</p>
          <h1 className="login-title mt-6">
            值得回看的网页，
            <br />
            <em>只留给自己。</em>
          </h1>
          <p className="login-copy">
            文件夹、标签与搜索。每个账号的数据彼此隔离，未登录无法访问任何一条收藏。
          </p>
        </div>

        <div className="enter enter-2 relative z-10 hidden flex-wrap items-end gap-x-12 gap-y-5 border-t border-border pt-7 lg:flex">
          {[
            { value: "4", label: "层文件夹" },
            { value: "8", label: "个标签 / 条" },
            { value: "∞", label: "条收藏" },
          ].map((item) => (
            <div key={item.label} className="login-stat">
              <strong>{item.value}</strong>
              <span>{item.label}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="login-panel">
        <div className="enter enter-2 mx-auto w-full max-w-[24rem]">
          <AuthForm next={next} notice={notice} />
        </div>
      </section>
    </main>
  );
}
