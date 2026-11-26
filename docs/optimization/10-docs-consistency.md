# 10 文档一致性修正

- 优先级：P1 · 类型：文档 · 规模：小
- 依赖：无
- 状态：部分完成（见各条“状态”）

## 1. 背景

2026-11-26 审阅发现以下文档与代码不一致。按 `AGENTS.md` §1，“以代码为准修正文档”。

## 2. 问题清单

| # | 位置 | 问题 | 代码事实 | 修正方式 | 状态 |
| --- | --- | --- | --- | --- | --- |
| 1 | `AGENTS.md` §4 代码地图 | `src/server/mail/` 写“目前只有开发模式日志实现” | `src/server/mail/mailer.ts` 已实现 Resend HTTP API，开发环境回退日志 | 改为“发信入口：生产用 Resend，开发环境打印日志” | 本次已修正 |
| 2 | `AGENTS.md` §4 | `src/components/` 写“跨功能共享图标” | 还包含 `modal`、`confirm`、`topbar`、`brand`、`password-field`、`collection-skeleton` | 改为“跨功能共享的基础组件与图标” | 本次已修正 |
| 3 | `AGENTS.md` §4 | 缺 `src/features/collection/`、`src/features/export/`、`src/app/api/export/` | 三处均存在 | 补充 | 本次已修正 |
| 4 | `docs/PRD.md` §4.2 | “密码自助重置”列为后续计划 | `/forgot`、`/reset` 与邮件发送已实现（F-01） | 删除该行 | 本次已修正 |
| 5 | `docs/design.md` §9 | 只列问题，没有指向可执行的规格 | — | 加一句指向 `docs/optimization/`，并标注每条对应模块 | 本次已修正 |
| 6 | `docs/design.md` §3.4 | 写站点图标取自 `assets/icon-black.svg`、`src/app/icon.svg`、`src/app/apple-icon.png` | 工作区中这些文件处于“已删除未提交”状态，新增了 `public/icon.svg`、`public/favicon.ico`，`src/components/brand.tsx` 有未提交改动 | 已定保留：核实后按最终文件更新 §3.4，图标改动单独提交 | 待执行 |
| 7 | `docs/design.md` §9 | “移动端没有搜索入口” | 需在 390px 实测：`CommandSearch` 在列表上方常驻，可能已满足 | 实测后：已满足则删除该行；不满足则并入 05 新增一节 | 待核实 |
| 8 | `docs/superpowers/specs/2026-11-12-ai-assistant-design.md` | 早期设计稿，与当前 AI 实现可能不一致，且目录名是工具名而不是用途 | — | 已定：`git mv` 到 `docs/archive/2026-11-12-ai-assistant-design.md`，顶部加一行“历史设计稿，不代表当前实现”；删除空的 `docs/superpowers/` 目录（含 `.DS_Store`） | 待执行 |
| 9 | `docs/design.md` §10 | 验收清单大部分未勾选，不清楚是“没做”还是“没验证” | — | 01、03、05 完成后按实际验证结果勾选；未验证的保持不勾 | 随模块推进 |

## 3. 执行者步骤（针对剩余项）

1. 第 6 项（已定保留）：`npm run dev` 后确认浏览器标签页图标正常显示、侧栏品牌图标正常；检查 `src/app/layout.tsx` 的 `metadata` 是否需要 `icons` 指向 `public/icon.svg` / `public/favicon.ico`（Next 只自动识别 `src/app/` 下的约定文件，`public/` 下的 `favicon.ico` 会被浏览器默认请求，但 SVG 图标需要显式声明）。删除 `src/app/apple-icon.png` 后 iOS 主屏图标会消失，在汇报中提醒用户，不自行新增图片。按最终文件改写 §3.4。图标文件与 `brand.tsx` 单独一个提交：`chore: move site icons to public`。
2. 第 7 项：390px 实测，截图附在计划中。
3. 第 8 项：按表中“修正方式”执行（删除空目录属于本项已获授权的操作）。
4. 运行 `npm run check`。

## 4. 防止再次走样

见 `AGENTS.md` 新增的 §12（多执行者协作）：每个 PR 必须在描述中列出“已更新的文档 / 无需更新的理由”（09 的 PR 模板）。
