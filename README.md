# 个人收藏夹

一个需要登录的私人收藏库。把值得回看的网页和 skills.sh 上的 Skills 收进文件夹，用标签和搜索找回；每个账号的数据彼此隔离。

- 线上地址：<https://personal-collection-theta.vercel.app>
- 代码仓库：<https://github.com/03jia/personal-collection>
- 部署方式：Vercel + Supabase Postgres

## 功能

- 邀请码注册 + 邮箱验证、邮箱密码登录、退出登录；未验证邮箱不能登录
- 自助找回密码：邮件里的重置链接 1 小时有效、只能使用一次，重置后该账号在所有设备退出登录
- 设置里改密码需要先输入当前密码
- 注册与登录按 IP / 邮箱限流，外部抓取按用户配额限流
- 粘贴链接自动抓取标题、摘要、站点名、图标与封面
- 收藏增删改查，同一账号内按 URL 去重
- 浏览器书签批量导入：支持 Netscape HTML、Chromium JSON 与本机 Chrome / Edge / Brave / Arc 书签，保留文件夹层级、按 URL 去重
- Bookmarklet 一键保存：复制书签代码，在任意页面点击即可打开预填标题与链接的保存页；未登录会先登录再回跳
- 导入前可选批量读取标题、摘要与图标；先展示成功/失败结果，可只重试失败项，确认后才写库
- 多级文件夹、弹窗新建/重命名、子文件夹入口；删除文件夹时收藏移到“未分类”
- 网站和 Skills 每账号每分类最多 2,000 条时，在内存中筛选、搜索与排序。超过上限自动改用服务端分页。两种模式均每次显示 15 条
- 标签管理：重命名、合并到已有标签、删除标签
- 网站首页为文件夹墙：一级文件夹与未分类画成彩色实体文件夹，袋口探出最近收藏，悬停时扇形展开；顶部「全部」列出全部收藏；有子文件夹的层级先显示子文件夹、再列直属条目
- 网站和 Skills 在当前标签页复用列表，分页模式最多缓存 50 组查询。读取期间保留上一屏，写入或退出后清理缓存
- 网格与列表视图、全选当前结果、批量移动与批量删除
- Skills 搜索：从 skills.sh 按关键词发现技能，查看安装量并打开详情
- Skills 收藏：保存安装命令、仓库与 `SKILL.md` 快照，支持文件夹、标签、备注
- Skills 文件夹：从顶部「文件夹 ▾」浮层逐级进入，进入文件夹后直接展示该文件夹的条目；「发现 Skills」为按需加载的搜索弹窗
- Skills 刷新：单条或批量重新抓取元信息；抓取失败时保留旧快照并标记“信息不完整”
- Skills 支持批量删除、复制安装命令
- 随记 `/memos`：通过独立的“写笔记”和“添加待办”入口按钮记录（Enter 换行，不自动保存），分别保存为笔记与未完成待办；两个入口的正文、标签草稿独立保留。笔记与待办不互相转换，待办可完成、撤销或重新打开，原文始终保留直到手动删除。自动提取来源链接，可选已有主题标签或新建标签，支持编辑、确认删除与转成网站收藏
- 笔记支持置顶与取消置顶：符合当前筛选的置顶笔记独立排在日期组之前，按置顶时间倒序；编辑保留置顶，JSON 备份保留置顶时间。依赖 `0010` 迁移
- 随记支持正文/来源片段搜索、标签及日期组合筛选；其余卡片按创建日期分组，桌面三列、手机单列，鼠标悬浮轻微抬升。月历只显示首条现存记录日至今天，按“待办 / 总数”显示每日与本月记录数；网站、Skills、随记、我的通过底部悬浮 Dock 切换（桌面与手机共用），Dock 内含唯一搜索框（`/`、⌘K / Ctrl+K）与当前页主操作；当前类型的文件夹、标签与视图在顶部导航的悬浮浮层中，文件夹逐级级联到具体收藏项，手机改为底部面板逐级下钻。「我的」独立 `/me` 页面提供账号资料、外观、设置入口、安装指引与安全退出。随记顶部导航提供全部（默认）、笔记、待办（待处理 / 已完成并列成组并显示合计）、今日记录与「标签 ▾」浮层；记录区默认收起为一行，聚焦或有内容时展开。记录框随内容增高并显示字数，内联标签区支持连续选择和明确创建。入口只提醒未完成待办，数量为 0 时隐藏。设置与个人中心沿用本机主题偏好和现有设置逻辑
- 随记标签分为笔记、待办两组：全部/今日用同排分类按钮切换标签，类型视图只显示本组；待处理与已完成共用待办标签，同名标签互不影响。卡片顶部用图标及「笔记 / 待办」标识类型，已完成待办另示状态。记录/编辑只推荐本组标签；顶部「标签」浮层可管理并重命名，改为本组已有名称时合并；有该类型本机记录待上传时先完成同步，不改未提交草稿。
- 随记的视图、标签（全部/今日视图含标签类型）、搜索和日期写入 URL，支持刷新与前进后退；当前标签页按用户缓存最近 50 组列表，命中后后台刷新已加载页，写入或退出时失效。分页和记录草稿不写入 URL，缓存不持久化；日期深链接挂载后按设备时区加载
- 笔记、待办草稿的正文与已选标签分别保存在此浏览器的 localStorage，并按账号隔离；成功存入本机队列后只清除对应草稿，失败保留。退出登录会清除本机全部随记草稿；localStorage 不可用时原位提示，IndexedDB 正常时仍可保存。草稿不加密、不跨设备同步、不进入 JSON 备份
- 新建随记先写 IndexedDB，事务完成就立即展示并可继续输入，随后在随记页后台同步；显示仅本机保存、正在同步、同步失败或已同步云端，失败可重新同步，刷新后恢复未同步队列。队列按账号隔离，退出提醒并保留，重新登录原账号后继续；可导出当前账号的本机未同步 JSON 备份。清除站点数据或删除浏览器配置仍可能丢失未同步内容，本机保存不等于云端备份
- AI 生成备注：备注框内图标一键生成；网站抓正文、Skill 读 `SKILL.md`，生成一句功能提炼；抓取失败或内容不足时直接提示，不让模型猜测，并可就地粘贴正文再生成
- 个人设置：显示名称、头像链接、自定义 Prompt
- 数据导出：设置里一键下载完整备份 JSON（version 2，含全部收藏与随记），或可直接导入浏览器的书签 HTML（只含网站收藏）
- DeepSeek 账户管理：可添加多个账户，保存时校验 Key 并读取可用模型，支持切换当前账户、切换模型、测试与删除
- 密码显示/隐藏、注册确认密码
- PWA 安装：设置内提供安装入口与浏览器菜单指引，添加到桌面或主屏幕后默认进入随记；生产模式下断网重新打开显示公开离线提示，不缓存账号页面

## 技术栈

| 层 | 选型 |
| --- | --- |
| 框架 | Next.js 15 App Router、React 19、TypeScript strict |
| 样式 | Tailwind CSS v4 |
| 数据库 | Supabase Postgres |
| 数据访问 | Drizzle ORM 0.45、`pg` 连接池 |
| 校验 | zod |
| 动效 | motion 15（只从 `motion/react` 引入，`LazyMotion` 异步加载 `domMax` 特性） |
| 抓取 | `fetch` + cheerio |
| 认证 | 自建邮箱密码认证，scrypt 哈希，Session 存库；邮箱验证与重置用一次性 token |

页面、GET Route Handlers 与 Server Actions 运行在 Node runtime。项目不使用 Supabase Auth、不使用 RLS 作为唯一隔离，也不做静态导出。

## 安装到桌面或主屏幕

通过 HTTPS 打开应用，在手机「我的」页或桌面「设置 → 个人资料 → 安装应用」中安装。浏览器提供安装事件时显示「安装应用」按钮；否则展开「查看安装方法」：

- iPhone / iPad：使用 Safari 的「分享 → 添加到主屏幕」；如有「作为 Web App 打开」，保持开启。
- Chrome / Edge：使用地址栏或浏览器菜单中的「安装应用」或「添加到主屏幕」。
- Mac Safari：使用「文件 → 添加到程序坞」。安装选项由系统与浏览器版本决定。

应用名称为「个人收藏夹」，短名称「随记」，安装后默认打开 `/memos`，手机可切换网站、Skill、随记和我的。普通浏览器访问 `/` 仍进入网站收藏。独立应用首次打开可能需要重新登录，沿用原有 30 天 Session；不保证与浏览器共享登录状态。

Service Worker 只在生产模式注册；本机可用 `npm run build` 后 `npm start` 验证（localhost 可测试），`npm run dev` 不新注册。需要与现有开发服务隔离构建目录和端口；曾在同一来源测试过生产版本时，已有 worker 仍可能控制页面，可换独立端口/浏览器配置验证开发模式。

断网重新打开时只显示不含账号内容的提示页，联网后点击「重新连接」。离线页不能查看或新建随记；已打开的随记页仍沿用现有本机保存和页面内同步。安装不提供关页后台上传、离线冷启动录入或云端镜像，不清理本机队列或草稿。更新会等待旧页面关闭后接管，不强制刷新输入中的页面；不要为更新而清除站点数据，以免丢失未同步记录。

## 本地运行

要求 Node.js 20+。仓库根目录的 `.nvmrc` 固定为 `20`，CI 使用同一版本；Vercel 项目设置（Settings → General → Node.js Version）应与之一致，目前尚未核对。先安装依赖：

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
npm run db:migrate -- drizzle/0003_cold_wendigo.sql
npm run db:migrate -- drizzle/0004_pretty_wolf_cub.sql
npm run db:migrate -- drizzle/0005_sudden_storm.sql
npm run db:migrate -- drizzle/0006_overconfident_ronan.sql
npm run db:migrate -- drizzle/0007_same_masked_marvel.sql
npm run db:migrate -- drizzle/0008_fixed_kate_bishop.sql
npm run db:migrate -- drizzle/0009_worried_garia.sql
npm run db:migrate -- drizzle/0010_memo_pins.sql
```

迁移必须按文件名顺序执行，先确认目标数据库；生产库操作需用户批准。`0001` 为 `bookmarks` 与 `folders` 增加分类字段，未执行时 `/sites` 与 `/skills` 都会查询失败；`0002` 创建限流表，未执行时登录、注册与抓取会失败；`0003` 创建 `user_settings`，未执行时设置页会失败；`0004` 创建 `ai_accounts`，`0005` 移除 `user_settings` 中的旧 Key 字段，未执行时 AI 账户与生成会失败。`0006` 移除旧归档列；`0007` 增加邮箱验证与一次性 token；`0008` 加固根级文件夹重名约束；`0009` 创建独立随记表。

`0009` 已于 2026-11-28 经用户授权在生产库执行，表、索引、外键和 `users` 行数均已核验，详见 [数据库迁移记录](./docs/database.md#5-迁移)。记录框标签选择不改变 schema，无需重新生成 `0009`。

`0010_memo_pins.sql` 已于 2026-12-01 05:23（Asia/Shanghai）经用户授权，在当前应用连接的生产库执行，仅为 `memos` 增加可空的 `pinned_at`；列定义与原列表 SQL 已只读核验，缺列错误已解除。其他环境仍须确认目标、取得授权并仅执行尚未应用的迁移，不能重复执行；迁移不会随部署自动运行。实际页面置顶、取消及待办完成/重开的实库写入验收尚未执行，详见数据库迁移记录。

启动开发服务器：

```bash
npm run dev
```

打开 <http://localhost:3000>，会重定向到 `/sites`；使用 `SIGNUP_INVITE_CODE` 中的邀请码注册第一个账号。开发模式没有接真实发信渠道：注册与找回密码的邮件会打印在服务端日志里，页面也直接回显链接，复制到浏览器即可完成验证或重置。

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

连接串优先级为 `DATABASE_URL` → `POSTGRES_URL` → `POSTGRES_URL_NON_POOLING`。代码会移除 `sslmode` 与 `uselibpqcompat`，并以 `rejectUnauthorized: false` 连接 Supabase pooler；连接串中不要再手工追加 `sslmode`。

注册验证与找回密码通过 Resend 发信：`RESEND_API_KEY` 与 `MAIL_FROM` 都存在时，`sendMail` 调用 `https://api.resend.com/emails`，不引入额外依赖；两者缺一时，开发环境退回把整封邮件打印到服务端日志，生产环境则 `mailEnabled()` 返回 `false`，注册与找回提示“邮件服务未配置”。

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
3. 在 Vercel 的 Project Settings → Environment Variables 中配置 `DATABASE_URL`、`SIGNUP_INVITE_CODE` 与 `AI_KEY_SECRET`；Preview 环境也建议单独配置。
4. 数据库迁移不会随部署自动执行。新增迁移后，在本地对同一个数据库执行 `npm run db:migrate -- <迁移文件>`。
5. 部署完成后检查 `/login` 是否可访问，并用一个测试账号验证注册、登录、收藏和退出。

## 项目结构

```text
src/app                         # 路由、根布局、登录页、`/sites`、`/skills`、`/save`、`/memos`、`/me` 与 `/api/export`
src/features/auth               # 注册、登录、退出、页面鉴权
src/features/collection         # 分类共用的分页列表查询 Action
src/features/sites              # 网站收藏与文件夹的 Server Actions、抓取与组件
src/features/skills             # Skills 搜索/抓取、Server Actions 与页面组件
src/features/memos              # 随记 Actions、URL 提取、记录/编辑、标签控件与搜索筛选
src/features/export             # JSON 备份与浏览器书签 HTML 生成
src/features/settings           # 个人资料与 AI 设置、生成备注的 Server Actions 与组件
src/server/ai                   # DeepSeek 客户端、Prompt 构建与 API Key 加解密
src/server/auth                 # scrypt 密码哈希、Session、一次性 token
src/server/mail                 # 邮件发送入口（目前只有开发模式日志实现）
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
| [docs/plans/](./docs/plans/) | 功能路线图与逐项执行清单 |
| [AGENTS.md](./AGENTS.md) | 本仓库的开发规范、验证要求与文档同步规则 |

## 已知限制

- 随记删除为硬删除、无回收站。PWA 提供安装与公开离线提示，未提供离线冷启动录入、关页后台上传或推送；iOS / Android 真机安装仍待验收。
- 随记自动同步需要随记页保持打开；离开页面、关闭浏览器后不保证上传，也不保证断网时重新启动页面。当前只支持新增记录的本机队列，未同步前暂不可编辑、删除、置顶或完成；云端编辑仍需联网。桌面与手机浏览器各存自己的队列，云端确认后可在其他设备读取，尚未进行 iOS / Android 真机验收。
- 未登录直达带筛选参数的随记链接时，现有登录回跳只保留 `/memos`，筛选参数不会恢复；已登录时刷新与前进后退可恢复筛选。本轮未改登录流程。
- 路由缓存与数据更新分开处理。网站与 Skills 的完整列表在挂载或窗口重新聚焦时检查新鲜度，满 30 秒才后台同步。其他设备或标签页的修改不会实时推送。Skill 正文按需读取，在本标签页按账号、条目及版本缓存最多 50 份。
- 限流按 IP 与邮箱计数，IP 优先取 `x-real-ip`、退回 `x-forwarded-for` 最后一跳；伪造请求头只能绕过 IP 维度，邮箱与用户维度仍然生效。
- 邀请码由所有受邀用户共用一个，不是每人独立邀请码。
- 发信依赖 Resend；未配置 `RESEND_API_KEY` / `MAIL_FROM` 时生产环境注册与找回会提示“邮件服务未配置”，开发环境改为把邮件写进服务端日志并在页面回显链接。
- 邮件只有纯文本正文，没有 HTML 模板；发信失败只回可读文案，上游状态与响应体只写服务端日志。
- 验证链接 24 小时有效，重置链接 1 小时有效；同一账号、同一类型只保留最新一封，重新发送会让旧链接失效。
- 未验证邮箱的账号不能登录。存量账号在 `drizzle/0007_*.sql` 迁移里被统一标记为已验证。
- 改密码不重新发邮件验证：账号邮箱已验证，凭当前密码即可修改。
- 根级与非根级文件夹都由数据库唯一索引保证同分类不重名（根级索引 `folders_user_root_name_unique` 只覆盖 `parent_id is null`）。
- `previewSiteAction`、Skills 搜索与详情、书签导入元数据抓取共用每用户 600 次 / 小时的配额；超限时该批请求直接失败。
- 列表每次加载 15 条；批量选择“全部结果”最多覆盖 5000 条，超出时只选择前 5000 条。
- 收藏创建后 URL 不可修改；需要换链接时请删除后重新收藏。
- 书签导入在浏览器本地解析，单文件最大 5MB / 5000 条；元数据抓取按 25 条一批、客户端 2 批并发，每批 8 秒截止、整体最多 60 秒。抓取阶段可随时取消，失败项可单独重试，确认后才写库。大批量导入会明显慢于只导入标题与 URL。
- 图标与封面只保存原始图片 URL，不把图片二进制写入数据库，也不做图片代理或缓存；原站禁止外链或图片过期时可能显示失败。
- “本机浏览器”书签读取依赖服务器进程访问部署主机上的文件系统，本地开发与自托管生产环境可用，部署到 Vercel 时自动禁用；自托管多用户场景下，任何已登录用户都能看到一个白名单目录内的浏览器书签文件，请谨慎开放注册。
- 删除文件夹不会删除其中收藏，收藏会变为未分类。
- 数据导出是完整快照，不分页、不支持按筛选条件部分导出；HTML 只包含网站收藏，Skills 只在 JSON 中。
- 数据导出不包含 AI 账户与 API Key，换设备后需要重新添加账户。
- Skills 数据依赖 skills.sh 与 raw.githubusercontent.com。外部站点不可用时搜索与详情会失败；详情页抓取失败时仍会保存可用部分，并标记为“信息不完整”。
- Skills 的 `SKILL.md` 快照保存在 `bookmarks.meta`，不会自动跟随上游更新，需要手动刷新。
- AI 生成只支持 DeepSeek，使用用户自己添加的账户；模型从 `/models` 读取，默认 `deepseek-chat`。Key 用 `AI_KEY_SECRET` 加密后存库，删除或更换账户需在设置中操作。
- AI 生成每用户限 30 次/小时；添加账户、刷新模型与测试连接同样计入该配额。网站抓取另受 600 次/小时配额限制。
- 外部抓取会把已校验的 DNS 地址固定到连接层，避免 DNS rebinding；网页只允许 `http/https`，图片与仓库链接同样经过协议校验。
- 登录墙、禁止抓取（401/403）、纯客户端渲染或正文少于 80 字的页面无法可靠提炼；此时会提示原因，并可在弹窗里粘贴页面正文再生成，这条路径不再抓取页面。
- 抓取只做一次普通 HTTP 请求，不执行 JavaScript、不使用代理或反爬绕过；知乎、小红书这类返回 403 或空壳 HTML 的站点只能靠粘贴正文。
- 头像只保存图片 URL，不提供文件上传与对象存储；链接失效时显示首字母。

## 安全提醒

- 不要提交 `.env.local`、数据库密码、Supabase service role key、JWT secret 或其他凭证。
- 如果密钥曾出现在提交历史中，应立即在 Supabase 轮换，并同步更新本地与 Vercel 环境变量。
- 本项目只需要 Postgres 连接串、邀请码与 `AI_KEY_SECRET`；`SUPABASE_ANON_KEY`、`SERVICE_ROLE_KEY`、`JWT_SECRET` 不需要配置到 Vercel。
- 所有数据查询都必须带当前用户的 `userId`；新增 Server Action 必须先调用 `requireUser()`。
- `next.config.ts` 为全站下发 CSP、`nosniff`、`Referrer-Policy`、`X-Frame-Options`、`Permissions-Policy`，生产环境追加 HSTS；`/api/export` 另带沙箱 CSP、`nosniff` 与私有缓存头。
