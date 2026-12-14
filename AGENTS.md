# AGENTS.md

本文件是本仓库的唯一项目级开发约定（供 Codex、Antigravity / Gemini 等共同遵循）。沟通风格、简单优先、外科手术式修改与通用安全/Git 红线遵循用户全局 `AGENTS.md`，此处只写本项目专属规则；冲突时以本文件为准。

## 1. 项目概览与按需文档（渐进式披露）

Next.js App Router + Supabase Postgres（Drizzle）私人收藏夹，部署在 Vercel；包含“网站”“Skills”两类收藏与独立“随记（memos）”，自建邮箱密码认证，每用户严格隔离。**不要一次通读全部文档，改动哪个领域再读对应文档，行为变化时同步更新：**

| 改动领域 | 先读（并按需同步更新） |
| --- | --- |
| 启动命令、依赖版本、环境变量、部署限制 | `README.md` |
| 产品范围、功能规则、验收标准 | `docs/PRD.md` |
| 架构、认证、SSRF 抓取、配额、AI、连接池、新增分类 | `docs/architecture.md` |
| 表结构、约束、索引、迁移脚本 | `docs/database.md` |
| 只读 `GET /api/*` 接口与 Server Actions 签名/错误 | `docs/api.md` |
| 布局、视觉 token、组件、交互与文案规范 | `docs/design.md` |
| 任务计划模板与命名规则 | `docs/plans/README.md` |
| 优化模块认领与状态表（仅做 `opt-*` 任务时读） | `docs/optimization/README.md` |

正式文档只描述当前实现；发现文档与代码不一致时，以代码为准并修正文档。

## 2. 技术栈与硬约束

- **运行时与连接池**：页面、API Route、Server Actions 与 DB 均跑在 **Node runtime**（禁 Edge）；`pg` 连接池上限 `max: 5`，首屏并行查询不超过 5 条。
- **读写分离**：客户端交互读取走 `GET /api/{collection,sites,skills,memos,settings}`（统一经 `src/lib/read-api.ts`）；写操作、认证、连接测试与 AI 生成走 Server Actions。
- **数据隔离**：不使用 Supabase Auth、Supabase JS 客户端或 RLS；隔离完全由应用层 `userId`（及 `kind`）条件保证。
- **依赖克制**：Tailwind CSS v4；未经用户明确同意，不引入新的 UI 组件库、状态管理库或 ORM。

## 3. 代码边界与依赖方向

```text
src/app/          路由、根布局与 GET /api/* Route Handlers
src/features/     按业务垂直切分：auth、collection、sites、skills、memos、settings、export
src/server/       ai、auth、mail、db（Drizzle schema 与查询，不对外暴露）
src/lib/          分类定义、read-api、URL 归一化、私有地址判断与通用工具
src/components/   跨功能共享基础组件（modal、icons、use-hotkey 等）
scripts/ drizzle/ 迁移/维护脚本与 SQL 迁移文件
```

- **单向依赖**：`app → features → server / lib`；`server` 禁止依赖 `app` 或客户端组件；客户端组件禁止导入 `server/db` 运行时代码（仅允许 `import type`）。
- **逻辑收口**：SQL 集中在 `src/server/db`，认证集中在 `src/server/auth`，不在页面或 Action 内散落拼装。

## 4. 安全红线

- **用户与分类隔离**：所有收藏、文件夹、标签、随记读写必须带当前 `userId`；更新/删除同时校验 `(id, userId)`；收藏与文件夹查询必须带 `kind`。
- **鉴权与缓存**：受保护的 Server Actions 与 `GET /api/*` 必须调用 `requireUser()`（Action 经 `src/features/collection/action-guard.ts` 的 `guard()` 统一转错；只读 `GET` 校验 `expectedUserId` 并返回 `Cache-Control: private, no-store`）；服务端页面取数调用 `requirePageUser()`。
- **输入、抓取与配额**：入参必须经 `zod` 校验，URL 经 `normalizeUrl`；外部抓取复用现有 SSRF 校验（仅 `http/https`、逐跳防私有地址、限超时与体积）及每用户抓取配额；AI 入口共用每用户生成配额。
- **密钥与 AI 上游**：用户 DeepSeek API Key 加密存库，绝不明文回传或打日志；AI 仅调用固定上游 `https://api.deepseek.com`。

## 5. UI 护栏（完整规范见 `docs/design.md`）

- 改界面前先读 `docs/design.md`（当前布局为顶部类型导航 + 悬浮/级联浮层 + 底部 Dock + 网站首页文件夹墙，已无侧栏）。
- 图标只用 `src/components/icons.tsx`；样式先检索 `src/app/styles/` 复用已有 token 与类名，不写魔法数值。
- 弹窗/抽屉/菜单统一用 `src/components/modal.tsx` 或 `useDialogLayer`（禁止组件内自写 `Escape` 监听）；全局快捷键用 `src/components/use-hotkey.ts` 的 `useHotkey()`；删除操作必须经 `Confirm` 二次确认。
- 客户端操作失败提示统一用 `src/lib/action-feedback.ts` 的 `notifyFailure()`（登录/注册表单的原位报错保持原位）；图标按钮须带 `aria-label` 且键盘可达。

## 6. 验证标准

自动化测试使用 Vitest + jsdom + Testing Library（同目录 `*.test.tsx`）。GitHub Actions（`.github/workflows/ci.yml`）仅作兜底，提交前须本地实跑并如实汇报（不要声称跑过未执行的检查）：

| 改动类型 | 至少执行 |
| --- | --- |
| 文档、文案、样式小改 | `npm run check` |
| TS / React / `GET /api/*` / Server Action / DB | `npm run check` + `npm test` |
| 路由 / Schema / Next 配置 / 部署相关 | `npm run check` + `npm test` + `npm run build` |
| UI 布局交互 / 认证 / SSRF / AI / 迁移 | 上述命令 + 对应手工核验（UI 查 390 / 1024 / 1440 浅色与深色及键盘走查；安全与迁移在非生产库实测） |

## 7. AI 协同工作流与 Git 规范

本仓库采用 **“规划 → 执行 → 审查”** 多工具接力模式，判断自己目前是属于哪个软件中，执行对应的任务即可：

1. **规划（Gemini 桌面端 / Antigravity）**：先读相关代码与文档，把目标、精确改动文件、边界与验收命令写入 `docs/plans/plan-*.md`（模板见 `docs/plans/README.md`）；规划阶段不直接改业务代码。
2. **执行（Codex）**：新开干净对话，**只读指定计划书与其中列出的文件**（避免全仓扫描浪费额度），逐项实现并跑完对应验证，**不自动 `git commit`**。
3. **审查与收尾（Gemini 桌面端 / Antigravity）**：通过 `git status` 与 `git diff` 对照计划书逐项验收，做浏览器视觉/交互回归；小问题可直接修，大偏差退回修改；确认无误后再提交。

Git 与完成底线：
- **开工检查**：先跑 `git status` 和 `git branch --show-current`；存在无关未提交改动时绝不暂存、覆盖或还原，在计划书与汇报中注明。
- **分支与共享文件**：按任务建分支（`<type>/<简述>` 或 `<type>/opt-<编号>-<简述>`）；高冲突共享文件（`src/app/styles/`、`src/components/modal.tsx`、`src/server/db/schema.ts`、`AGENTS.md`）同一时间只允许一个任务分支修改；做 `opt-*` 任务时按 `docs/optimization/README.md` 登记状态。
- **提交与收尾**：提交前检查 `git diff`，按文件暂存（禁用 `git add .`），提交信息用 Conventional Commits，PR 按 `.github/pull_request_template.md` 填写；绝不提交 `.env.local`、密钥或构建产物；完成后勾选计划清单并同步受影响文档。
