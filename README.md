# 个人收藏夹

受邀用户的私人收藏库。把网页、Skills、Prompts 和术语收进文件夹，用标签和搜索找回。随记单独管理笔记和待办。各账号的数据彼此隔离。

- 线上地址：<https://personal-collection-theta.vercel.app>
- 代码仓库：<https://github.com/03jia/personal-collection>
- 部署方式：Vercel + Supabase Postgres

## 功能

- 邀请码注册 + 邮箱验证、邮箱密码登录、退出登录；未验证邮箱不能登录
- 自助找回密码：邮件里的重置链接 1 小时有效、只能使用一次，重置后该账号在所有设备退出登录
- 设置里改密码需要先输入当前密码
- 注册与登录按 IP / 邮箱限流，外部抓取按用户配额限流
- 新增网站时粘贴完整的 HTTP(S) 链接会尝试提取标题、摘要、站点名和图标，抓取失败仍可手动填写
- 网站按账号和分类对规范化 URL 去重。Prompts 支持保存、编辑、复制正文与分类整理
- 浏览器书签导入支持用户选择的 Netscape HTML 或 Chromium 书签 JSON 文件，保留文件夹层级、按 URL 去重
- Bookmarklet 打开预填标题与链接的快速保存页，未登录时先登录再回跳。回跳地址超过长度上限会先舍去标题，链接仍过长则提示重新粘贴
- 导入前可选批量读取标题、摘要与图标；先展示成功/失败结果，可只重试失败项，确认后才写库
- 多级文件夹、弹窗新建/重命名、子文件夹入口；删除文件夹时收藏移到“未分类”
- 网站、Skills、Prompts、术语和随记分别在不超过 2,000 条且完整列表 JSON 不超过 2 MiB 时使用内存筛选。超限回到服务端分页，每页收藏 15 条、随记 20 条
- 网站首页的中大型收藏优先展示每个文件夹最多 4 条预览。桌面端悬停、键盘聚焦或打开搜索时补全数据，无悬停能力的触屏在页面加载后补全，节省流量模式可直接分页。详见[本地实测](docs/performance-homepage-2026-12-26.md)
- 标签管理：重命名、合并到已有标签、删除标签
- 网站首页为文件夹墙：一级文件夹与未分类画成彩色实体文件夹，袋口探出最近收藏，悬停时扇形展开；顶部「全部」列出全部收藏；有子文件夹的层级先显示子文件夹、再列直属条目
- 网站、Skills、Prompts 与术语共享收藏分页缓存，随记独立缓存。每个缓存最多 50 组查询，单个缓存超过 4,000 行时优先淘汰最久未访问的查询，保留最新一组。以前的筛选被淘汰后再次打开会重新读取
- 网格与列表视图、全选当前结果、批量移动与批量删除
- Skills 搜索：从 skills.sh 按关键词发现技能，查看安装量并打开详情
- Skills 收藏：保存安装命令、仓库与 `SKILL.md` 快照，支持文件夹、标签、备注
- Skills 文件夹：从顶部「文件夹 ▾」浮层逐级进入，进入文件夹后直接展示该文件夹的条目；「发现 Skills」为按需加载的搜索弹窗
- Skills 可单条或批量刷新。刷新失败保留旧内容，缺失信息的条目可按「信息不完整」筛选
- Skills 支持批量删除和复制与当前仓库、技能相符的单行安装命令。无法核对的格式可前往 skills.sh 查看，本站不执行安装
- AI 术语库 `/ai/terms` 支持按领域翻牌、按口语检索、组合指令并保存至 Prompts，也可导入术语或导出 Markdown 速查表
- 随记 `/memos`：通过独立的“写笔记”和“添加待办”入口按钮记录（Enter 换行，不自动保存），分别保存为笔记与未完成待办；两个入口的正文、标签草稿独立保留。笔记与待办不互相转换，待办可完成、撤销或重新打开，原文始终保留直到手动删除。自动提取来源链接，可选已有主题标签或新建标签，支持编辑、确认删除与转成网站收藏
- 笔记支持置顶与取消置顶：符合当前筛选的置顶笔记独立排在日期组之前，按置顶时间倒序；编辑保留置顶，JSON 备份保留置顶时间。依赖 `0010` 迁移
- 随记支持搜索、标签和日期组合筛选，按日期分组展示待办与笔记。底部 Dock 切换网站、AI、随记和我的，AI 包含 Skills、Prompts 与术语。顶部导航可浏览文件夹和标签，手机用底部面板逐级打开。顶栏搜索（`/`、⌘K / Ctrl+K）立即显示本机已有结果，仅对缺失范围发出延迟查询
- 随记标签分为笔记、待办两组：全部/今日用同排分类按钮切换标签，类型视图只显示本组；待处理与已完成共用待办标签，同名标签互不影响。卡片顶部用图标及「笔记 / 待办」标识类型，已完成待办另示状态。记录/编辑只推荐本组标签；顶部「标签」浮层可管理并重命名，改为本组已有名称时合并；有该类型本机记录待上传时先完成同步，不改未提交草稿。
- 随记的视图、标签（全部/今日视图含标签类型）、搜索和日期写入 URL，支持刷新与前进后退；当前标签页按用户和查询复用分页列表，命中后后台刷新已加载页，写入或退出时失效。分页和记录草稿不写入 URL，缓存不持久化；日期深链接挂载后按设备时区加载
- 笔记、待办草稿的正文与已选标签分别保存在此浏览器的 localStorage，并按账号隔离；成功存入本机队列后只清除对应草稿，失败保留。退出登录会清除本机当前账号的随记草稿；localStorage 不可用时原位提示，IndexedDB 正常时仍可保存。草稿不加密、不跨设备同步、不进入 JSON 备份
- 新建随记先写 IndexedDB，事务完成就立即展示并可继续输入，随后在随记页后台同步；显示仅本机保存、正在同步、同步失败或已同步云端，失败可重新同步，刷新后恢复未同步队列。队列按账号隔离，退出提醒并保留，重新登录原账号后继续；可导出当前账号的本机未同步 JSON 备份。清除站点数据或删除浏览器配置仍可能丢失未同步内容，本机保存不等于云端备份
- AI 生成备注：备注框内图标一键生成；网站抓正文、Skill 读 `SKILL.md`，生成一句功能提炼；抓取失败或内容不足时直接提示，不让模型猜测，并可就地粘贴正文再生成
- 个人资料支持显示名称和图片上传。头像在浏览器裁为 128 × 128 像素并压缩至 32 KiB 以内，上传成功立即生效。昵称和移除头像通过保存资料生效
- 设置中可下载云端内容 JSON（version 2，含文件夹、四类收藏和随记），或仅含网站收藏的浏览器书签 HTML。JSON 用于留存，当前未提供整库恢复功能
- DeepSeek 账户管理：可添加多个账户，保存时校验 Key 并读取可用模型，支持切换当前账户、切换模型、测试与删除
- 密码显示/隐藏、注册确认密码
- PWA 安装：设置内提供安装入口与浏览器菜单指引，添加到桌面或主屏幕后默认进入随记；生产模式下断网重新打开显示公开离线提示，不缓存账号页面

## 技术栈

| 层 | 选型 |
| --- | --- |
| 框架 | Next.js 15.5.31 App Router、React 19.1.0、TypeScript strict |
| 样式 | Tailwind CSS v4 |
| 数据库 | Supabase Postgres |
| 数据访问 | Drizzle ORM 0.45、`pg` 连接池 |
| 校验 | zod |
| 动效 | motion 15（只从 `motion/react` 引入，`LazyMotion` 异步加载 `domMax` 特性） |
| 抓取 | `fetch`、Undici 和 parse5 |
| 认证 | 自建邮箱密码认证，scrypt 哈希，Session 存库；邮箱验证与重置用一次性 token |

页面、GET Route Handlers 与 Server Actions 运行在 Node runtime。项目不使用 Supabase Auth、不使用 RLS 作为唯一隔离，也不做静态导出。

## 安装到桌面或主屏幕

通过 HTTPS 打开应用，在手机「我的」页或桌面「设置 → 个人资料 → 安装应用」中安装。浏览器提供安装事件时显示「安装应用」按钮；否则展开「查看安装方法」：

- iPhone / iPad：使用 Safari 的「分享 → 添加到主屏幕」；如有「作为 Web App 打开」，保持开启。
- Chrome / Edge：使用地址栏或浏览器菜单中的「安装应用」或「添加到主屏幕」。
- Mac Safari：使用「文件 → 添加到程序坞」。安装选项由系统与浏览器版本决定。

应用名称为「个人收藏夹」，短名称「随记」，安装后默认打开 `/memos`，手机可切换网站、AI、随记和我的。普通浏览器访问 `/` 仍进入网站收藏。独立应用首次打开可能需要重新登录，沿用原有 30 天 Session；不保证与浏览器共享登录状态。

Service Worker 只在生产模式注册；本机可用 `npm run build` 后 `npm start` 验证（localhost 可测试），`npm run dev` 不新注册。需要与现有开发服务隔离构建目录和端口；曾在同一来源测试过生产版本时，已有 worker 仍可能控制页面，可换独立端口/浏览器配置验证开发模式。

断网重新打开时只显示不含账号内容的提示页，联网后点击「重新连接」。离线页不能查看或新建随记；已打开的随记页仍沿用现有本机保存和页面内同步。安装不提供关页后台上传、离线冷启动录入或云端镜像，不清理本机队列或草稿。更新会等待旧页面关闭后接管，不强制刷新输入中的页面；不要为更新而清除站点数据，以免丢失未同步记录。

## 本地运行

使用 Node.js 24.x，仓库的 `.nvmrc`、`package.json` 与 CI 使用同一主版本。生产和预览环境也应核对实际版本。详见 [Node.js 发布状态](https://nodejs.org/en/about/previous-releases)与 [Vercel 的 Node.js 版本设置](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)。使用锁文件安装依赖。

```bash
npm ci
```

复制环境变量模板，并在本地填写真实值：

```bash
cp .env.example .env.local
```

以下顺序适用于新建的空开发库。已有环境先核对已应用的迁移和备份，只运行缺失的脚本。迁移不会随部署自动执行。

```bash
npm run db:migrate -- drizzle/0000_loud_shotgun.sql
npm run db:migrate -- drizzle/0001_collection_kinds.sql
npm run db:migrate -- drizzle/0002_volatile_manta.sql
npm run db:migrate -- drizzle/0003_cold_wendigo.sql
npm run db:migrate -- drizzle/0004_pretty_wolf_cub.sql
npm run db:migrate -- drizzle/0005_sudden_storm.sql
npm run db:migrate -- drizzle/0006_overconfident_ronan.sql
npm run db:migrate -- drizzle/0007_same_masked_marvel.sql
npm run db:migrate -- drizzle/0008_fixed_kate_bishop.sql
npm run db:migrate -- drizzle/0009_worried_garia.sql
npm run db:migrate -- drizzle/0010_memo_pins.sql
npm run db:migrate -- drizzle/0011_memo_title.sql
npm run db:migrate -- drizzle/0012_user_avatar_blob.sql
```

迁移必须按文件名顺序执行，先确认目标数据库；生产库操作需用户批准。`0001` 为 `bookmarks` 与 `folders` 增加分类字段，未执行时 `/sites` 与 `/skills` 都会查询失败；`0002` 创建限流表，未执行时登录、注册与抓取会失败；`0003` 创建 `user_settings`，未执行时设置页会失败；`0004` 创建 `ai_accounts`，`0005` 移除 `user_settings` 中的旧 Key 字段，未执行时 AI 账户与生成会失败。`0006` 移除旧归档列；`0007` 增加邮箱验证与一次性 token；`0008` 加固根级文件夹重名约束；`0009` 创建独立随记表。

`0009` 已于 2026-11-28 经用户授权在生产库执行，表、索引、外键和 `users` 行数均已核验，详见 [数据库迁移记录](./docs/database.md#5-迁移)。记录框标签选择不改变 schema，无需重新生成 `0009`。

`0010` 增加随记置顶时间，`0011` 增加随记标题，`0012` 增加头像内容和类型。缺列会让随记或个人资料读写失败。各环境独立核对，历史记录不代表当前库状态。

启动开发服务器：

```bash
npm run dev
```

打开 <http://localhost:3000> 会进入 `/sites`，未登录时转到登录页。注册需要有效邀请码。开发环境未配置发信渠道时，仅在开发页面回显验证或重置链接，服务端日志不包含链接或邮件内容。

## 环境变量

只列出变量名与用途，不在仓库中保存真实值。

| 变量 | 必填 | 说明 |
| --- | --- | --- |
| `DATABASE_URL` | 推荐 | Supabase Postgres 连接串。Vercel 上应使用 pooler 的 `6543` 端口 |
| `POSTGRES_URL` | 可选 | `DATABASE_URL` 未设置时的池化连接回退 |
| `POSTGRES_URL_NON_POOLING` | 可选 | 前两者都未设置时的直连回退，仅建议本地迁移或管理脚本使用 |
| `SIGNUP_INVITE_CODE` | 是 | 注册邀请码。留空或未配置时关闭注册，登录仍可用 |
| `AI_KEY_SECRET` | AI 功能必填 | 用户 DeepSeek 账户 Key 的加密密钥，32 字节随机值的 base64（`openssl rand -base64 32`） |
| `RESEND_API_KEY` | 注册与找回密码必填 | Resend 的 API Key（`re_` 开头） |
| `MAIL_FROM` | 注册与找回密码必填 | 发件地址，写成 `收藏夹 <noreply@你已验证的域名>`；域名部分必须与 Resend 里已验证的域名一致 |
| `APP_URL` | 推荐 | 站点对外地址（如 `https://collection.example.com`），邮件里的验证与重置链接用它拼接；Vercel 上未设置时会用平台注入的 `VERCEL_URL` |
| `DEMO_USER_EMAIL` | 可选 | 对应只读演示账号，预览和生产环境分别配置 |

应用连接优先级为 `DATABASE_URL` → `POSTGRES_URL` → `POSTGRES_URL_NON_POOLING`。应用、Drizzle 和维护脚本共用 `src/server/db/connection.mjs`。远程连接强制 `sslmode=verify-full`，校验证书链和主机名。本机回环与 Unix 套接字在未要求 TLS 时默认不启用 TLS。

- 在项目根目录运行命令。标准 Supabase 地址（`db.<项目>.supabase.co`、`<区域节点>.pooler.supabase.com`）自动使用随项目分发的 [Supabase 公开根证书](https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt)，无需修改连接串。显式指定的 `sslrootcert` 优先。
- 如果启动成功但访问页面时报 `SELF_SIGNED_CERT_IN_CHAIN`，先检查实际主机名和是否配置了过期或不匹配的 `sslrootcert`。自定义域名或其他服务商使用 Node 默认信任库。需要私有 CA 时，从服务商获取可信证书，用 `sslrootcert` 指向运行环境可读的绝对路径，重启服务。不要关闭 TLS 校验或分享完整连接串和查询参数。

发布前先用独立预览库检验应用和迁移任务。参见 [pg 连接串与 SSL 配置](https://node-postgres.com/features/ssl)和 [Supabase SSL 指南](https://supabase.com/docs/guides/platform/ssl-enforcement)。

`RESEND_API_KEY` 和 `MAIL_FROM` 均配置后，通过 Resend 发送注册验证与密码重置邮件。生产环境缺一项时，注册和找回密码提示“邮件服务未配置”。开发环境只记录未发信的状态。

接入前先在 Resend 添加发信域名（建议用子域，例如 `email.aijy.site`），把 Resend 给出的 MX、SPF、DKIM（可选 DMARC）记录加到域名解析，等状态变为 Verified。发件地址的域名必须与已验证域名一致，否则 Resend 返回 422，页面会提示“发件地址未验证”。API Key 建议只授予发送权限。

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

自动化测试覆盖文件夹创建提交锁、删除确认框 portal、文件夹选择、书签导入、登录回跳参数、分页加载、API Key 加解密、Prompt 构建、模型列表读取、charset 解码、JSON-LD 描述兜底、抓取错误映射、DeepSeek 错误映射与导出格式生成。认证、数据隔离、限流、URL 归一化和抓取逻辑的改动仍需手工验证。

## 持续集成

`.github/workflows/ci.yml` 在每个 Pull Request 和推送到 `master` 时运行，Node 版本取自 `.nvmrc`，依次执行 `npm ci`、`npm run check`、`npm test`、`npm run build`；同一分支的新推送会取消还在运行的旧任务，单次超时 15 分钟。CI 不连接数据库，也不使用任何密钥或 GitHub Secrets：构建期不读取环境变量，所以不需要占位值。CI 只做检查，不部署，部署仍由 Vercel 负责。

CI 不能代替本地检查：提交前仍要在本地跑与改动相匹配的命令。PR 描述按 `.github/pull_request_template.md` 填写。要让检查失败的 PR 无法合并，需要在 GitHub 仓库 Settings → Branches 给 `master` 添加规则，要求 `CI / verify` 通过（尚未配置）。

## 部署到 Vercel

1. GitHub 仓库已连接 Vercel 项目，推送到 `master` 会触发 Production 构建。
2. 函数区域由仓库根目录的 `vercel.json` 固定为东京 `hnd1`；控制台里的 Function Region 设置会被它覆盖，不需要手动修改。
3. 在 Vercel 中核对 Node.js 24.x，并按需配置数据库连接、邀请注册、发信、`APP_URL`、演示账号和 AI 相关变量。Preview 使用独立测试库和发信域名，避免触达真实用户。
4. 发布前用预览库验证 TLS 和迁移，确认能从备份恢复。生产库操作另需授权，核对连接目标和已执行版本后逐个执行缺失的迁移。
5. 用同一候选版本检查登录、邮箱验证和找回、切换账号、收藏、随记同步、头像和导出。核对错误监测和回退版本。涉及真实邮件、外部服务、生产数据的操作先取得授权。

## 项目结构

```text
src/app                         # 登录、网站、AI、随记、设置、快速保存与 API 路由
src/features/auth               # 注册、登录、退出、页面鉴权
src/features/collection         # 收藏共享组件、筛选、分页、更新及操作保护
src/features/sites              # 网站收藏与文件夹的 Server Actions、抓取与组件
src/features/skills             # Skills 搜索/抓取、Server Actions 与页面组件
src/features/prompts            # 提示词收藏、编辑、查看与复制
src/features/terms              # AI 术语卡包、检索、指令组合与导入导出
src/features/memos              # 随记 Actions、URL 提取、记录/编辑、标签控件与搜索筛选
src/features/export             # JSON 备份与浏览器书签 HTML 生成
src/features/settings           # 个人资料与 AI 设置、生成备注的 Server Actions 与组件
src/server/ai                   # DeepSeek 客户端、Prompt 构建与 API Key 加解密
src/server/auth                 # scrypt 密码哈希、Session、一次性 token
src/server/mail                 # Resend 发信和开发模式回显控制
src/server/db                   # Drizzle schema、连接池、数据访问
src/server/db/memos.ts          # 随记 CRUD、状态、筛选分页、用户标签建议与完整导出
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
| [docs/api.md](./docs/api.md) | GET 接口与 Server Actions 的输入、输出、鉴权与错误 |
| [docs/design.md](./docs/design.md) | 信息架构、布局、视觉 token、交互与可访问性 |
| [手机导航需求](./docs/features/mobile-navigation/REQUIREMENTS.md) | 四项手机导航、业务目录与个人中心规则 |
| [docs/security-audit.md](./docs/security-audit.md) | 安全检查基线、覆盖范围、发现与遗留记录 |
| [上线前验收记录](./docs/prelaunch-2026-12-30.md) | 当前分支的实测范围、性能对照和发布前置条件 |
| [docs/plans/](./docs/plans/) | 功能路线图与逐项执行清单 |
| [AGENTS.md](./AGENTS.md) | 本仓库的开发规范、验证要求与文档同步规则 |

## 已知限制

- 随记删除为硬删除、无回收站。PWA 提供安装与公开离线提示，未提供离线冷启动录入、关页后台上传或推送；iOS / Android 真机安装仍待验收。
- 在随记页的云朵菜单选择「立即同步」可重试正常记录。如提示「本机存储需要检查」，请先导出本机备份，勿清理站点数据。异常记录保留在本机，备份只含能确认属于本账号的可读内容。
- 随记自动同步需要随记页保持打开；离开页面、关闭浏览器后不保证上传，也不保证断网时重新启动页面。当前只支持新增记录的本机队列，未同步前暂不可编辑、删除、置顶或完成；云端编辑仍需联网。桌面与手机浏览器各存自己的队列，云端确认后可在其他设备读取，尚未进行 iOS / Android 真机验收。
- 登录后尽量保留网站、Skills、Prompts、术语和随记的已识别筛选条件。回跳路径最多 500 个字符，超出时先去掉搜索词，仍过长则只保留页面路径。切换账号后旧页会提示刷新。多页同时改同一内容时，遇到冲突先复制未保存的输入，再刷新核对。
- 路由缓存与数据更新分开处理。网站、Skills、Prompts 与术语的完整列表在挂载或窗口重新聚焦时检查新鲜度，满 30 秒才后台同步。其他设备或标签页的修改不会实时推送。Skill 正文按需读取，在本标签页按账号、条目及版本缓存最多 50 份。
- 限流按 IP 与邮箱计数，IP 优先取 `x-real-ip`、退回 `x-forwarded-for` 最后一跳；伪造请求头只能绕过 IP 维度，邮箱与用户维度仍然生效。
- 邀请码由所有受邀用户共用一个，不是每人独立邀请码。
- 生产环境的注册和找回密码依赖 Resend。配置缺失时不会发送邮件。
- 邮件为纯文本。失败时用户看到可读提示，服务端只记录上游状态码，不记录响应体。
- 验证链接 24 小时有效，重置链接 1 小时有效；同一账号、同一类型只保留最新一封，重新发送会让旧链接失效。
- 未验证邮箱的账号不能登录。存量账号在 `drizzle/0007_*.sql` 迁移里被统一标记为已验证。
- 改密码不重新发邮件验证：账号邮箱已验证，凭当前密码即可修改。
- 根级与非根级文件夹都由数据库唯一索引保证同分类不重名（根级索引 `folders_user_root_name_unique` 只覆盖 `parent_id is null`）。
- 网站预览、Skills 搜索与详情、书签导入元数据抓取共用每用户 600 次 / 小时的配额；超限时该批请求直接失败。
- 列表每次加载 15 条；批量选择“全部结果”最多覆盖 5000 条，超出时只选择前 5000 条。
- 收藏创建后 URL 不可修改；需要换链接时请删除后重新收藏。
- 书签文件由浏览器解析，最多 5 MiB、5,000 条、1,000 个文件夹、8 层。预览将网址分批发到本站查重。默认不抓取网页，勾选后才由服务器访问选中的站点。保存时每批最多 200 条且数据不超过 768 KiB，确认前不写入收藏。
- 新抓取的网站不保存封面。图标可能从原站或第三方图标服务加载，外部服务可能收到所访问的站点域名。图标加载失败时显示替代图案。
- 删除文件夹不会删除其中收藏，收藏会变为未分类。
- 云端导出按账号流式下载，每次下载使用同一时刻的已同步数据，不按筛选裁剪。HTML 只含网站，JSON 还包括 Skills、Prompts、术语和已同步随记。浏览器书签导入不接受本应用的备份 JSON。
- 导出不含个人设置、头像文件、AI 账户、API Key、草稿和待同步队列。先完成同步，或另存该浏览器的待同步文件。备份包含个人信息和正文，请妥善保存。
- Skills 数据依赖 skills.sh 与 raw.githubusercontent.com。外部站点不可用时搜索与详情会失败；详情页抓取失败时仍会保存可用部分，并标记为“信息不完整”。
- Skills 的 `SKILL.md` 快照保存在 `bookmarks.meta`，不会自动跟随上游更新，需要手动刷新。
- AI 生成只支持 DeepSeek，使用用户自己添加的账户；模型从 `/models` 读取，默认 `deepseek-chat`。Key 用 `AI_KEY_SECRET` 加密后存库，删除或更换账户需在设置中操作。
- AI 生成每用户限 30 次/小时；添加账户、刷新模型与测试连接同样计入该配额。网站抓取另受 600 次/小时配额限制。
- 外部抓取会把已校验的 DNS 地址固定到连接层，避免 DNS rebinding；网页只允许 `http/https`，图片与仓库链接同样经过协议校验。
- 登录墙、禁止抓取（401/403）、纯客户端渲染或正文少于 80 字的页面无法可靠提炼；此时会提示原因，并可在弹窗里粘贴页面正文再生成，这条路径不再抓取页面。
- 抓取只做一次普通 HTTP 请求，不执行 JavaScript、不使用代理或反爬绕过；知乎、小红书这类返回 403 或空壳 HTML 的站点只能靠粘贴正文。
- 旧版外链头像仍可显示，新头像存入数据库，仅当前账号可从头像接口读取。

## 安全提醒

- 不要提交 `.env.local`、数据库密码、Supabase service role key、JWT secret 或其他凭证。
- 如果密钥曾出现在提交历史中，应立即在 Supabase 轮换，并同步更新本地与 Vercel 环境变量。
- 本项目只需要 Postgres 连接串、邀请码与 `AI_KEY_SECRET`；`SUPABASE_ANON_KEY`、`SERVICE_ROLE_KEY`、`JWT_SECRET` 不需要配置到 Vercel。
- 所有数据查询都必须带当前用户的 `userId`；新增 Server Action 必须先调用 `requireUser()`。
- `next.config.ts` 为全站下发 CSP、`nosniff`、`Referrer-Policy`、`X-Frame-Options`、`Permissions-Policy`，生产环境追加 HSTS；`/api/export` 另带沙箱 CSP、`nosniff` 与私有缓存头。

## 本地性能与回归

[查看同条件的性能对比、样本口径与限制](./docs/performance-2026-12-26.md)。
