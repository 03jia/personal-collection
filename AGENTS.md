# AGENTS.md

本文件是本仓库的开发约定。修改代码、文档或部署配置前先阅读；更深层目录中的 `AGENTS.md` 若有补充，以其为准。

## 1. 项目与文档

这是一个部署在 Vercel 的私人收藏夹网站：Next.js App Router、Supabase Postgres、自建邮箱密码认证。收藏分为“网站”和“Skills”两个分类，每个用户只能访问自己的数据。

| 文档 | 内容 |
| --- | --- |
| `README.md` | 项目入口、本地运行、环境变量、部署与已知限制 |
| `docs/PRD.md` | 产品范围、功能规则、验收标准与路线图 |
| `docs/architecture.md` | 架构、技术选型、认证、抓取、数据库连接与决策 |
| `docs/database.md` | 表结构、约束、索引、迁移与维护 |
| `docs/api.md` | Server Actions 的签名、鉴权、输入输出与错误 |
| `docs/design.md` | 信息架构、布局、视觉 token、交互与可访问性 |
| `docs/plans/` | 每个任务的计划清单；模板与命名见 `docs/plans/README.md` |
| `docs/optimization/` | 待实施的优化规格（目标状态，不是当前实现）；总览与执行顺序见其 `README.md` |

`README.md` 与 `docs/*.md` 正式文档描述当前实现，不描述愿望；愿望写进 `docs/optimization/` 或 `docs/PRD.md` §4.2。改变行为时同步更新对应文档；发现文档与代码不一致时，以代码为准并修正文档。

## 2. 技术栈与运行约束

- Next.js `15.5.29` App Router、React `19.1.0`、TypeScript strict。
- Tailwind CSS v4；样式 token 以 `src/app/styles/tokens.css` 和 `docs/design.md` 为准。
- Drizzle ORM `0.44.7` + `pg`；数据库为 Supabase Postgres。
- 输入校验使用 zod；抓取使用原生 `fetch` + cheerio。
- 页面、Server Actions 与数据库访问均运行在 Node runtime，不使用 Edge runtime。
- 不使用 Supabase Auth、Supabase JS 客户端或 RLS 作为隔离手段；隔离由应用层 `userId` 条件保证。
- 不引入新的 UI 组件库、状态管理库或 ORM，除非用户明确要求且说明理由。

## 3. 基本原则

1. **简单优先**：解决问题所需的最少代码，不做投机性抽象、配置项或错误处理。
2. **外科手术式修改**：只改与任务直接相关的代码，不顺手重构、格式化或删除无关代码。
3. **先读后写**：修改前阅读相关页面、Action、数据访问与文档，匹配现有风格。
4. **不编造**：不确定的 API、字段、命令或线上状态要明确说明，不猜测。
5. **验证闭环**：先明确“怎样算完成”，再实现，再运行与改动范围匹配的检查。

### 3.1 先计划、后实现、逐项勾选

任何新增功能、行为修改、重构或跨文件修复开始前，必须先写计划清单，再按清单一步步实现：

1. 在 `docs/plans/` 新建 `plan-YYYY-MM-DD-HHmm.md`（模板见 `docs/plans/README.md`）；同一任务的后续修改沿用原文件，不重复新建。
2. 计划至少包含：目标、范围与非目标、验收标准、任务清单（Markdown 复选框）、验证方式、风险或待确认项。
3. 清单按可独立验证的步骤拆分，每项以动词开头，避免“优化一下”这类无法验收的描述。
4. 实现过程中每完成一项，立即把 `- [ ]` 改为 `- [x]`；未运行验证的项不得勾选。
5. 任务结束时清单必须全部勾选；确需保留的未完成项要写明原因和下一步，不能删除或谎报。
6. 计划发生变化时直接更新原计划文件，并在任务清单中体现增减。
7. 计划文件随对应实现一起提交；纯文档任务同样遵守本流程。

## 4. 代码地图与依赖方向

```text
src/app/                    路由、根布局；/login、/forgot、/reset、/verify、/save、/sites、/skills
src/app/styles/             按段落拆分的全局样式：tokens（token 与主题）、base（基础元素、动画）、layout（外壳、顶栏、侧栏）、controls（按钮、表单控件、提示）、collection（文件夹带、卡片、列表）、overlays（弹窗、抽屉）、skills、auth
src/app/api/export/         数据导出下载路由（JSON / 浏览器书签 HTML）
src/features/auth/          注册、登录、退出、页面鉴权
src/features/collection/    两个分类共用的列表查询 Actions（分页、计数、全选 ID）、文件夹树纯函数与共享组件；components/ 含侧栏、外壳、文件夹、标签、搜索组件与列表 hooks
src/features/sites/         网站收藏/文件夹 Server Actions、抓取、书签导入与网站专属组件
src/features/skills/        Skills 搜索、详情抓取、保存/刷新 Actions 与组件
src/features/settings/      个人资料、AI 设置与生成备注的 Server Actions 与组件
src/features/export/        导出数据的序列化
src/server/ai/              DeepSeek 调用、Prompt 构建、API Key 加解密
src/server/auth/            scrypt 密码哈希、Session、一次性 token、限流
src/server/mail/            发信入口：生产用 Resend HTTP API，开发环境打印日志
src/server/db/              Drizzle schema、连接池与数据访问：bookmarks.ts（收藏）、bookmark-import.ts（批量导入）、folders.ts（文件夹）、tags.ts（标签）、stats.ts（统计）
src/lib/                    分类定义、URL 归一化、私有地址判断、格式化与通用工具
src/components/             跨功能共享的基础组件（Modal、Confirm、Topbar、密码框、骨架屏）与图标
scripts/                    迁移与用户维护脚本
drizzle/                    SQL 迁移与 Drizzle 元数据
```

依赖方向：

- `app` → `features` → `server` / `lib`。
- `server` 不依赖 `app` 或客户端组件。
- 客户端组件不直接导入数据库代码或密钥。
- 数据访问集中在 `src/server/db`，页面与 Action 不拼装 SQL。
- 认证逻辑集中在 `src/server/auth`，不在页面内重复实现。

## 5. 安全规则

- 所有收藏、文件夹、标签查询与写入必须带当前用户的 `userId`；更新和删除同时使用 `(id, userId)`。
- 收藏与文件夹查询必须同时带 `kind`；文件夹父级、标签、统计与去重都按 `(userId, kind)` 隔离。
- 新增受保护的 Server Action 必须先调用 `requireUser()`，并通过 `guard()`（`src/features/collection/action-guard.ts`）统一转换异常。
- 页面取数前调用 `requirePageUser()`；未登录跳转 `/login`。
- 不信任客户端输入：所有 Action 入参用 zod 校验，URL 必须经过 `normalizeUrl`。
- 抓取 URL 必须经过现有 SSRF 校验：仅 `http/https`、限制超时与响应体、重定向逐跳校验、拒绝私有地址。
- 不把数据库错误、连接串、堆栈或密钥返回给客户端。
- 一次性 token 只存 SHA-256，明文不得写库或写日志；邮件正文只含链接，不含密码或其它凭证。
- 找回密码的响应不得区分邮箱是否存在；验证与重置都必须在服务端重新校验 token 类型与过期时间。
- 不读取、输出、提交 `.env.local`、数据库连接串、Supabase 密钥或其他凭证。
- 涉及生产数据库、删除数据、修改 Vercel/Supabase 配置的操作，先征得用户明确同意。
- 所有外部抓取入口（`previewSiteAction`、Skills 搜索与详情、书签导入元数据）都必须先鉴权并消耗每用户抓取配额（600 次 / 小时）；新增抓取入口时须复用同一配额。
- 网页抓取必须按响应头 `charset` → `<meta charset>` → UTF-8 解码，并把上游状态与网络错误映射成可读文案；不伪造浏览器指纹、不使用代理或反爬绕过。
- 用户手动粘贴正文生成备注时不发起抓取、不扣 `fetch-user` 配额，只把粘贴内容发给模型。
- Skills 抓取只允许固定的 skills.sh 与 raw.githubusercontent.com 地址，不接受客户端传入任意 URL；`source` 与 `skillId` 必须先通过格式校验。
- Skills 外部请求必须保留超时、缓存上限与失败降级：详情失败返回 `partial`，刷新失败保留旧快照。
- 用户 DeepSeek API Key 必须用 `AI_KEY_SECRET` 做 AES-256-GCM 加密后存入 `ai_accounts`；客户端只能拿到末 4 位，明文 Key 不返回、不记录日志、不写入 `bookmarks` 或其它字段。
- AI 生成只允许调用固定的 `https://api.deepseek.com`，不接受客户端传入提供方或地址；模型只能从该账户 `/models` 返回的列表中选择，默认 `deepseek-chat`。
- 新增账户前必须先用 `/models` 校验 Key，校验失败不得写入；账户的删除、切换与模型更新都必须带 `(id, userId)`。
- 所有 AI 生成入口都必须先 `requireUser()`、扣减 `ai-user` 配额（30 次 / 小时），涉及抓取时再扣 `fetch-user` 配额；内容不足或抓取失败时直接报错，不调用模型、不把「信息不足」写入备注。

## 6. 数据与认证约束

- 表：`users`、`sessions`、`auth_tokens`、`user_settings`、`ai_accounts`、`folders`、`bookmarks`、`rate_limits`。
- `bookmarks` 与 `folders` 使用 `kind` 区分分类，目前为 `site` / `skill`；新增分类时先扩展 `src/lib/kinds.ts`。
- 密码使用 scrypt 加盐哈希，格式 `scrypt$16384$salt$hash`；校验使用 `timingSafeEqual`。
- Session token 为 32 字节随机值，数据库只保存 SHA-256；Cookie 名 `collection_session`，30 天，`httpOnly`、`SameSite=Lax`、生产环境 `secure`。
- 邀请码来自 `SIGNUP_INVITE_CODE`，所有受邀用户共用一个码；未配置时关闭注册，登录仍可用。
- 注册写入的账号 `email_verified_at` 为空，验证邮箱后才能登录；登录、重置成功或迁移都会写该字段。存量账号由 `0007` 迁移统一标记为已验证。
- 邮箱验证与重置密码使用 `auth_tokens`：数据库只存 token 的 SHA-256，明文只出现在邮件链接里；验证 24 小时、重置 1 小时，同类型只保留最新一条，消费使用 `DELETE … RETURNING` 保证一次性。
- 验证链接必须先落到 `/verify` 页面、点按钮才消费 token，不能在 GET 请求里直接验证，否则邮件安全扫描会把链接提前用掉。
- 发信只经由 `src/server/mail/mailer.ts` 的 `sendMail`，生产实现是 Resend HTTP API；`mailEnabled()` 在缺少 `RESEND_API_KEY` / `MAIL_FROM` 的生产环境返回 `false` 时，注册与找回密码直接返回“邮件服务未配置”，不得绕过该检查发信。上游状态与响应体只写服务端日志，不返回客户端。
- 修改密码需要当前密码（设置 → 安全）；重置密码成功后必须删除该账号所有 Session。改密码不重新发邮件验证。
- 同一用户、同一分类下 URL 唯一；Skills 另以 `(userId, kind, externalId)` 去重。URL 创建后不可修改。
- 非根级文件夹由唯一索引保证同分类、同级不同名；根级文件夹在迁移 `0008` 执行后由部分唯一索引保证同分类不重名。`createFolder` / `renameFolder` 的应用层检查用于提前提示，不能替代数据库索引。
- 删除文件夹会删除整棵子树，树内收藏 `folder_id` 置空，不删除收藏。
- 修改 schema 后运行 `npm run db:generate` 生成迁移；迁移需人工审阅，不自动对生产库执行。
- `user_settings` 以 `user_id` 为主键，所有读写只针对当前用户；`ai_accounts` 每个账户一行，按 `user_id` 隔离。公开快照不包含 `key_encrypted`。`AI_KEY_SECRET` 缺失或更换后旧密文不可解密，需要用户重新添加账户。

## 7. UI 与交互

- UI 改动先读 `docs/design.md`，沿用现有 token、圆角、字体与组件风格。
- 参考 `design-taste-frontend` 的视觉与交互原则，但只采纳适合工具型应用的部分：信息密度优先，不做营销页式大区块、装饰性动画、WebGL 或静态导出。
- 使用 `src/components/icons.tsx` 的线性图标，不混用图标库。
- 图标按钮必须有 `aria-label`；键盘可操作，焦点可见；弹窗、抽屉、菜单必须用 `Modal` 或 `useDialogLayer`，不得在组件内自行监听 Escape。
- 全局快捷键统一用 `src/components/use-hotkey.ts` 的 `useHotkey()`，不要在组件内另写 `keydown` 监听；它已处理输入控件、输入法组字、修饰键与弹窗层栈。
- 删除操作必须二次确认，并明确说明影响。
- 移动端至少检查 `390px`；桌面检查 `1024px` 与 `1440px`。
- 涉及界面的改动在 390 / 1024 / 1440 宽度、浅色与深色下各自查一遍，并在汇报或 PR 中附截图。
- 新增样式前先在 `src/app/styles/` 中搜索已有类名与 token，能复用就不新建；不写一次性的魔法数值（位移、圆角、阴影优先用已有 token）。
- 新增弹窗复用 `src/components/modal.tsx` 与 `Confirm`，不自建遮罩层。
- 客户端处理 Server Action 失败统一用 `src/lib/action-feedback.ts` 的 `notifyFailure()`；登录、注册等表单在原位显示的错误保持原位，不改成 toast。
- 用户可见文案遵循 `docs/design.md` §7：说明原因与下一步，不显示上游原始报错或英文异常。
- 不为了视觉效果牺牲列表可读性、筛选效率或触屏操作面积。
- Skills 的搜索、列表与详情抽屉沿用同一套 token 与侧栏，不单独引入第二套视觉体系。

### 7.1 新增收藏分类

新增分类（例如后续的第三种分类）时必须同步：

1. `src/lib/kinds.ts`：加入 `collectionKinds` 与 `collectionKindMeta`。
2. 路由与页面：新增 `src/app/<route>/page.tsx`，调用 `requirePageUser()` 并按 `kind` 取数。
3. 数据层：所有查询、统计、文件夹与标签调用显式传入 `kind`。
4. 组件：复用侧栏与现有视图；只在字段确有差异时增加专用组件。
5. 文档：更新 `README.md`、`docs/PRD.md`、`docs/architecture.md`、`docs/database.md`、`docs/api.md` 与 `docs/design.md`。

不要为每个分类复制表结构或数据访问层；分类差异放在 `kind`、`external_id` 与 `meta` 中。

## 8. 验证

自动化测试使用 Vitest + jsdom + Testing Library，测试文件与被测组件同目录，命名为 `*.test.tsx`。覆盖交互边界（如重复提交、弹窗挂载位置）；认证、数据隔离与抓取仍需手工验证。不要声称跑过不存在的测试。

| 改动 | 至少执行 |
| --- | --- |
| 文档、文案、样式小改 | `npm run check` |
| TypeScript、React、Server Action、数据访问 | `npm run check` + `npm test` |
| 路由、数据库 schema、Next 配置、部署相关 | `npm run check` + `npm run build` |
| 认证、Session、数据隔离 | 上述检查 + 手工验证注册、登录、退出、跨账号不可见 |
| 页面布局、交互、可访问性 | `npm run check` + `npm test` + 390 / 1024 / 1440、浅色 / 深色手工检查 + 键盘走查改动区域 |
| 邮箱验证、找回密码、改密码 | `npm run check` + `npm test` + 手工验证注册后待验证、未验证登录被拒、验证链接、重置后旧会话失效、设置内改密码 |
| URL 归一化、抓取、SSRF | 上述检查 + 手工验证合法 URL、非法协议、私有地址、重定向 |
| AI 生成、API Key 加密、DeepSeek 调用 | `npm run check` + `npm test` + 手工验证设置保存、测试连接、抓取失败与内容不足不写备注 |
| 迁移 | 在非生产库执行并检查表、约束与索引 |

手工验证步骤写入最终汇报；无法执行的验证要说明原因和未覆盖部分。

GitHub Actions（`.github/workflows/ci.yml`）会在每个 PR 和推送到 `master` 时运行 `npm ci`、`npm run check`、`npm test`、`npm run build`。CI 是兜底，不代替本地检查：提交前仍按上表在本地运行，汇报里只写本地实际跑过的结果；CI 结果要等用户推送后在 GitHub 上查看。

## 9. 文档同步

| 改动 | 必须更新 |
| --- | --- |
| 功能范围、规则、验收标准 | `docs/PRD.md` |
| 架构、依赖、认证、抓取、部署 | `docs/architecture.md` |
| 表、字段、约束、索引、迁移 | `docs/database.md` |
| Server Action 签名、输入输出、错误 | `docs/api.md` |
| 布局、token、组件、交互、可访问性 | `docs/design.md` |
| 安装、命令、环境变量、部署、限制 | `README.md` |

只改实现细节且不影响上述内容时，可不改文档；不确定时宁可补一句准确说明。

## 10. Git

- 开始任务前运行 `git status` 和 `git branch --show-current`。
- 工作区有不属于本任务的未提交改动时，不要暂存、覆盖或还原它们；在计划的“风险与待确认”里记下，并在汇报中提醒用户。
- 按任务建分支，不按对话建分支；小型文档或同一任务的后续修改沿用当前分支。
- 分支命名 `<type>/<简短描述>`，`type` 与提交类型一致（`feat`、`fix`、`refactor`、`docs`、`chore`、`ci`）；实施优化模块时用 `<type>/opt-<编号>-<简述>`，例如 `feat/opt-02-url-state`。
- 一个 PR 只对应一个计划文件；PR 描述按 `.github/pull_request_template.md` 填写关联计划、验证结果、文档更新与风险遗留。
- 提交前检查 `git diff`，按文件暂存，不使用 `git add .` 混入无关改动。
- 提交信息使用 Conventional Commits，例如 `docs: add project documentation`、`fix: enforce bookmark ownership`。
- 不提交 `.env.local`、密钥、凭证或构建产物。
- 未经用户明确同意，不执行 `git reset --hard`、`git clean -fd`、`git checkout -- .`、`git restore .`、`git commit --amend`、强制推送、自动 push、merge 或删除分支。

## 11. 完成标准

任务完成需同时满足：

- 行为符合需求，未扩大范围。
- 对应 `docs/plans/plan-*.md` 的清单已逐项勾选；未完成项已写明原因。
- 相关文档已同步。
- 已运行与改动匹配的检查，并记录结果。
- `git diff` 只包含本任务改动。
- 没有新增密钥、调试输出或无关依赖。

最终汇报简短说明：做了什么、改了哪些文件、如何验证、还有什么遗留或需要用户决定。未执行的操作不得说成已完成。

## 12. 多执行者协作

本仓库会把任务分配给多个 AI 执行者并行或接力完成，额外遵守：

1. **领取边界**：一次只领一个优化模块或模块内的一个阶段；开工前在 `docs/optimization/README.md` 状态表中确认没有他人进行中，并把状态改为“进行中（分支名）”。
2. **阅读顺序**：`AGENTS.md` → `docs/optimization/README.md` → 模块文档 → 模块列出的源码 → 相关正式文档。不要只看模块文档就动手：规格里的行号与现状描述基于写作当日的代码，以实际代码为准。
3. **规格冲突**：规格与代码不一致、或规格要求会违反本文件时，停下来，在计划里写明差异与建议，问用户；不要自行“按理解补全”。
4. **待确认项**：模块中标注“待确认”的内容，开工前问用户，得到答复后写入计划。
5. **不跨模块顺手修改**：发现其他模块范围内的问题，记入计划“风险与待确认”或对应模块文档，不在当前分支修。
6. **共享文件**：`src/app/styles/`（含 `globals.css`）、`src/components/modal.tsx`、`src/server/db/schema.ts`、`AGENTS.md` 改动冲突概率高，同一时间只允许一个进行中的分支修改它们；需要修改时在状态表备注。
7. **交接**：中途停止时，在计划“结果”一节写明已完成项、未完成项、当前分支状态和下一步，确保下一位执行者只读计划就能继续。
8. **收尾**：模块完成后把结论写回正式文档（`docs/*.md`、`README.md`），并在 `docs/optimization/README.md` 状态表标记“已完成（plan-xxxx.md）”。优化规格本身不再更新，作为历史保留。
