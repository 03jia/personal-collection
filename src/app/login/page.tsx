import { redirect } from "next/navigation";
import { Brand } from "@/components/brand";
import { getDemoUserEmail } from "@/server/auth/demo";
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
  const demoEnabled = Boolean(getDemoUserEmail());

  return (
    <main className="login-shell">
      <section className="login-auth-col">
        <header className="login-brand-bar">
          <Brand href={null} subtitle="PRIVATE LIBRARY" className="enter" />
        </header>

        <div className="login-auth-stage">
          <div className="enter enter-1 w-full max-w-[25rem]">
            <AuthForm next={next} notice={notice} demoEnabled={demoEnabled} />
          </div>
        </div>
      </section>

      <aside className="login-desk-wrap" aria-hidden="true">
        <div className="login-desk-frame enter enter-2">
          <div className="login-desk-head">
            <span className="login-desk-label">PRIVATE DESK</span>
            <span className="login-desk-dots">
              <span data-kind="site" />
              <span data-kind="skill" />
              <span data-kind="memo" />
            </span>
          </div>

          <div className="login-collage">
            <article className="desk-card desk-card-folder">
              <span className="desk-folder-tab" />
              <p className="desk-card-kicker">文件夹</p>
              <h2 className="desk-card-title">阅读与灵感</h2>
              <p className="desk-card-meta">12 项收藏</p>
            </article>

            <article className="desk-card desk-card-site">
              <div className="desk-site-head">
                <span className="desk-dot" data-kind="site" />
                <span className="desk-card-host">essays.archive.org</span>
              </div>
              <h2 className="desk-card-title">数字花园与长期笔记法</h2>
              <div className="desk-tags">
                <span className="desk-tag">深度阅读</span>
                <span className="desk-tag">方法论</span>
              </div>
            </article>

            <article className="desk-card desk-card-prompt">
              <div className="desk-site-head">
                <span className="desk-dot" data-kind="skill" />
                <span className="desk-card-kicker">AI PROMPT</span>
              </div>
              <h2 className="desk-card-title">长文提炼与结构化总结</h2>
              <p className="desk-prompt-excerpt">
                提炼核心观点与 3 条可执行结论，保留原文关键论据，保持克制客观的表达语气。
              </p>
            </article>

            <article className="desk-card desk-card-memo">
              <div className="desk-site-head">
                <span className="desk-dot" data-kind="memo" />
                <span className="desk-card-kicker">随记</span>
              </div>
              <ul className="desk-memo-list">
                <li className="is-done">
                  <span className="desk-check" />
                  <span>整理本月书单与摘录</span>
                </li>
                <li>
                  <span className="desk-check" />
                  <span>复盘上周阅读笔记</span>
                </li>
                <li>
                  <span className="desk-check" />
                  <span>归档常用写作提示词</span>
                </li>
              </ul>
            </article>
          </div>

          <footer className="login-desk-foot">
            <p className="login-desk-quote">
              把值得留存的网页、提示词与灵光一现，
              <br />
              收进同一张安静的书桌。
            </p>
            <p className="login-desk-sub">
              每个账号独立加密隔离 · 桌面与手机端一致体验
            </p>
          </footer>
        </div>
      </aside>
    </main>
  );
}
