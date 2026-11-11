import { redirect } from "next/navigation";
import { getSessionUser } from "@/server/auth/session";
import { AuthForm } from "@/features/auth/components/auth-form";

export const metadata = { title: "登录" };
export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await getSessionUser()) redirect("/");

  return (
    <main className="relative flex min-h-screen flex-col lg:flex-row">
      <section className="relative flex flex-1 flex-col justify-between overflow-hidden px-6 py-8 sm:px-10 lg:px-16 lg:py-12">
        <div className="enter flex items-center gap-2.5">
          <span className="grid size-7 place-items-center rounded-[7px] bg-ink text-[13px] font-semibold text-bg">
            收
          </span>
          <span className="text-[13px] tracking-wide text-muted">个人收藏夹</span>
        </div>

        <div className="enter enter-1 max-w-[34rem] py-16 lg:py-0">
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted">
            Private bookmark library
          </p>
          <h1 className="mt-5 text-[clamp(2.1rem,5.2vw,3.6rem)] font-semibold leading-[1.06] tracking-[-0.03em]">
            值得回看的网页，
            <br />
            只留给自己。
          </h1>
          <p className="mt-6 max-w-[26rem] text-[15px] leading-[1.75] text-muted">
            文件夹、标签、搜索与归档。每个账号的数据彼此隔离，未登录无法访问任何一条收藏。
          </p>
        </div>

        <div className="enter enter-2 hidden items-end gap-10 border-t border-border pt-6 lg:flex">
          {[
            { value: "4", label: "层文件夹" },
            { value: "8", label: "个标签 / 条" },
            { value: "∞", label: "条收藏" },
          ].map((item) => (
            <div key={item.label}>
              <div className="text-2xl font-medium tracking-tight">{item.value}</div>
              <div className="mt-1 font-mono text-[10.5px] uppercase tracking-[0.14em] text-muted">
                {item.label}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="relative flex w-full items-center border-t border-border bg-surface px-6 py-14 sm:px-10 lg:w-[min(34rem,42vw)] lg:border-l lg:border-t-0 lg:px-12">
        <div className="enter enter-2 w-full">
          <AuthForm />
        </div>
      </section>
    </main>
  );
}
