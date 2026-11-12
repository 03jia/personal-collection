# 个人收藏夹

一个需要登录的私人收藏库。把值得回看的网页、skills.sh 上的 Skills 与常用 AI 模型资料收进文件夹，用标签和搜索找回；每个账号的数据彼此隔离。

- 线上地址：<https://personal-collection-theta.vercel.app>
- 代码仓库：<https://github.com/03jia/personal-collection>
- 部署方式：Vercel + Supabase Postgres

## 功能

- 邀请码注册、邮箱密码登录、退出登录
- 注册与登录按 IP / 邮箱限流，外部抓取按用户配额限流
- 粘贴链接自动抓取标题、摘要、站点名、图标与封面
- 收藏增删改查，同一账号内按 URL 去重
- 浏览器书签批量导入：支持 Netscape HTML、Chromium JSON 与本机 Chrome / Edge / Brave / Arc 书签，保留文件夹层级、按 URL 去重
- Bookmarklet 一键保存：复制书签代码，在任意页面点击即可打开预填标题与链接的保存页；未登录会先登录再回跳
- 导入前可选批量读取标题、摘要与图标；先展示成功/失败结果，可只重试失败项，确认后才写库
- 多级文件夹、弹窗新建/重命名、子文件夹入口；删除文件夹时收藏移到“未归档”
- 标签筛选、关键词搜索、最新/最早/标题排序；筛选、排序与分页均在服务端执行，每页 60 条
- 标签管理：重命名、合并到已有标签、删除标签、清理空白与重复
- 数据导出：Netscape 书签 HTML（保留文件夹层级）与包含备注、标签、归档状态的 JSON
- Finder 式根目录：默认只列文件夹，列表模式按层级展开文件夹，进入文件夹后查看条目
- 网格与列表视图、归档与恢复、全选当前结果、批量移动与批量删除
- Skills 搜索：从 skills.sh 按关键词发现技能，查看安装量并打开详情
- Skills 收藏：保存安装命令、仓库与 `SKILL.md` 快照，支持文件夹、标签、备注
- Skills 子文件夹：进入文件夹后以卡片展示下一级，条目按当前层级直接展示
- Skills 刷新：单条或批量重新抓取元信息；抓取失败时保留旧快照并标记“信息不完整”
- Skills 支持归档/恢复、批量删除、复制安装命令；重新保存已归档条目会自动恢复
- AI 模型收藏：独立分类 `/models`，记录提供方、上下文长度与价格，卡片显示一行模型元信息；复用文件夹、标签、归档、搜索与导出
- 移动端侧边栏抽屉
- 密码显示/隐藏、注册确认密码

## 技术栈

| 层 | 选型 |
| --- | --- |
| 框架 | Next.js 15 App Router、React 19、TypeScript strict |
| 样式 | Tailwind CSS v4 |
| 数据库 | Supabase Postgres |
| 数据访问 | Drizzle ORM 0.44、`pg` 连接池 |
| 校验 | zod |
| 抓取 | `fetch` + cheerio |
| 认证 | 自建邮箱密码认证，scrypt 哈希，Session 存库 |

页面与 Server Actions 运行在 Node runtime。项目不使用 Supabase Auth、不使用 RLS 作为唯一隔离，也不做静态导出。

## 本地运行

要求 Node.js 20+。先安装依赖：

```bash
npm install
```

复制环境变量模板，并在本地填写真实值：

```bash
cp .env.example .env.local
```

首次连接数据库前，对目标数据库执行迁移：

```bash
npm run db:migrate -- drizzle/0000_loud_shotgun.sql
npm run db:migrate -- drizzle/0001_collection_kinds.sql
npm run db:migrate -- drizzle/0002_volatile_manta.sql
```

三个迁移必须按文件名顺序执行；`0001` 为 `bookmarks` 与 `folders` 增加分类字段，未执行时 `/sites`、`/skills` 与 `/models` 都会查询失败；`0002` 创建限流表，未执行时登录、注册与抓取会失败。

启动开发服务器：

```bash
npm run dev
```

打开 <http://localhost:3000>，会重定向到 `/sites`；使用 `SIGNUP_INVITE_CODE` 中的邀请码注册第一个账号。

## 环境变量

只列出变量名与用途，不在仓库中保存真实值。

| 变量 | 必填 | 说明 |
| --- | --- | --- |
| `DATABASE_URL` | 推荐 | Supabase Postgres 连接串。Vercel 上应使用 pooler 的 `6543` 端口 |
| `POSTGRES_URL` | 可选 | `DATABASE_URL` 未设置时的池化连接回退 |
| `POSTGRES_URL_NON_POOLING` | 可选 | 前两者都未设置时的直连回退，仅建议本地迁移或管理脚本使用 |
| `SIGNUP_INVITE_CODE` | 是 | 注册邀请码。留空或未配置时关闭注册，登录仍可用 |

连接串优先级为 `DATABASE_URL` → `POSTGRES_URL` → `POSTGRES_URL_NON_POOLING`。代码会移除 `sslmode` 与 `uselibpqcompat`，并以 `rejectUnauthorized: false` 连接 Supabase pooler；连接串中不要再手工追加 `sslmode`。

## 常用命令

```bash
npm run dev                              # 开发服务器
npm run build                            # 生产构建
npm run start                            # 启动构建产物
npm run lint                             # ESLint
npm run typecheck                        # tsc --noEmit
npm run check                            # lint + typecheck
npm test                                 # Vitest 回归测试
npm run db:generate                      # 修改 schema 后生成迁移
npm run db:migrate -- drizzle/xxx.sql    # 手动执行指定迁移
npm run user:reset -- <email> <新密码>    # 重置密码
npm run user:delete -- <email>           # 删除账号及其全部数据
```

自动化测试覆盖文件夹创建提交锁、删除确认框 portal、文件夹选择、书签导入、登录回跳参数、分页加载与导出格式。认证、数据隔离、限流、URL 归一化和抓取逻辑的改动仍需手工验证。

## 部署到 Vercel

1. GitHub 仓库已连接 Vercel 项目，推送到 `master` 会触发 Production 构建。
2. 在 Vercel 的 Project Settings → Environment Variables 中配置 `DATABASE_URL` 与 `SIGNUP_INVITE_CODE`；Preview 环境也建议单独配置。
3. 数据库迁移不会随部署自动执行。新增迁移后，在本地对同一个数据库执行 `npm run db:migrate -- <迁移文件>`。
4. 部署完成后检查 `/login` 是否可访问，并用一个测试账号验证注册、登录、收藏和退出。

## 项目结构

```text
src/app                         # 路由、根布局、登录页、`/sites`、`/skills`、`/models`、`/save` 与 `/api/export`
src/features/auth               # 注册、登录、退出、页面鉴权
src/features/collection         # 分类共用的分页列表查询 Action
src/features/sites              # 网站收藏与文件夹的 Server Actions、抓取与组件
src/features/skills             # Skills 搜索/抓取、Server Actions 与页面组件
src/server/auth                 # scrypt 密码哈希、Session
src/server/db                   # Drizzle schema、连接池、数据访问
src/lib                         # 分类定义、URL 归一化、私有地址判断、格式化工具
src/components                  # 共享图标与确认框
scripts                         # 迁移、用户管理脚本
drizzle                         # SQL 迁移与 Drizzle 元数据
docs                            # 产品、架构、数据库、接口、设计文档
```

## 文档

| 文档 | 内容 |
| --- | --- |
| [docs/PRD.md](./docs/PRD.md) | 产品定位、功能范围、验收标准、路线图 |
| [docs/architecture.md](./docs/architecture.md) | 技术选型、目录结构、认证、抓取、部署 |
| [docs/database.md](./docs/database.md) | 表结构、约束、索引、迁移与维护脚本 |
| [docs/api.md](./docs/api.md) | Server Actions 的输入、输出、鉴权与错误 |
| [docs/design.md](./docs/design.md) | 信息架构、布局、视觉 token、交互与可访问性 |
| [docs/plans/](./docs/plans/) | 功能路线图与逐项执行清单 |
| [AGENTS.md](./AGENTS.md) | 本仓库的开发规范、验证要求与文档同步规则 |

## 已知限制

- 限流按 IP 与邮箱计数，IP 取自 `x-forwarded-for`；伪造该头只能绕过 IP 维度，邮箱与用户维度仍然生效。
- 邀请码由所有受邀用户共用一个，不是每人独立邀请码。
- 根级文件夹同名不会被数据库唯一索引阻止；非根级由唯一索引保证。
- `previewSiteAction`、Skills 搜索与详情、书签导入元数据抓取共用每用户 600 次 / 小时的配额；超限时该批请求直接失败。
- 列表每次加载 60 条；批量选择“全部结果”最多覆盖 5000 条，超出时只选择前 5000 条。
- 收藏创建后 URL 不可修改；需要换链接时请删除后重新收藏。
- 书签导入在浏览器本地解析，单文件最大 5MB / 5000 条；元数据抓取按 25 条一批、客户端 2 批并发，每批 8 秒截止、整体最多 60 秒。抓取阶段可随时取消，失败项可单独重试，确认后才写库。大批量导入会明显慢于只导入标题与 URL。
- 图标与封面只保存原始图片 URL，不把图片二进制写入数据库，也不做图片代理或缓存；原站禁止外链或图片过期时可能显示失败。
- “本机浏览器”书签读取依赖服务器进程访问本机文件系统，只在本地开发时可用；部署到 Vercel 后请使用导出的 HTML / JSON 文件。
- 删除文件夹不会删除其中收藏，收藏会变为未归档。
- Skills 数据依赖 skills.sh 与 raw.githubusercontent.com。外部站点不可用时搜索与详情会失败；详情页抓取失败时仍会保存可用部分，并标记为“信息不完整”。
- Skills 的 `SKILL.md` 快照保存在 `bookmarks.meta`，不会自动跟随上游更新，需要手动刷新。
- AI 模型的提供方、上下文长度与价格保存在 `bookmarks.meta`，卡片与导出会显示，但关键词搜索只覆盖标题、摘要、备注、URL、站点名与标签，不搜索这三个字段。
- HTML 导出只包含未归档条目；需要完整备份（含归档）时请使用 JSON 导出。

## 安全提醒

- 不要提交 `.env.local`、数据库密码、Supabase service role key、JWT secret 或其他凭证。
- 如果密钥曾出现在提交历史中，应立即在 Supabase 轮换，并同步更新本地与 Vercel 环境变量。
- 本项目只需要 Postgres 连接串与邀请码；`SUPABASE_ANON_KEY`、`SERVICE_ROLE_KEY`、`JWT_SECRET` 不需要配置到 Vercel。
- 所有数据查询都必须带当前用户的 `userId`；新增 Server Action 必须先调用 `requireUser()`。
