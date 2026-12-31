# 个人收藏夹 · 技术架构

- 版本：v1.9
- 日期：2026-11-29
- 关联：[PRD](./PRD.md)｜[数据库](./database.md)｜[接口](./api.md)｜[设计](./design.md)

## 1. 架构结论

单体 Next.js 应用，部署在 Vercel；页面与 Server Actions 运行在 Node runtime；数据全部存放在 Supabase Postgres。

网站、Skills、Prompts 与术语共用 `bookmarks` 和 `folders`，按 `kind`（`site` / `skill` / `prompt` / `term`）过滤。这样新增分类不需要复制表结构与数据访问层。

随记通过 `/memos` 提供独立记录页，使用 `memos` 表存储不要求 URL 的正文、标签、来源与处理状态，共用既有账号与 Session，不加入 `collectionKinds`。

```text
浏览器
  │ httpOnly Cookie: collection_session
  ▼
Next.js App Router（Vercel / Node runtime）
  ├─ Server Component：校验 Session、读取数据、拼装页面
  ├─ Client Component：筛选、弹窗、选择与交互状态
  ├─ GET /api/*：客户端读取、后台对账与导出
  ├─ Server Actions：认证、数据写入、测试连接与 AI 生成
  └─ /server/ai：DeepSeek 调用、Prompt 构建、API Key 加解密
        │ Drizzle ORM + pg Pool            │ HTTPS
        ▼                                   ▼
Supabase Postgres                    api.deepseek.com
```

关键取舍：

- **不用 Supabase Auth**：需求是邀请码注册与邮箱密码登录，自建认证可避免额外 SDK 与前端会话同步，Session 直接存库，服务端可立即吊销。
- **不用 RLS 作为唯一隔离**：应用只通过服务端连接串访问数据库，所有 repository 方法强制传入 `userId`。RLS 关闭，隔离由代码保证；这要求任何新增查询都必须带归属条件。
- **不用 Edge runtime**：`pg`、`node:crypto`、`node:dns` 都需要 Node runtime。
- **不做静态导出**：页面依赖 Cookie 与实时数据库，必须动态渲染。
- 网站、Skills、Prompts 和术语共用收藏与文件夹表。查询按 `userId` 和 `kind` 限定范围，分类特有信息存放在 `external_id` 与 `meta`。
- **AI 生成走服务端、按用户自带 Key**：浏览器不直接调用 DeepSeek，Key 只在服务端解密使用；用户 Key 用 AES-256-GCM 加密存库，客户端只拿到末 4 位。代价是生成请求占用 Server Action 时长，页面需设置 `maxDuration = 60`。
- **多账户而非单 Key**：每个用户可保存多个 DeepSeek 账户，分别记录可用模型与当前模型，便于切换额度与模型。代价是新增一张表与一层账户解析逻辑。
- **只接 DeepSeek**：固定地址，不做多供应商抽象；模型列表从上游 `/models` 读取而不是硬编码，避免上游调整后失效。用户 Prompt 与生成结果长度都受限，避免长输出拖慢函数。

## 2. 技术选型

| 依赖 | 版本 | 用途 | 选择理由 |
| --- | --- | --- | --- |
| `next` | 15.5.31 | 路由、RSC、Server Actions | App Router 可在服务端完成鉴权与取数 |
| `react` / `react-dom` | 19.1.0 | UI | 与 Next 15 配套 |
| `typescript` | 5.x | 类型 | `strict`，构建前做类型检查 |
| `tailwindcss` | 4.x | 样式 | 与现有设计 token 配合，无需额外 UI 库 |
| `drizzle-orm` | 0.45.4 | ORM | 类型安全、SQL 可控、迁移文件可审阅 |
| `drizzle-kit` | 0.31.11 | 迁移生成 | 从 schema 生成 SQL |
| `pg` | 8.23.1 | Postgres 驱动 | 直接使用连接池，兼容 Supabase pooler |
| `zod` | 4.6.7 | 输入校验 | Server Action 边界统一校验 |
| `undici` | 7.30.5 | 网站抓取 | 自定义连接时绑定已校验的地址 |
| `parse5` | 8.1.1 | HTML 解析 | 网站、正文及 Skills 共享 `src/server/html.ts`，按文档顺序遍历节点，无需 CSS 选择器引擎 |
| `sonner` | 2.0.8 | Toast | 轻量，无额外样式体系 |
| `clsx` + `tailwind-merge` | - | 类名组合 | 处理条件样式与覆盖 |

新增依赖必须在本表登记用途与理由。

## 3. 目录结构与依赖方向

```text
src/app
  layout.tsx              # 根布局、PWA 元数据/Provider、Toaster
  manifest.ts             # 公开 PWA 元数据，统一从 /memos 启动
  globals.css             # 只含 Tailwind 与本地样式 @import
  styles/                 # 按段落拆分的全局样式，见下
  page.tsx                # 重定向到 /sites
  sites/page.tsx          # 网站收藏页，loadCollectionPageData 取首屏
  skills/page.tsx         # 保留查询参数，重定向到 /ai/skills
  ai/skills/page.tsx      # Skills 收藏页
  ai/prompts/page.tsx     # Prompts 收藏页
  ai/terms/page.tsx       # AI 术语库，鉴权后加载 term 首屏
  save/page.tsx           # Bookmarklet 保存页，服务端鉴权并预填
  memos/page.tsx          # 随记页，requirePageUser("/memos") 后取首屏与标签建议
  me/page.tsx             # 个人中心，requirePageUser("/me") 后取当前用户公开资料、四类收藏数与随记统计
  login/page.tsx          # 登录 / 注册页
  api/export/route.ts     # 数据导出（JSON / 浏览器书签 HTML）
  api/{collection,sites,skills,memos,settings}/route.ts  # 受保护的 GET 读取接口

src/features/auth
  actions.ts              # 注册、登录、退出、页面鉴权
  components/auth-form.tsx

src/features/collection
  actions.ts              # 四类收藏的标签写入
  reads.ts                # 完整快照、分页与批量选择 GET
  local-collection.ts     # 内存筛选、分组与排序
  folders.ts              # 文件夹树纯函数
  action-guard.ts         # Action 异常统一转换
  url-state.ts            # 筛选状态解析与序列化
  use-url-state.ts        # 客户端 URL 状态同步
  page-data.ts            # 四类收藏共用首屏取数
  components/
    collection-shell.tsx  # 顶部栏（品牌 ｜ 类型导航 ｜ 视图工具）、路径条与底部 Dock
    shell-config.ts       # 外壳导航配置类型（ShellNavConfig）
    app-dock.tsx          # 底部悬浮 Dock：网站 / AI / 随记 / 我的 + 主操作槽
    folder-nav-menu.tsx   # 顶部「文件夹 ▾」级联浮层与文件夹新建 / 重命名 / 删除
    tag-nav-menu.tsx      # 顶部「标签 ▾」浮层
    use-folder-preview.ts # 浮层与文件夹墙复用分组或分页缓存
    collection-parts.tsx  # 文件夹卡片、选择栏与空状态
    collection-folder-tree.tsx # 可展开文件夹树、预览与加载更多
    collection-cache.ts   # 客户端列表内存缓存、LRU 与请求去重
    folder-picker.tsx
    folder-dialog.tsx
    tag-manager-dialog.tsx
    global-search-modal.tsx # 多分类本地检索与远端补全
    use-collection.ts     # 文件夹导航、选择与批量操作 Hook
    use-collection-dataset.ts # 复用首屏、按账号和分类同步快照
    use-paged-bookmarks.ts # 本地展示窗口与分页回退

src/features/sites
  actions.ts              # 收藏与文件夹的 Server Actions
  preview.ts              # 元信息抓取与 SSRF 防护
  bookmark-import.ts      # 书签文件解析与导入上限
  bookmark-import-parse.ts # 导入：文件读取、解析调用与已存在检查 Hook
  bookmark-import-meta.ts # 导入：页面信息批量抓取
  components/
    collection-view.tsx   # 网站收藏页容器与筛选状态
    folder-wall.tsx       # 首页文件夹墙（本地预览，超限时最多 3 并发）
    bookmark-card.tsx
    bookmark-dialog.tsx
    bookmark-import-dialog.tsx
    bookmark-import-select-step.tsx # 导入：文件选择与预览筛选
    bookmark-import-progress-step.tsx # 导入：抓取结果、写入进度与完成页
    bookmark-import-shell.tsx # 导入弹窗外壳与标题
    import-filter.tsx
    bookmarklet-dialog.tsx # 一键保存书签代码
    quick-save.tsx        # /save 容器，复用新增收藏弹窗

src/features/skills
  actions.ts              # Skills 保存、整理、刷新
  read-skills.ts          # 发现、远程详情、收藏状态与已存正文 GET
  skills.ts               # skills.sh 搜索、详情解析、SKILL.md 抓取与缓存
  components/
    skills-view.tsx       # 页面容器、两个 Tab、抽屉开关与 shell 组装
    skills-library-tab.tsx # 我的 Skills：筛选、批量刷新与选择
    skills-library-list.tsx # 列表、空状态与分页
    skill-discovery.tsx   # skills.sh 搜索、结果列表与详情桥接
    skill-drawer.tsx      # 详情抽屉、保存表单与 AI 生成备注

src/features/prompts
  actions.ts              # 新建、编辑 Prompt，接收术语组合结果

src/features/terms/
  actions.ts              # 新建、编辑与批量导入术语
  compose.ts              # 本地组合模板
  import-parse.ts         # 提炼提示词、JSON / Markdown 解析和速查表导出
  components/             # TermsView、卡包墙、翻牌台、管理列表、组合条与弹窗

src/features/memos
  schema.ts               # zod 校验、状态与每页 20 条常量
  parse.ts                # extractFirstUrl；不解析正文标签
  actions.ts              # 随记创建、编辑、处理、删除
  reads.ts                # 筛选分页、摘要与日期统计 GET
  components/
    memos-view.tsx        # 状态、300ms 搜索、标签筛选、列表、编辑与删除确认
    memo-capture.tsx      # 回车记录正文、来源预览与已选标签
    use-memo-draft.ts     # 按账号/笔记或待办隔离的本机草稿恢复与退出清理
    memo-tag-picker.tsx   # 记录框与编辑弹窗共用的标签选择/新建
    memo-item.tsx         # 正文、来源、标签与行操作

src/features/export
  export.ts               # JSON 备份与 Netscape 书签 HTML 生成

src/features/settings
  actions.ts              # 个人资料、AI Key、Prompt、测试连接与生成备注 Actions
  types.ts                # 客户端可见的设置快照类型
  components/
    settings-dialog.tsx   # 设置弹窗容器、Tab 切换与账户删除确认
    settings-profile-tab.tsx  # 个人资料、外观与 PWA 安装入口
    settings-ai-tab.tsx   # DeepSeek 账户与 Prompt
    settings-security-tab.tsx # 修改密码
    settings-data-tab.tsx # 导出数据
    settings-fields.ts    # 表单共享类名
    user-avatar.tsx       # 账号限定的头像地址、历史外链和加载失败回退

src/features/pwa
  pwa-provider.tsx         # 全局安装事件、独立运行检测与生产 Service Worker 注册
  pwa-install-section.tsx  # 设置内安装按钮、状态及浏览器指引

public
  sw.js                   # 仅公开资源预缓存与文档导航失败回退
  offline.html            # 不含账号信息的独立离线提示页
  icons/                  # 192/512 PNG、maskable 与 Apple 图标

src/server/ai
  deepseek.ts             # DeepSeek 请求、超时与错误映射
  key-crypto.ts           # API Key 的 AES-256-GCM 加解密
  prompt.ts               # 默认 Prompt、正文长度阈值与消息构建

src/server/auth
  password.ts             # scrypt 哈希与校验
  session.ts              # Session 创建、销毁、读取
  token.ts                # 一次性 token 生成与哈希
  rate-limit.ts           # Postgres 固定窗口限流与抓取配额

src/server/mail
  mailer.ts               # Resend 发信与开发模式回显控制

src/server/db
  client.ts               # pg Pool 与 Drizzle 实例
  connection.mjs          # 应用、Drizzle 与脚本共用的连接与证书校验策略
  backup.ts               # 同一只读事务读取本次下载所需的数据
  schema.ts               # 表定义
  bookmarks.ts            # 收藏的增删改查、列表、计数与导出；兼容导出 Folder、importBookmarks
  memos.ts                # 随记 CRUD、筛选分页、计数、listMemoTags 与 exportMemos，均带 userId
  bookmark-import.ts      # 书签批量导入（含文件夹路径解析与冲突重试）
  terms-import.ts         # 术语批量导入事务、领域路径复用与冲突处理
  folders.ts              # 文件夹 CRUD、子树查询、重名检查；getCollectionOverview 一次返回文件夹计数、未分类数与统计
  tags.ts                 # 标签列表、重命名、删除
  stats.ts                # 统计卡片“本周”起点 weekStart()
  users.ts                # 账号读取、创建与验证/密码更新
  auth-tokens.ts          # 验证与重置 token 的签发与消费
  ai-accounts.ts          # DeepSeek 账户、当前账户与模型读写
  user-settings.ts        # 个人资料、Prompt 与公开设置快照

src/lib
  kinds.ts                # 分类定义与分类元数据
  format.ts               # 日期、安装量等展示格式化
  validation.ts           # URL 归一化、私有地址判断
  utils.ts                # cn()
  motion.ts               # 弹簧参数（spring / springSnappy）与 motion 特性懒加载
  page-cache.ts           # 按业务域创建分页缓存、请求合并与失效版本
  refresh-pages.ts        # 分组并发调度，按输入顺序返回
  use-dataset.ts          # 服务端快照、局部更新和跨页失效
  keyword-matcher.ts      # 收藏与随记共用的关键词匹配
  skill-meta.ts           # Skill 元数据运行时校验
  term-meta.ts            # 术语元数据校验、宽容解析与去重键归一化

src/components
  icons.tsx               # 共享 SVG 图标
  confirm.tsx             # 通用删除确认框
  hover-menu.tsx          # 悬停意图浮层（手机为底部面板）
  cascade-menu.tsx        # 多级级联菜单（手机逐级下钻）
  topbar-search.tsx       # 全站唯一的搜索框，位于 Dock（提交式 / live，`/` 与 ⌘K 聚焦，手机收为图标）
  primary-action.tsx      # 每页唯一的主操作按钮 + ▾ 次操作菜单
  motion-provider.tsx     # LazyMotion（strict）+ MotionConfig reducedMotion="user"
  lazy-dialog.tsx         # 弹窗按需加载与可选空闲预取
  use-media-query.ts      # 媒体查询订阅（服务端与首次水合为 false）
```

`src/app/styles/` 按原 `globals.css` 的段落顺序拆分，`@import` 顺序即层叠优先级：

| 文件 | 内容 |
| --- | --- |
| `tokens.css` | `@theme`、浅色 / 深色 token 与主题选择 |
| `base.css` | 基础元素、焦点环、`skip-link`、reduced-motion、动画 keyframes 与工具类、滚动条 |
| `layout.css` | 页面背景、顶栏骨架、内容区留白、共享行样式、个人中心 |
| `topbar.css` | 位置区、搜索框、主操作与 ▾ 菜单 |
| `shell.css` | 顶部类型导航、路径条、底部 Dock、悬浮 / 级联菜单、发现弹窗、随记收起式记录区 |
| `wall.css` | 网站首页文件夹墙 |
| `controls.css` | 工具栏、按钮、表单控件、Tooltips |
| `collection.css` | 文件夹带、收藏卡片、列表行、选择栏、空状态 |
| `overlays.css` | 弹窗与抽屉 |
| `skills.css` | Skills 搜索、列表与切换器 |
| `auth.css` | 登录页 |
| `memos.css` | 随记快速记录、日期分组与响应式独立卡片，复用全局 token |
| `markdown.css` | Markdown 编辑与阅读 |
| `prompts.css` | 提示词网格、卡片与弹窗 |
| `terms.css` | 术语卡包、翻牌台、管理列表、组合条与弹窗 |

`globals.css` 只保留 `@import "tailwindcss";`、上述本地 `@import`，以及必须排在最末的 reduced-motion 覆盖块。

依赖方向：

```text
app → features → server/db
app → server/auth
features → lib
server → lib
components/icons ← 任意层
```

禁止：

- `server/db` 反向依赖 `features` 或 `app`
- `lib` 依赖 React、Next 或数据库
- 客户端组件直接导入 `server/db` 的运行时模块；只允许 `import type`

## 4. 认证与会话

### 4.1 注册与邮箱验证

1. 读取 `SIGNUP_INVITE_CODE`，为空则直接拒绝；`mailEnabled()` 为 `false` 时返回“注册暂未开放：邮件服务未配置”。
2. zod 校验邮箱、密码、确认密码与邀请码。
3. 比较两次密码，不一致直接返回，不计入任何配额。
4. 邀请码不一致时按 IP 扣减 `register-invite` 配额（20 次 / 小时）后返回“邀请码不正确”；输错邀请码不占用建号额度。
5. 查询邮箱是否已存在；已存在直接返回“该邮箱已注册”，不计数。
6. 真正建号前才按 IP 扣减 `register-ip` 配额（10 次 / 小时，只统计实际创建的账号），超额返回限流文案。
7. 使用 scrypt 生成密码哈希，插入 `users`，`email_verified_at` 留空。
8. 签发 `verify_email` token（24 小时）并发送验证邮件，返回“去邮箱验证”面板与待验证邮箱；没配发信渠道时同时回显链接。链接里会带上注册时的 `next`，验证后直接回到原路径。发信失败时账号保留、面板照常渲染错误与重发按钮。
9. 用户打开邮件链接进入 `/verify?token=…`，页面只展示一个确认按钮；点击后 `verifyEmailAction` 用 `DELETE … RETURNING` 原子消费 token，写入 `email_verified_at`，创建 Session 并跳转 `next` 或 `/`。
10. token 不存在、类型不符或已过期时跳转 `/verify?state=invalid`，页面提供重新发送表单；重新发送会先删掉该用户同类型的旧 token。

### 4.2 登录

1. 按 IP 扣减 `login-ip` 配额，再按邮箱扣减 `login-email` 配额。
2. 邮箱规范化后查询用户。
3. 用户不存在与密码错误返回同一句“邮箱或密码不正确”，并等待 300ms，避免枚举。
4. `email_verified_at` 为空时返回“邮箱尚未验证”，不创建 Session。
5. 成功后清零该邮箱的失败计数，创建 Session 并跳转 `/`。

### 4.3 找回密码

1. `/forgot` 提交邮箱，按 IP 与邮箱分别扣减 `reset-send-ip` / `reset-send-email` 配额。
2. 无论邮箱是否存在都返回同一句“如果该邮箱已注册，重置链接已发送”，避免枚举。
3. 存在账号时签发 `reset_password` token（1 小时）并发送邮件。
4. `/reset?token=…` 提交新密码，先校验长度与两次一致，再原子消费 token。
5. 消费成功后更新 `password_hash`、写入 `email_verified_at`、删除该账号全部 Session，跳转 `/login?reset=1`。

### 4.4 修改密码

设置 → 安全里凭当前密码改密码：`changePasswordAction` 先 `requireUser()`，按用户扣减 `change-password` 配额（10 次 / 10 分钟），再读取账号、用 `timingSafeEqual` 校验当前密码，然后更新哈希并删除该账号未使用的验证 / 重置 token。当前设备保持登录，其它设备的 Session 保留。

### 4.5 发信渠道

`src/server/mail/mailer.ts` 是唯一的发信入口，`sendMail({ to, subject, text })` 是接入点。生产实现调用 Resend 的 HTTP API（`POST https://api.resend.com/emails`），用原生 `fetch`，不引入邮件库。

配置来自两个环境变量：`RESEND_API_KEY` 与 `MAIL_FROM`。

| 配置情况 | `mailEnabled()` | `sendMail` 行为 |
| --- | --- | --- |
| 两个变量都存在 | `true` | 调 Resend 发送；正文为纯文本 |
| 缺任一个，非生产环境 | `true` | 日志只提示未发信，Action 把链接回显给开发页面（`devLink`） |
| 缺任一个，且是生产 | `false` | 抛 `MailError("邮件服务未配置")`；注册、找回返回可读提示 |

- 超时 8 秒，用 `AbortController` 中断；网络错误统一映射为“邮件发送失败，请稍后重试”。
- 上游失败时按状态码映射提示。401/403 为鉴权失败，422 为发件地址未验证，429 为发信过于频繁。日志只记录上游状态码，不记录邮件、响应体或链接。
- 注册流程把 `MailError` 的文案直接展示（账号刚创建，不涉及枚举）；重新发送验证与找回密码仍然只回中性提示，发信失败不改变响应，避免账号探测。
- 邮件正文只包含链接，不含密码或其它凭证；发件域名必须已在 Resend 验证。
- 链接的站点地址依次取 `APP_URL` → `VERCEL_URL` → （仅非生产）`Host` 头；生产环境三者都没有时抛 `MailError("站点地址未配置")`，不会让请求头决定收件人点开的域名。
- 页面上的 `devLink` 只在 `mailConfigured()` 为 `false` 时返回；一旦接上 Resend，链接只出现在邮件里，避免任何人都能在页面上直接拿到验证或重置链接。

### 4.6 Session

| 项 | 值 |
| --- | --- |
| Cookie 名 | `collection_session` |
| Cookie 内容 | 32 字节随机值的 base64url 编码 |
| 数据库存储 | token 的 SHA-256 十六进制 |
| 有效期 | 30 天 |
| 属性 | `httpOnly`、`sameSite=lax`、生产环境 `secure`、`path=/` |
| 清理 | 每次创建 Session 时删除所有已过期 Session |

读取流程：Cookie → 哈希 → `sessions` 联表 `users` → 校验 `expiresAt > now()` 且 `email_verified_at` 非空。无效、过期或邮箱未验证均视为未登录。

### 4.7 页面与 Action 鉴权

- `requirePageUser(nextPath?)` 在未登录时跳转至登录页并携带合法的站内目的地。收藏与随记使用对应的 URL 解析与序列化逻辑保留有效筛选。`src/lib/return-path.ts` 在 500 字符上限内优先保留页面与非搜索筛选，快速保存优先保留完整 URL。
- 登录页读取并校验 `next` 后传给 `AuthForm`；登录与注册 Action 使用同一校验函数，拒绝 `//`、反斜杠与控制字符，避免开放重定向。
- 受保护的 Server Action：`requireWritableUser(expectedUserId)` 先调用 `requireUser()` 并核对页面账号，再拒绝只读演示写操作，未登录抛出 `UNAUTHENTICATED`，由 `src/features/collection/action-guard.ts` 的 `guard()` 转成 `{ ok: false, code: "UNAUTHENTICATED", message }`。业务 Action 的异常经该文件统一处理；未知错误日志只记录代码内的 `[scope]` 与固定 `{ code: "UNKNOWN" }`，不记录原始异常、message、SQL、参数或 cause，返回客户端只保留可读文案与可选 `code`。
- 客户端的 `expectedUserId` 只用来发现账号切换，查询始终以当前会话身份为准。退出绑定页面账号，其他标签页的 `SessionBoundary` 收到对应的存储事件后撤下旧页面。存储通知不可用时，服务端检查仍生效。账号不一致时保留输入，提示先复制再刷新。
- 网站、Skill、Prompt 和随记编辑表单随请求传入打开时的可编辑字段 `original`。更新语句原子比较原值或已提交的目标值，冲突时保留表单。随记的置顶时间和完成状态独立更新。个人资料按变动字段检查，昵称保存不重写未改动的头像。
- 外部抓取接口（`previewSite`、Skills 搜索与详情）同样先调用 `requireUser()`，再按用户扣减抓取配额；新增抓取入口必须复用鉴权与配额检查。
- AI 生成 Action 先 `requireUser()`，再读取并解密当前用户的 Key、扣减 `ai-user` 配额；设置类 Action 同样只读写当前 `userId` 的 `user_settings`，Key 永不下发。
- 数据层：所有查询与写入都带 `userId`，删除与更新使用 `(id, userId)` 双条件。

### 4.8 限流与抓取配额

限流使用 Postgres 固定窗口计数表 `rate_limits`，键为 `(bucket, key)`，每次请求原子地插入或累加；Vercel 多实例共享同一份计数，不依赖单机内存。

| 桶 | 维度 | 限制 | 说明 |
| --- | --- | --- | --- |
| `login-ip` | 客户端 IP（`x-real-ip`，退回 `x-forwarded-for` 最后一跳） | 30 次 / 10 分钟 | 覆盖同一个出口 IP 的暴力尝试 |
| `change-password` | 用户 id | 10 次 / 10 分钟 | 限制凭 Session 猜当前密码 |
| `login-email` | 规范化邮箱 | 10 次 / 10 分钟 | 成功登录后清零，避免误伤正常用户 |
| `register-ip` | 客户端 IP | 10 次 / 小时 | 只统计实际创建的账号；格式错误、密码不一致、邮箱已存在都不计数 |
| `register-invite` | 客户端 IP | 20 次 / 小时 | 输错邀请码的次数，单独计数，避免无限猜码又不误伤建号额度 |
| `verify-send-ip` | 客户端 IP | 10 次 / 小时 | 重新发送验证邮件 |
| `verify-send-email` | 规范化邮箱 | 3 次 / 小时 | 防止向同一邮箱轰炸 |
| `reset-send-ip` | 客户端 IP | 10 次 / 小时 | 申请重置链接 |
| `reset-send-email` | 规范化邮箱 | 3 次 / 小时 | 防止向同一邮箱轰炸 |
| `fetch-user` | 用户 id | 600 次 / 小时 | 所有外部抓取共用；导入元数据按条目数计费 |
| `ai-user` | 用户 id | 30 次 / 小时 | 网站与 Skill 的 AI 生成共用；测试连接不计入 |

- 登录失败额外等待 300ms 再返回，降低脚本尝试速度；成功与失败提示一致，不泄露账号是否存在。
- 超过限制时返回“尝试过于频繁，请 N 分钟后再试”，不暴露内部计数。
- 计数窗口按 `window_start` 固定长度滚动；每小时清理一次超过 24 小时的记录。
- 客户端 IP 优先取平台设置的 `x-real-ip`，没有时取 `x-forwarded-for` 的最后一跳（代理追加的那个）；仍属尽力而为，邮箱与用户维度不受影响。
- 抓取配额不区分入口，`previewSite`、`fetchImportMeta`、Skills 搜索、详情与刷新都会扣减；超限返回“请求过于频繁，请稍后再试”。

## 5. 关键流程

### 5.1 新增收藏

```text
用户粘贴 URL
  → previewSite（可选，需登录）
      → 校验协议与 DNS
      → fetch（手动重定向，最多 3 次）
      → 限制 2MB
      → parse5 解析
      → 返回预填数据
  → 用户确认
  → createBookmarkAction
      → zod 校验
      → normalizeUrl
      → 查询同账号、同分类、同 URL
      → 插入 bookmarks
      → revalidatePath("/sites")
```

编辑已有收藏时，「重新读取」复用 `previewSite` 重新抓取，只更新表单；用户点击保存后才写入。

### 5.1.1 Bookmarklet 一键保存

```text
侧栏「一键保存」
  → 读取 window.location.origin，生成 javascript: 书签代码
  → 用户复制代码并保存为浏览器书签
  → 在第三方页面点击书签
      → 打开 /save?url=<当前地址>&title=<当前标题>
      → requirePageUser("/save?...")；未登录跳 /login?next=...
      → 登录 / 注册成功后 safeNextPath 校验并回跳
      → /save 复用 BookmarkDialog，预填标题与链接
      → createBookmarkAction 保存
      → 成功或取消后进入 /sites
```

书签代码只读取当前页面标题与地址，不向第三方页面注入脚本或读取其他数据。

### 5.2 Skills 保存与刷新

```text
搜索 Skills
  → readSkillSearch
      → requireUser
      → GET https://www.skills.sh/api/search?q=<query>&limit=100
      → 校验 source 与 skillId 格式，过滤非法条目
  → 用户打开详情
  → readSkillDetail
      → 命中 5 分钟内存缓存则直接返回（仅缓存完整详情）
      → GET https://www.skills.sh/{source}/{skillId}
      → parse5 解析 JSON-LD、安装命令、仓库、Stars 等
      → 优先 GET raw.githubusercontent.com/{source}/main/skills/{skillId}/SKILL.md
      → raw 失败时回退到详情页预览片段
      → 页面抓取失败或只得到没有详情的维护页时返回 partial: true，并保留可用的 SKILL.md
  → saveSkillAction
      → 校验 source/skillId 与文件夹归属（kind = "skill"）
      → 以 source/skillId 查询 external_id
      → 已存在时核对原整理信息，更新文件夹、标签、备注，详情不完整时保留旧快照
      → 不存在则插入 bookmarks(kind = "skill", external_id = source/skillId)
```

刷新使用同一套抓取函数并强制绕过缓存；单条刷新与批量刷新（最多 200 条、并发 3）失败时保留旧快照。

发现搜索关键词限定为 2–80 字符。历史按账号分别保存在本机 `collection.skill-search-history:<userId>`，未记录归属的旧历史不再读取。切换“只看信息不完整”时清除不再可见的选择。

| 约束 | 值 |
| --- | --- |
| 请求超时 | 10 秒 |
| 重定向 | `redirect: "error"`，上游重定向直接失败 |
| 响应体 | 流式读取，最多 2MB，超限取消 |
| 详情缓存 | 进程内 5 分钟，最多 50 条；`partial` 结果不缓存 |
| 搜索结果数量 | 请求上游 `limit=100`，过滤非法条目后全部展示，当前不做客户端截断 |
| 标识符校验 | `source` 必须为 `owner/repo`，`skillId` 为单段；两段都拒绝 `.`、`..`，只允许字母、数字、点、下划线与连字符 |
| 详情链接 | 只接受 `https://www.skills.sh/<owner>/<repo>/<skillId>`；保存时与 `source`/`skillId` 重新拼出的地址逐字比对 |
| 仓库链接 | 只接受 `https://github.com/<owner>/<repo>` |
| 失败降级 | 详情页失败返回 `partial: true`；`SKILL.md` 失败返回 `null` |

外部请求只允许固定的 skills.sh 与 raw.githubusercontent.com 地址，不接受客户端传入任意 URL。

### 5.3 URL 归一化

`normalizeUrl` 的执行顺序：

1. `trim` 后交给 `new URL`，失败返回 `null`。
2. 只允许 `http:` 与 `https:`。
3. 清空 hash。
4. 域名转小写并去掉开头的 `www.`。
5. 清空 username 与 password。
6. 删除 `utm_*`、`fbclid`、`gclid`、`ref`、`spm` 参数。
7. 去掉路径末尾斜杠。
8. 去掉字符串末尾斜杠。

因此 `https://www.example.com/a/?utm_source=x#top` 与 `https://example.com/a` 会被判为同一条。

### 5.4 元信息抓取与 SSRF 防护

每一跳重定向都会重新执行完整校验，而不是只校验首个 URL。

| 防护 | 实现 |
| --- | --- |
| 协议 | 仅 `http` / `https` |
| 主机名 | 拒绝 `localhost`、`*.localhost`、`0.0.0.0` |
| IPv4 | 拒绝 `0/8`、`10/8`、`127/8`（含 `127.1` 等缩短写法）、`169.254/16`、`172.16/12`、`192.168/16`、`100.64/10`、`192.0.0/24`、`192.0.2/24`、`198.18/15`、组播与保留段 |
| IPv6 | 拒绝 `::1`、`::`、`fc00::/7`、`fe80::/10`，并递归检查 `::ffff:` 映射地址 |
| DNS | `lookup(hostname, { all: true })`，任一地址为私有即拒绝 |
| 连接绑定 | 把校验通过的 IP 交给 `undici` 自定义 `lookup`，连接不会重新解析 DNS。按 [Node.js 的回调约定](https://nodejs.org/docs/latest-v24.x/api/dns.html#dnslookuphostname-options-callback)，`all: true` 时返回只含该地址的数组，其他情况返回单个地址和地址族 |
| 重定向 | `redirect: "manual"`，最多 3 次，每跳重新校验主机与 DNS |
| 超时 | 8 秒 `AbortController` |
| 体积 | 流式读取，超过 2MB 立即取消 |
| 内容类型 | 仅 HTML 或 `text/plain` |
| 编码 | 按响应头 `charset` → `<meta charset>` → UTF-8 解码；GBK / GB18030 页面不再乱码 |
| 凭据 | 归一化时清除 URL 内嵌账号密码 |

抓取失败按上游状态与网络错误码映射成可读文案：401/403 提示目标站点拒绝访问，404 提示页面不存在，429 提示站点限流，5xx 提示站点不可用；`ENOTFOUND` / `EAI_AGAIN`、`UND_ERR_CONNECT_TIMEOUT`、`ECONNREFUSED`、`ECONNRESET` 与证书错误分别给出对应原因。请求头只带 `accept`、`accept-language` 与项目 UA，不伪造浏览器指纹，也不做代理或反爬绕过。

DNS rebinding 窗口已通过自定义 `lookup` 绑定关闭：连接只使用校验时解析出的地址，校验后 DNS 变化不会改变本次请求目标。上游在连接前更换记录时表现为抓取失败，而不是访问新地址。

### 5.5 文件夹删除

`deleteFolder` 只对当前用户、分类、目录 ID 和确认时的原名称执行条件删除。`folders.parent_id` 的级联外键删除子树，`bookmarks.folder_id` 上的 `ON DELETE SET NULL` 保留所有收藏并移到未分类。操作不再需要先读完整目录树。

删除确认框通过 React portal 挂载到 `document.body`。创建、改名期间禁用重复提交。改名在同一条 SQL 核对用户、分类、目录 ID 和原名，允许重试相同的新名。目标被改名或删除时提示刷新，不再报告成功。根级与非根级重名由数据库唯一索引处理，通过 `guard()` 映射为用户可读的错误。

收藏与随记由页面加载首屏数据，页内筛选优先使用客户端已有数据。需要分页时显示等待状态，避免把已失效的请求结果写入新筛选。

### 5.6 浏览器书签导入

```text
选择浏览器导出的书签文件
  → 浏览器通过 File.text() 读取，不开放服务器文件读取接口
  → parseBookmarkFile（Netscape HTML 或 Chromium JSON）
      → 限制 5MB / 5000 条 / 1000 个文件夹 / 8 层
      → 展平为 { folderPath, title, url }
      → normalizeUrl、文件内去重、统计文件夹
  → checkExistingUrls（按当前账号、kind = "site" 查重，服务端每 1000 条分块）
  → 预览（不写库）
  → 可选勾选“读取页面信息”（默认关闭）
  → 可选：每批至多 25 条调用 fetchImportMeta，客户端 2 批并发
      → 并发 4，单批共享 8 秒截止时间
      → 进度按已完成条目数显示，可取消
  → 确认页：展示成功/失败数量，可只重试失败 URL
  → 用户确认导入
  → 按条数与体积拆分，顺序调用 importBookmarksAction
      → requireWritableUser(expectedUserId) 与 zod 校验
      → 再次 normalizeUrl，不信任客户端
      → 事务内查询库中已有 URL，过滤重复
      → 按层级创建文件夹，同名并发创建时复用数据库中同级目录，无法定位父级则中止该批
      → 分批 insert bookmarks，onConflictDoNothing
      → 返回 created / skipped / foldersCreated
  → 有写入的批次由 Action 的 revalidatePath 随响应带回刷新后的页面
  → 结束或中途失败后 clearCollectionCache()，经 onImported 调用列表 reload()
  → 仅当请求本身抛错（网络中断等）时额外 router.refresh() 做最终对账
```

文件由浏览器解析，预览阶段只提交网址给本站查重。勾选读取页面信息后，服务器才会访问相应站点。

- [Next.js Server Actions 默认请求体上限](https://nextjs.org/docs/15/app/api-reference/config/next-config-js/serverActions)为 1 MB。客户端每批最多 200 条、JSON 数据至多 768 KiB，为框架封装留余量。
- 解析结果分块提交，避免单个请求携带数千条记录与长时间占用函数。

`importBookmarksAction` 每批最多 200 条，客户端按顺序调用；任一批失败时保留已成功批次并提示错误，不自动回滚前面的批次。

元数据抓取是可选项，默认关闭。`fetchImportMeta` 每批最多 25 条、服务端并发 4，并为整批设置 8 秒总截止时间；`fetchSitePreview` 每次请求的超时取 `min(8s, 剩余时间)`，超时后整批剩余条目按失败处理。客户端同时运行 2 个批次，并为整个抓取阶段设置 60 秒总时限，超出后不再发起新批次，剩余条目按失败处理。这样把单次读取的耗时限制在 Vercel 函数时长边界内，同时把网络等待重叠起来。

批量抓取复用 `previewSite` 的 SSRF 校验：只允许 `http/https`、逐跳校验重定向、拒绝私有地址、限制响应体大小。抓取完成后不直接写库，而是进入确认页；用户可只重试失败 URL，重试后仍失败时提示按标题与 URL 导入并稍后手动补全。每次调用按条目数扣减用户抓取配额，超限时整批返回失败，不发起网络请求。

新抓取的网站只保存图标 URL，`coverUrl` 为空，不向 Supabase Storage 上传图片。浏览器按需从图标来源加载，使用 `no-referrer`，公开域名的图标失败后会尝试 DuckDuckGo 和 Google 的图标服务。这两家服务可见该站点域名。图标不可用时展示名称首字。

`findExistingUrls` 对 URL 先去重，再按每 1000 条分块查询，避免单条 SQL 的 `IN` 参数过多。

文件夹创建在事务内按深度批量插入；`folders_user_kind_parent_name_unique` 对根级 `NULL` 不生效，因此代码用 `(parentId, name)` 映射在应用层去重。

### 5.7 标签整理

- 标签不单独存表，直接保存在 `bookmarks.tags` 数组中；统计由 `unnest(tags)` 聚合得到。
- 重命名与合并共用一条 SQL：`array_replace(tags, from, to)` 后按首次出现顺序去重并截断到 8 个，只更新包含 `from` 的行。
- 删除标签使用 `array_remove(tags, name)`，只移除标签，不删除收藏。
- 标签不单独存表，因此不存在“未被引用的标签”；写入时已去空白、去重并截断到 8 个，不另外提供批量清理操作。
- 标签操作只作用于当前 `(userId, kind)`，完成后通过 `collectionKindMeta[kind].route` 刷新对应分类。

### 5.8 AI 生成备注

```text
设置
  → updateProfileAction / updateAiPromptAction
      → requireUser + zod
      → saveProfile / saveAiPrompt（user_settings 按 user_id upsert）
  → addAiAccountAction
      → requireUser + zod
      → GET https://api.deepseek.com/models 校验 Key 并读取可用模型
      → 默认模型优先 deepseek-chat，否则取第一个
      → Key 用 AI_KEY_SECRET 做 AES-256-GCM 加密后写入 ai_accounts
      → 第一个账户自动设为 user_settings.ai_active_account_id
  → deleteAiAccountAction / setActiveAiAccountAction / updateAiModelAction
  → refreshAiModelsAction：重新读取模型列表并回退到可用模型
  → testAiAccountAction：用该账户的 Key 与模型调用一次最小请求

生成（网站）
  → generateSiteIntroAction(url | { url, content })
      → normalizeUrl，解析当前账户并解密 Key，扣减 ai-user 配额（30 次 / 小时）
      → 有 ≥80 字的 content：直接用该正文，不抓取、不扣 fetch-user 配额
      → 否则扣减 fetch-user 配额（600 次 / 小时）
      → fetchSiteContent：复用 SSRF 抓取，按 charset 解码，去掉 script/style/nav 等，取 main / article / body 正文
      → description + 正文不足 80 字：直接报错，不调用模型
      → buildIntroMessages（正文截断 6000 字）+ generateIntro(当前模型)
      → 模型因 token 上限返回空正文时，以更大上限重试一次

生成（Skill）
  → generateSkillIntroAction({ source, skillId })
      → 校验 source / skillId 格式，解析当前账户并解密 Key，扣减 ai-user 配额
      → 读取当前用户已保存的 Skill 快照（meta.skillMd / 简介 / 安装命令）
      → 没有 skillMd 时扣减抓取配额并重新调用 fetchSkillDetail
      → 内容不足 80 字：直接报错，不调用模型
      → buildIntroMessages（正文截断 8000 字）+ generateIntro(当前模型)

返回
  → 结果只填入备注输入框，不写库；用户保存收藏后才持久化
  → 模型回复以“信息不足”开头时按错误处理，不填入备注
```

| 约束 | 值 |
| --- | --- |
| 提供方 | 固定 `https://api.deepseek.com`，不接受客户端传入地址 |
| 账户与模型 | 每用户可存多个账户；模型来自 `/models`，默认 `deepseek-chat` |
| 请求参数 | `temperature: 0.3`、`max_tokens: 160`、非流式 |
| 超时 | 生成 30 秒、模型列表 15 秒；页面与保存页设置 `maxDuration = 60` |
| 输入长度 | 网站 6000 字、Skill 8000 字，最少 80 个非空白字符 |
| 输出清洗 | 去掉代码围栏、引号与“介绍：”前缀，压缩空白，截断 200 字 |
| 错误映射 | 401 Key 无效、402 余额不足、429 上游限流、5xx 服务不可用；不把上游响应原文返回客户端 |
| 密钥缺失 | 未添加账户或 `AI_KEY_SECRET` 不可用时拒绝生成，提示到设置中处理 |

防编造分两层：服务端在调用模型前检查正文长度，Prompt 要求“只依据给定内容、不得推测、信息不足时只回复：信息不足”，返回后再次识别该标记并转成错误。因此抓取失败或正文缺失不会产生“看起来合理”的备注。

### 5.9 AI 术语库

- **存储与鉴权**　`/ai/terms` 复用 `bookmarks`、`folders` 和非空 `external_id` 的部分唯一索引，无新增表或迁移。写入经 `guard`、`requireWritableUser` 和 Zod，按会话用户与 `kind = "term"` 隔离。单条保存先验证领域归属，再以 `normalizeTermKey(title, meta.en)` 查重。
- **卡包与检索**　`toCollectionQuery` 对术语领域始终展开子树。完整快照按当前排序把每条术语归入所属一级卡包，用分组长度计数，翻牌可访问全部匹配条目。分页时直接使用 `getCollectionOverview` 的一级领域子树总数，复用第一页缓存展示预览，翻至已加载的最后三张时预取下一页。未分类使用独立计数。搜索、标签或 `all=1` 进入管理列表，卡包内管理用 `view=list` 记录。顶栏全局搜索和详情相关词通过相同的回调提交跨领域查询。全局搜索与术语列表共用 `termMatchHint` 展示别名等匹配字段。分页查询期间保持顶栏可用，隐藏上一组结果，避免操作过期条目。
- **离线组合**　`TermsView` 按账号重建，按条目 id 保留跨卡包选用，删除成功后移除相应项。`composeTermsPrompt` 在浏览器内组合，不调用模型。保存时调用 `createPromptAction` 写入 `kind = "prompt"`，服务端重新校验 `/ai/prompts`，客户端清除收藏缓存并广播该账号的 `prompt` 变更。
- **批量导入**　客户端解析 JSON 或 Markdown，按输入顺序对勾选项查重，与已知条目比对后预览。指定统一领域时由当前文件夹树生成完整路径，默认沿用各条输入的路径。`importTermsAction` 校验 1–100 条记录并重算去重键。`importTerms` 在一个事务中保留每个键的第一条，按用户和分类查重，仅为待写入项逐层复用或创建领域。新增批量插入并跳过并发冲突，覆盖按条目 id、用户、分类和原键更新，未提供路径时保留原领域。提交后刷新 `/ai/terms` 和客户端列表、概览。

## 6. 数据访问约定

- 数据访问方法通过参数或输入对象接收会话中的 `userId`，不接受由客户端直接决定的归属。
- 分类查询同时带 `kind`；文件夹、标签、统计与去重都按 `(userId, kind)` 隔离。
- 更新与删除必须同时匹配 `id` 与 `userId`。
- 文件夹父级在创建前校验属于同一用户且 `kind` 相同。
- 列表查询先按 `userId` 与 `kind` 过滤，再叠加文件夹、标签、关键词与信息完整性条件。
- 列表查询统一支持 `limit` / `offset`；`countBookmarks` 复用同一组条件返回总数，`listBookmarkIds` 返回筛选结果的全部 id（上限 5000）。
- 排序支持 `recent`、`oldest`、`title`、`updated` 与 `installs`（读取 `meta.installs`）；每种排序都以 `id` 作为稳定次序的次级键，避免翻页时条目跳动。
- 关键词使用 `ilike` 匹配标题、摘要、备注、URL、站点名、标签以及 Skills 的 `meta.source` / `meta.skillId`。术语另匹配 `meta` 的 `en`、`aliases`、`whenToUse`、`caution`、`related` 与 `example`，本地检索覆盖相同字段。
- 时间字段在数据库为 `timestamptz`，返回给客户端时转为 ISO 字符串。
- `user_settings` 以 `user_id` 为主键，所有读写都带当前 `userId`；`ai_accounts` 的读写同样带 `userId`，删除使用 `(id, userId)`。
- 页面初始设置只含显示名称、头像地址。头像字节由受保护的 `/api/avatar` 读取。AI 设置按需加载 Prompt 和账户摘要，不返回密文、密钥或头像文件。
- `readBackup(userId, format)` 在一次 `REPEATABLE READ` 只读事务中依次读取该账号的文件夹、收藏及已同步随记。HTML 只读网站及其文件夹。事务结束后再生成下载流，不占用数据库连接等待浏览器接收。

## 7. 渲染与状态

随记本机队列按当前账号索引读取并逐条校验，异常项不上传、不移除。顶栏「立即同步」通过恢复流程重试所有正常项，不必等退避结束。独立本机备份沿用 `version: 1` 和 `records`，有可恢复的异常项时另附 `damagedRecords`，只提取能确认归属的文字字段及标签。无法确认归属时警告并跳过。标签批量重命名前仍需保证整个队列可读。

手机四项底部导航与 `/me` 个人中心已经接入当前应用；需求与边界见[手机导航需求](./features/mobile-navigation/REQUIREMENTS.md)、[技术设计](./features/mobile-navigation/TECH_DESIGN.md)和[实施计划](./plans/plan-2026-12-03-1224.md#第二阶段手机四项导航与个人中心实施中)。

- 新建随记采用本机优先队列：`local-outbox.ts` 使用原生 IndexedDB 数据库 `pc.memos.outbox.v1`、`pending` store，复合键 `[memo.userId,memo.id]`、`userId` 索引，仅保存未确认上传的新增记录。按事务 `complete` 而非单条 request success 确认本机保存；之后清当前草稿并展示。UUID 与设备创建时间在本机生成，上传沿用同一编号；不增加运行时依赖、数据库字段或迁移。`fake-indexeddb` 仅用于开发测试。
- `useMemoOutbox` 恢复当前账号队列、串行上传，单次等待上限 15 秒，失败保留并按 2/4/8/16/32/60 秒退避。若设备校时使本机记录的剩余等待时间超过 60 秒，按已到期处理。网络恢复、聚焦和页面可见时尝试，支持逐条手动重试。`syncMemoAction` 先鉴权，校验预期账号与会话一致，再按现有主键插入。冲突只读取 `(id,userId)` 现有记录，不覆盖云端编辑。仅收到数据库确认并成功移除本机项后更新云端视图。按编号去重，旧读取不能覆盖写入反馈。
- 未同步区独立于云端筛选、统计和分页，上传前禁止内容及状态修改；云端卡片保留原有操作。IndexedDB 是持久记录队列，localStorage 草稿是未提交输入，两者分别处理；队列不属于完整云端 JSON 导出，提供当前账号未同步记录的独立 JSON 下载。变更通过同页事件和不含正文的 localStorage 信号通知其他标签页；并发上传依靠服务端主键去重，迟到失败不复活已删除的队列项。
- 标签摘要 `listMemoTags` 按 `status=note` 与 `inbox/done` 派生 note/todo，返回 `{type,name,count}`，不新增表或字段；记录/编辑建议按同一分组过滤。全部/今日的精确标签筛选额外使用 `tagType`，类型视图由 status 限定，旧无类型标签 URL 保持兼容。`renameMemoTagAction` 在 requireUser/guard/zod 后调用参数化更新，where 同时限定 userId、对应 status 与原标签；`array_replace` 后按首次位置去重。客户端提交前读取本机队列，存在该类型待上传项时保留输入并要求先同步；不改变不可变上传协议，也不改草稿。成功失效列表缓存、刷新摘要/已加载页并将当前原标签筛选替换为新名称。
- 退出按钮先检查本机待同步数量（不读取其他账号正文），存在或无法检查时用现有 Confirm 提醒；确认退出后沿用草稿清理信号停止当前及其他标签页的后续上传；已经发出的请求仍可能在服务端完成，不是取消或回滚。但不删除队列，不改变认证 Action。会话失效暂停，账号变化重挂载视图，旧账号迟到响应不改变新视图。本机不加密，清理站点数据仍会丢失；持久存储申请为尽力而为。当前不含 Service Worker，不保证离开随记页/关闭浏览器后上传或断网重启。
- `/sites`、`/ai/skills`、`/ai/prompts` 与 `/ai/terms` 用 `requirePageUser()` 鉴权后调用 `loadCollectionPageData`。先并行读取当前分类概览、标签、公开设置与待办数。无效文件夹回落到根级。除下述首页预览外，每账号每分类至多 2,000 条时按数据库标题与 id 顺序读取精简列表，查询再用 `LIMIT 2001` 防止并发新增造成截断。列表 JSON 的 UTF-8 字节数超过 2 MiB 或超过条数上限时按当前条件查首页 15 条与总数，Skills 额外查已存标识和信息不完整数。
- `/sites` 根目录无筛选且未选「全部」时，121 至 2,000 条、非空根目录与未分类合计至多 30 组，首屏仅取文件夹预览。`listSitePreviews` 在当前用户的网站中按直属文件夹分组，复用列表排序和 id 次序，用 `row_number()` 每组取前 4 条。只选 id、目录、标题、网址、站点名、图标和封面。首屏最多 120 条预览，超过预算的首页沿用完整列表或分页路径。
- `getCollectionOverview(userId, kind)` 并行执行两条查询：文件夹列表，以及按 `folder_id` 分组的收藏计数（同组用 `count(*) filter` 算本周新增，起点为 `weekStart()`：Asia/Shanghai 六天前零点，与服务器时区无关）。文件夹子树计数、未分类数（`folder_id is null` 组）、总数与本周数都由这一次分组结果在内存中得出；`listFolders` 复用它，签名不变。
- 四类收藏与个人中心使用服务端待办数作为 Dock 角标初值。随记页按账号将最新待处理数写入 `memos-inbox-store`，各页通过 `useSyncExternalStore` 订阅。会话失效或清缓存时清除对应覆盖值。
- `/memos` 用 `parseMemoUrlState` 恢复筛选。每账号至多 2,000 条且列表 JSON 不超过 2 MiB 时，`useMemoDataset` 复用首屏完整记录和较新的内存快照，在本地计算视图、搜索、标签、日历和加载更多。设备日期区间在挂载后确定。超限时使用每页 20 条的分页和独立摘要，按设备日期处理深链接。
- 随记以 URL 的 `view`、`tag`、`q`、`date` 维护全部、笔记、待处理、已完成、今日五视图及组合筛选；顶部导航将待处理和已完成归入待办分组，默认 all 不写参数。显式 `view=note` / `inbox` / `done` / `today` 仍可分享和刷新。`useMemoUrlState` 复用原生 History API 与 `useSearchParams`：视图/标签/日期 push，300ms 搜索 replace，后退/前进驱动列表；非法视图、超长标签和无效日期忽略，今日视图忽略额外日期，关键词 trim 并限制 120 字符。服务端与客户端共用解析和查询构造；草稿、分页、弹窗不进入 URL。
- 用途沿用 `memos.status` 文本取值：note 为笔记、inbox/done 为待办的待处理/已完成；不增加表或字段，不重写旧记录。应用创建默认显式 note，数据库历史默认 inbox 保持。`NoteCapture` 与 `TodoCapture` 的独立提交函数分别固定创建 note/inbox，共用 `MemoCapture` 的输入布局、标签、草稿及提交生命周期；共用组件不决定记录状态。笔记视图使用笔记入口，待处理/已完成视图使用待办入口，全部/今日可切换；两个组件保持挂载并分别保留正文、标签，隐藏入口不可聚焦；挂载、草稿恢复、入口切换与保存结束均不主动聚焦输入。正文保留原生 Enter 换行，仅按钮触发保存；标签面板展开和选择建议不自动聚焦输入，完成仍归还触发按钮焦点。笔记与待办不互转，卡片移除对应入口；编辑仅发送正文/来源/主题标签，数据层使用显式字段白名单，保留类型、状态、完成时间及置顶。状态 Action 只接受 inbox/done，数据层还要求原记录也是 inbox/done；待办完成、撤销和重开保留原文与创建时间，失败恢复条目和计数。顶部导航以非交互待办分组包含待处理/已完成，分组计数相加，不新增 URL 视图；保存至其他视图仍提供可跳转反馈。
- 随记分页模式的 `memo-cache.ts` 使用当前标签页模块级 Map，按 50 组和 4,000 行两个预算独立执行 LRU 淘汰，至少保留最新一组；键为当前用户 id 和 `toMemoQuery` 构造的完整查询（含实际 ISO 日期区间），值为 items / total / pages。同键同 offset 的请求通过 Promise 去重；`clearMemoCache()` 清 Map、在途表并递增 epoch，使写入前响应无法重新填缓存。初次 SSR 保留服务端快照；条目带写入时间 `savedAt`，重新挂载时 30 秒内写入的条目直接恢复、不发请求（与 `staleTimes.dynamic` 相同），更早的条目恢复后后台重校验，页内切换筛选命中缓存时也照常后台重校验；全部成功才写缓存，后台失败保留已有内容。创建、编辑、处理、撤销、删除成功后清空缓存，乐观处理开始时也清空，结束再次失效；退出表单同时清空收藏和随记缓存，不改服务端退出 Action。
- `useMemoDraft(userId, entry)` 只持久化两个新建入口的标题、正文和已选标签，键为 `pc.memos.draft.v1:<userId>:<note|todo>`。SSR 和首次 hydration 保持空稿，挂载后用 zod 校验并恢复；编辑事件立即写入，不依赖离页计时器。空稿移除，成功只清除对应快照，不删除其他页面更新后的草稿。退出表单调用 `clearMemoDrafts(userId)` 只清理此账号的随记草稿，保留主题等其他键；同页自定义事件与跨页 `pc.memos.draft-reset` 存储事件清空已挂载草稿并停止后续写回。存储异常只影响本机保护提示，不阻止正式创建或退出。草稿不加密、不跨设备、不进入导出、URL 或数据库；同账号多页并行编辑以最后一次编辑写入为准，不提供合并或历史版本。
- 随记分页列表在成功读取时记录查询键与已加载页数；写后按同一查询的已加载页数最多 3 路并行重读（每页 20 条），全部成功才去重、整体替换，后台刷新期间暂禁加载更多。未命中的新查询保留旧列表并请求第一页，失败复用 `CollectionLoadError` 原位重试；分页/后台失败保留现有内容，传输异常映射为可读提示。处理开始时使旧读取失效，失败只恢复原筛选内的本地条目及数量；编辑成功后也重新对账，使先前读取无法覆盖新正文。侧栏状态总数以独立摘要及本地写入反馈维护，列表结果只更新当前筛选总数。
- 设备挂载后以本地零点和下一日零点生成 ISO 半开区间，今日列表查询全部三种状态；定时器在跨午夜时刷新区间、摘要和当前今日列表。分页模式的只读 `readMemoSummary` 对当前用户统计 note、inbox、done、today（`countMemoTotals` 一条查询）与全部标签，不受搜索/分页影响；挂载时设备当天区间与 `initialToday` 相同就直接使用服务端计数、不请求摘要，不同（设备不在 UTC+8 或已跨日）才请求；成功写入后重新读取，并以独立请求序号丢弃旧摘要。
- 置顶使用 `memos.pinned_at` 可空时间（`0010_memo_pins.sql` 已于 2026-12-01 在当前应用连接的生产库执行并只读核验，详见 database 迁移记录）。`setMemoPinned` 原子限定 `(id, userId, status=note)`，置顶用 `coalesce(pinned_at, now())` 保留首次时间、取消置空；普通编辑保留，待办状态更新不能命中笔记。列表先应用完整筛选，再按 `pinned_at DESC NULLS LAST, created_at DESC, id DESC` 分页，避免只排序首屏；JSON 白名单包含 pinnedAt。其他环境仍须先应用新列再部署对应查询代码；真实置顶写入交互未在本轮验收。
- 内存模式立即更新置顶状态，成功后用服务端时间校准，失败恢复该条记录。分页模式保留服务端对账。置顶和状态请求对同一条记录互斥，分区变化后恢复键盘焦点。
- 随记的未置顶记录按创建时间倒序，客户端按设备本地创建日期合组。服务端和浏览器首次渲染使用同一取数时刻和 UTC，挂载后切到设备本地时间。随记、提示词和 Skills 的相对时间通过 `RelativeTimeProvider` 共用页面时钟，可见时每分钟更新，切到后台暂停，返回时立即校时。
- `MemoDatePicker` 复用 `Modal`，内存模式直接计算日期分布，分页模式打开或切月时通过 `readMemoDays` 并行读取当月逐日计数与 `getFirstMemoCreatedAt(userId)`；数据库查询均限定会话用户，以半开区间和参数化时区聚合 inbox / total，不加载正文或整份记录。客户端将最早创建时间转换为设备本地日期，只显示首条现存记录日至今天并限制翻月，无记录显示空态。`dates.ts` 共用本地日/月边界计算，兼容夏令时；切月时忽略失效响应，关闭后不保留统计缓存。日期筛选复用列表查询，无数据库结构变更。
- `settings` 快照从四类收藏和随记页面传给外壳；设置与退出入口集中在 `/me`，打开现有设置模态框。`/me` 页面先调用 `requirePageUser("/me")`，再按 `user.id` 并行调用 `getPublicSettings`、`countBookmarksByKind` 和 `countMemoTotals`，将公开快照传给 `AccountView`。个人中心不属于 `collectionKinds`，不构造收藏目录；设置入口复用 `SettingsDialog(initialTab)`，主题复用本地 `pc.theme`，安装和退出分别复用 `PwaInstallSection` 与 `LogoutButton`。不添加 Action、数据库字段、迁移或 Key 明文返回。
- 页面快照 `PublicSettings` 只含 `displayName`、`avatarUrl`，`getPublicSettings` 只读这两列，1 次查询。AI 账户、当前账户与 Prompt 由 `getAiSettings(userId)` 读取（`user_settings` 与 `ai_accounts` 并行各 1 次，不选密文列），只在设置弹窗第一次进入 AI 分页时经 `GET /api/settings` 获取。读取中原位显示“正在读取 AI 设置…”，失败原位显示原因与“重试”，登录失效另用 `notifyFailure()` 提示；同一次打开内切换分页不重复读取，弹窗关闭后不保留。
- `CollectionView`、`SkillsView`、`PromptsView` 和 `TermsView` 共用 `useCollectionDataset` 与 `usePagedBookmarks`。完整列表在渲染时计算匹配结果、总数和全选 id，平铺每次展示 15 条。文件夹预览按直属目录分组复用。SQL 从列表排除 `userId` 与 `meta.skillMd`，导出与单条读取仍保留正文。已存正文通过 `GET /api/skills` 按需读取，以账号、id、更新时间为键复用在途请求与最多 50 份正文。整理操作只更新文件夹、标签和备注。
- 筛选状态以 URL 为唯一来源：四类收藏的服务端页面用 `parseCollectionUrlState` + `toCollectionQuery` 按查询参数取首屏，并用 `collectionCacheKey(user.id, query)` 生成 `initialKey`；视图的 React key 同为会话用户 id，收到另一账号的页面数据时重建整个视图状态。客户端 `useCollectionUrlState` 用原生 `history.pushState` / `replaceState` 更新 URL（文件夹、标签、Tab、网站和术语提交搜索、视图切换用 push，Skills 与 Prompts 同页提交搜索、排序及清除关键词用 replace），Next 15 会把变更同步到 `useSearchParams()`，后退 / 前进会恢复筛选条件，内存模式直接重算当前结果。
- 网站网格 / 列表只存 `localStorage`（`src/lib/preferences.ts`），不进入 URL，挂载后应用，接受首帧的一次切换。侧栏及其折叠偏好（`pc.sidebar`）已随布局重构移除。
- 主题偏好存 `localStorage` 的 `pc.theme`（`light` / `dark`，缺失即跟随系统）；根布局 `<head>` 的内联脚本在首屏绘制前读取并设置 `<html data-theme>`，避免闪烁；`ThemedToaster` 监听 `data-theme` 同步 sonner 的明暗主题。
- 共享 `ThemeToggle` 位于顶部栏右侧，复用 `setThemePreference` 切换当前实际明暗主题；监听根节点 `data-theme` 和系统媒体查询，同步设置修改与系统变化，卸载时清理。设置中的跟随系统入口保留；未新增服务端设置或跨标签页同步。
- 业务读取经 `src/lib/read-api.ts` 调用同源 GET，参数放在 `X-Collection-Query`，服务端按会话鉴权并校验输入，响应使用 `private, no-store`。读取不进入 Server Action 队列。随记上传、收藏写入、AI 生成及测试连接等有副作用的操作保留 Action。各接口见 [API 文档](./api.md)。
- 完整列表复用服务端首屏和当前标签页内按账号与分类保存的较新 GET 快照。挂载或窗口聚焦时检查 30 秒新鲜期，过期才后台同步列表、目录、标签和计数。请求合并与写后失效共用 `collection-cache.ts`。同步发现超限则切到分页，旧响应无法跨越清缓存操作回填。
- 分页回退按账号及完整查询保留最多 50 组结果（条目、总数、逻辑页数及写入时间），同查询、同页码且同页大小才共用在途请求。缓存命中直接显示，满 30 秒才后台复查已加载的各页。未命中时请求第一页，保留上次正文并暂时禁用旧条目。身份失效时清空缓存与旧视图。
- 网站分页列表在后台复查和写后重载时，按已加载范围合并请求，每次最多 8 个逻辑页（120 条）。尾段按接口的页码和页大小对齐，不额外读取下一页。全部请求成功后按顺序合并并按 id 去重，使用首段总数。同一缓存版本中，较短的预览结果不能截断已缓存的长列表。首屏和加载更多仍每页 15 条，Skills、Prompts、术语和随记仍逐页刷新。
- `page-cache.ts` 按收藏和随记分别建缓存。各域总行数超过 4,000 时按 LRU 淘汰旧查询，始终保留最新查询的全部已加载页。超限淘汰只影响回访命中率。刷新旧页时 `refreshPagesInOrder` 每批最多并发 3 个请求，过期后不再分派剩余任务。切换查询即让旧请求失效，包括切回仍然新鲜的缓存。
- `use-dataset.ts` 为列表与全局搜索维护同一份按账号和类型区分的快照。写入版本阻止旧请求回填。比较读取先后使用服务端时间，本机写入时间仅用于刷新节奏。完整列表按数组身份复用最近一次排序，变更条目时需创建新数组。
- 文件夹墙的 `initialPreviews` 只用于同一排序的展示，`previewOnly` 阻止空数据写入「全部」第一页缓存。鼠标进入、键盘聚焦或打开搜索时复用 `GET /api/collection` 的 `dataset` 请求。无悬停能力且主指针为粗指针的设备在窗口加载完成后预取，离开时移除待触发的监听。预览已满 30 秒时在挂载或窗口聚焦时复查。隐藏页面、节省流量和 2G 网络跳过预取。等待期间和预取失败后仍可分页，完整列表到达时保留已翻页的显示数量。账号失效仍走统一清理流程。
- `loadCollectionPageData` 在目录概览的两条查询完成后即可加载预览、数据集或分页和计数，标签、用户设置与待办数并行读取。首屏同时占用的查询不超过 5 条。
- 全局搜索打开时从当前 URL 读取已提交的 `q`，输入期间不写地址栏。当前分类的标签建议直接复用页面数据。搜索在当前账号的完整快照中立即匹配，缺少的分类在输入停顿 220ms 后才请求。切换范围直接查询。输入法组词期间取消待发请求。远端分组插入后，按原结果行保留选中项。
- Sites 列表视图使用共享 `CollectionFolderTree`：文件夹行整行展开 / 收起，行尾“打开”按钮直接进入文件夹；展开后从本地分组显示前 30 条直属收藏，超限时按两页预取并复用列表缓存，直接渲染紧凑收藏行，仅有更多条目时显示“加载更多”，不提供底部“进入文件夹”。没有直属收藏且无加载或错误状态时，不渲染预览容器或空操作栏，仍保留子文件夹。有子文件夹的非根层级使用该组件（根目录为文件夹墙）；网格视图保留 `FolderBand`。Skills 正文不渲染文件夹树，文件夹从顶部「文件夹 ▾」浮层进入。
- `CollectionView` 与 `SkillsView` 维护 `visibleFolders`：初值是服务端 `folders`，props 更新时对账；新建成功后先乐观插入本地列表再选中新文件夹，删除成功后先用 `collectSubtreeIds` 移除整棵子树，服务端最终对账由 Action 响应附带的页面完成。
- 内存模式下，网站与 Skills 新增、编辑及单条 Skill 刷新直接合并 Action 返回的列表记录。随记编辑和本机同步用返回记录更新。移动、确认删除、待办状态和置顶先在本地更新，失败按记录回滚。写入版本阻止迟到的 GET 覆盖新状态。收藏同步重算目录、未分类、标签、总量及 Skills 统计。文件夹、标签管理、导入、批量刷新及部分分块成功后仍需对账。超限保留分页刷新。
- `pc-cache-sync` 只广播 `{ userId, domain }`。其他标签页按账号与类型刷新已挂载的数据集，并清除对应的 Dock 预热时间戳。退出时清空分页、正文和完整快照缓存。
- 品牌首页、顶栏头像和个人中心的统计链接只在点击时导航，不单独触发自动预取。主导航的预热统一由 Dock 调度，避免在节省流量模式下提前读取其他页面。
- 浏览器报告离线时，Dock、AI 类型导航和网站文件夹墙暂停发起预取，普通链接保持可点击。恢复联网后 Dock 重新调度，仍只有预览数据的触屏首页会再检查是否需要补齐列表。
- Dock 四个链接首帧均关闭预取。当前项始终保留查询参数并禁用预取。其他项在鼠标进入、指针按下或键盘聚焦时立即开启 [Next.js 15 Link 完整预取](https://nextjs.org/docs/15/app/api-reference/components/link#prefetch)。自动预热仅在页面可见且未启用省流量或 2G 限制时运行。首次等待 600 ms，再用 `requestIdleCallback` 调度，不支持时用定时器。每次只开启一项，间隔至少 800 ms，切后台或卸载时取消待执行任务。
  - 网站页依次预热我的、Skills、随记。Skills 页依次预热我的、网站、随记。随记页依次预热我的、网站、Skills。我的页依次预热网站、随记、Skills。用户意图可提前触发目标并顺延空闲任务。
  - 预热时间按账号和目的地在内存中去重 30 秒，未提供账号时仅在本次挂载生效。会话失效和 `clearDockPrefetch` 可清理时间戳。项目保留 `experimental.staleTimes.dynamic = 30`，完整预取使用 [Next.js 的 static 缓存窗口](https://nextjs.org/docs/15/app/api-reference/config/next-config-js/staleTimes)。调度时间戳只记录预取开关开启时间，无法判断请求完成或缓存命中。慢请求可能重叠，数据库连接池仍为 `max: 5`。
- 网站新增、编辑和导入只重新校验 `/sites`。移动、删除收藏、文件夹和标签变更按分类校验 `/sites`、`/ai/skills`、`/ai/prompts` 或 `/ai/terms`。随记写入只校验 `/memos`。Action 响应可携带更新后的页面，客户端无需再调用 `router.refresh()`。Next.js 15 的 [revalidatePath](https://nextjs.org/docs/15/app/api-reference/functions/revalidatePath) 仍可能影响其他已访问页面的回访缓存，实际请求以生产构建核验为准。
- 低频弹窗按需加载：`src/components/lazy-dialog.tsx` 的 `lazyDialog(load)` 把下列弹窗拆成独立 chunk：设置（`/me`）、书签导入、Bookmarklet、各收藏分类的标签管理、Skills 发现弹窗、术语编辑、阅读、组合与导入弹窗。
  - 仅搜索、网站详情与 Prompt 阅读器开启 `preloadOnIdle`。其余按需弹窗在首次打开时加载。等待代码期间使用原有 `nav-progress` 样式和可读状态提示，保留当前页面。
  - 加载失败时，调用 `notifyFailure()` 提示“加载失败，请检查网络后重试”，再调用弹窗的 `onClose`，下次打开时重新加载，不会进入 `error.tsx`。
  - 高频或体积小的弹窗保持静态导入：`BookmarkDialog`（快捷键 `n`，`/save` 也在用）、`SkillDrawer`、`FolderDialog`、随记小弹窗、随记全部标签弹窗。
  - 不用 `next/dynamic`：`ssr: true` 且不传 `loading` 时它不加 Suspense 边界。
- 路由级异常由 `src/app/error.tsx`、`src/app/not-found.tsx` 与 `src/app/global-error.tsx` 承载；`error.tsx` 只显示可读文案与可选 `digest`，不把异常 message 暴露给用户。
- 列表首次加载失败由 `usePagedBookmarks` 的 `error` / `errorCode` 原位呈现，`retry()` 与筛选变化共用同一个加载函数；`loadMore` 失败保留现有条目并单独标记 `loadMoreError`。
- `notifyFailure()` 区分会话失效、账号不一致、只读演示和常规失败。失效时提供重新登录，账号不一致时持续提示刷新。`loginHref()` 复用长度受控的回跳逻辑。
- 只读 JSON 接口 `/api/{collection,sites,skills,memos,settings}` 在读取前核对 `expectedUserId`，设置 `private, no-store`。下载 `/api/export` 和头像 GET 从查询串取得预期账号，头像 POST 从 `X-Expected-User-Id` 取得。下载拒绝只读演示，未登录跳转登录页。JSON 与 HTML 均在查询完成后按行生成响应流，导出仍需在服务端持有查询结果。
- 网站、Skills、Prompts、术语和随记各自以 2,000 条和 2 MiB 作为完整列表限制。`boundedDataset` 按 UTF-8 计量，超限返回 `null`，触发 SQL 分页。不能将截断的列表用于搜索或全选。

### 7.1 PWA 安装与公开离线回退

- 使用 Next.js 15 内置 `MetadataRoute.Manifest`，无需 PWA 依赖。应用 ID `/`、scope `/`、启动页 `/memos`，根布局声明 manifest、图标、Apple Web App、`viewportFit: cover` 与浅深色 theme-color；`PwaProvider` 挂载后读取 CSS `--bg` 同步两个 theme-color 元标签，监听 `data-theme` 和系统主题变化并在卸载时清理。手机上的悬浮浮层改为底部面板，复用 `Modal` 管理焦点、Escape 与背景滚动锁；顶栏和正文底部同步安全区留白。图标由现有 `public/icon.svg` 派生；maskable 的原标识缩至 384px 后置于 512px 不透明白底中央，主体位于中心安全区。
- 实际生产浏览器验收发现 Next.js 15 的流式 metadata 把 manifest 放入 body，Chrome 报 `no-manifest`；使用官方 `htmlLimitedBots: /.*/` 配置关闭 metadata 流式输出，使 manifest 与 Apple 标签位于初始 head。当前页面 metadata 均为静态声明，没有新增取数；今后引入异步 `generateMetadata` 时需同时评估其阻塞首字节的代价。
- 根布局的客户端 `PwaProvider` 在设置未打开时也接收 `beforeinstallprompt`，只在用户点击后使用一次安装事件；处理取消、失败、`appinstalled`、`display-mode: standalone` 和 iOS `navigator.standalone`，卸载时移除监听。支持情况不影响页面取数、认证或原同步。
- 只在 production 且支持 Service Worker 时注册 `/sw.js`，scope 为 `/`，`updateViaCache: none`；注册失败不阻断原功能。`/sw.js` 下发 JavaScript 内容类型、`no-cache, no-store, must-revalidate` 和局部 worker CSP，其他安全头保留。
- `pc.pwa.public.v2` 预缓存 `/offline.html` 和四个图标，运行中缓存同源、无查询参数、可公开复用的 `/_next/static/` 文件。导航先联网，网络失败才显示通用离线页。跨域、非 GET、RSC、Action、API 与导出不走离线回退，账号页面和动态数据不写入 Cache Storage。
- 修改离线页或图标时同步递增 `sw.js` 缓存版本。升级不调用 `skipWaiting`，等待旧页面退出后激活，只删除 `pc.pwa.public.` 前缀的其他版本；不修改 IndexedDB、localStorage、内存列表或待上传协议，不强制 reload。开发环境不新注册，也不擅自注销已有 worker；开发/生产预览使用独立来源避免互相控制。
- 公开离线页为自包含 HTML，复用现有主题配色和字体栈，仅读取 `pc.theme`。它不含账号、列表或编辑器；「重新连接」重载原地址，「进入随记」走正常受保护路由。恢复联网后仍由原服务端鉴权决定页面，不以离线缓存代替认证。
- 不提供离线冷启动录入、关页后台同步、推送或完整离线镜像；已打开随记页的 IndexedDB 队列行为保持不变。没有新增 Action、数据库字段、迁移、权限或环境变量。

## 8. 数据库连接

```ts
new Pool({
  connectionString: databaseConnectionString(raw),
  max: 5,
})
```

- 连接串优先级：`DATABASE_URL` → `POSTGRES_URL` → `POSTGRES_URL_NON_POOLING`。
- 应用、Drizzle 配置和维护脚本通过 `src/server/db/connection.mjs` 统一生成连接串。远程连接强制 `sslmode=verify-full`，保留 `sslrootcert`。不叠加可能被连接串覆盖的 `ssl` 对象。回环与 Unix 套接字默认无需 TLS，显式请求 TLS 时同样校验。见 [pg SSL 参数](https://node-postgres.com/features/ssl)。
- 根据 pg 最终使用的主机名，仅为 `db.<项目>.supabase.co` 和 `<区域节点>.pooler.supabase.com` 补齐缺省的 `sslrootcert`，不影响其他连接的信任库。根证书保存在 `src/server/db/certs/prod-ca-2021.crt`，由 Next.js 的 `outputFileTracingIncludes` 收录到服务端产物。无需运行时下载或全局配置。证书轮换时从 [Supabase 官方来源](https://supabase.com/docs/guides/platform/ssl-enforcement) 重新下载，核实有效期与 SHA-256 指纹，同步更新 `connection.test.ts` 并在预览库验证。
- 每个 Serverless 实例复用模块级连接池。监听[空闲客户端错误](https://node-postgres.com/apis/pool)，仅写入固定提示，不输出连接信息。
- 首屏同时执行的查询至多 5 条。收藏概览两条、标签、个人资料和待办计数先并行，概览完成后才查预览、完整列表或分页。随记完整列表超限后再读取首页和摘要。
- Serverless 必须使用 pooler 端口 `6543`；直连 `5432` 容易耗尽连接。

## 9. 部署

| 环境 | 触发 | 变量 |
| --- | --- | --- |
| Production | 推送到 `master` | `DATABASE_URL`、`SIGNUP_INVITE_CODE`、`AI_KEY_SECRET` |
| Preview | 其他分支或 PR | 同上，需单独配置并重新部署后生效 |
| Local | `npm run dev` | `.env.local` |

函数区域固定为东京 `hnd1`，由仓库根目录的 `vercel.json` 的 `regions` 字段控制；与 Supabase 东京同区域，目的是减少每次请求 2–3 次数据库往返的跨太平洋延迟。Vercel Hobby 计划只支持单区域，当前即单区域；控制台的 Function Region 设置会被 `vercel.json` 覆盖。

`next.config.ts` 为所有路由下发基础安全响应头：CSP（默认 `'self'`，允许 `https:`/`http:` 图片与内联样式，开发模式额外放行 HMR）、`X-Content-Type-Options: nosniff`、`Referrer-Policy: strict-origin-when-cross-origin`、`X-Frame-Options: DENY`、`Permissions-Policy` 和 `X-Robots-Tag`（私人内容不索引）；生产环境追加 HSTS。`/api/export` 额外返回私有缓存与沙箱 CSP。

浏览器使用的 Zod 校验从 `src/lib/browser-validation.ts` 引入，创建第一个对象规则前启用 `jitless`，避免动态代码探测触发生产 CSP。服务端沿用默认执行方式。

迁移不随部署自动执行。新增迁移后，在本地执行：

```bash
npm run db:migrate -- drizzle/<file>.sql
```

## 10. 验证

```bash
npm run check    # ESLint + tsc --noEmit
npm run build    # 生产构建
```

自动化测试使用 Vitest + jsdom + Testing Library，测试文件与被测组件同目录，命名为 `*.test.tsx`，覆盖组件交互边界（文件夹创建提交锁、确认框 portal、书签导入流程、分页加载与登录回跳等）。认证、数据隔离、限流、URL 归一化与 SSRF 仍需手工验证，并在 PR 中写明步骤。

## 11. 演进路径

1. **已完成**：服务端分页、检索与计数。
2. **已完成**：注册与登录限流、失败延迟、抓取配额。
3. **已完成**：bookmarklet 一键保存、编辑态元信息重新读取。
4. **已完成**：标签管理。
5. **已完成**：AI 生成备注与个人设置（DeepSeek、用户自带 Key）。
6. **已完成**：邮箱验证、自助找回密码、设置内改密码。
7. **已完成**：接入 Resend 发信渠道（`email.aijy.site`）。
8. **P2 体验**：仪表盘、发信失败告警。

## 12. 决策记录

| 决策 | 理由 | 代价 |
| --- | --- | --- |
| 自建认证而非 Supabase Auth | 邀请码与 Session 可控，无额外 SDK | 需自行处理限流、重置与安全加固 |
| Session 存库 | 可立即吊销，服务端可审计 | 每次鉴权多一次查询 |
| 验证与重置用一次性 token 表 | 不依赖内存或签名密钥，重新发送即可作废旧链接 | 每次校验多一次数据库读写 |
| 发信集中到 `sendMail` 一个入口 | 换渠道只改一个文件，调用方与测试不受影响 | 邮件模板与重试策略也只能在这一层做 |
| 用 Resend HTTP API 而不是 SMTP | 一次 `fetch` 即可，不引入 nodemailer 依赖，Vercel 上无需长连接 | 依赖第三方服务；换渠道要重写 `sendMail` |
| 关闭 RLS | 应用不使用 Supabase 客户端，连接串为服务端专用 | 隔离完全依赖代码纪律 |
| 收藏筛选下沉到 SQL | 大数据量下只取当前页，统计与全选结果准确 | 每次筛选变化都要求请求服务端，需要防抖与丢弃过期响应 |
| 删除文件夹保留收藏 | 避免误删用户资料 | 与参考项目语义不同，需在 UI 明确说明 |
| 统一 `bookmarks` 表 + `kind` | 网站、Skills、Prompts 与术语共用文件夹、标签与搜索逻辑 | 每条查询都必须显式带 `kind`，遗漏会导致分类混串 |
| Skills 快照存 `meta` JSONB | 上游字段可能变化，JSONB 无需频繁迁移 | 读取时需要 schema 校验，无法用 SQL 直接检索内部字段 |
| 用户 API Key 加密存库 | 浏览器不接触明文，泄库时不能直接使用 | 需要稳定配置 `AI_KEY_SECRET`，更换密钥会使旧 Key 无法解密 |
| AI 生成同步返回、不落库 | 输出短，避免后台任务与状态表 | 占用函数时长，失败需要用户重试；生成结果必须由用户保存 |

## 变更记录

| 日期 | 修改与原因 | 影响 |
| --- | --- | --- |
| 2026-12-03 | 在渲染与状态章节链接待确认手机导航和 `/me` 设计；复用当前项目而非拆新客户端 | 当前代码地图、认证、数据库与 API 不变；新路由及组件待实施后回写 |
| 2026-12-03 | 更新手机导航、业务目录、随记布局及受保护 `/me` 的当前实现说明 | 共用现有用户 Session、公开设置、Modal、主题和退出流程；未增加 schema、Action 或依赖 |
| 2026-12-08 | 计划锚点随标题改为「实施中」；删除确认框说明中的移动端抽屉改为手机目录面板 | 仅文档措辞与链接；架构、认证、数据库与 API 不变 |
| 2026-12-10 | 写后刷新只保留一条服务端路径：调用 `revalidatePath` 的 Action 不再追加 `router.refresh()`；书签保存与导入改经 `onSaved` / `onImported` 调用列表 `reload()`（见[性能计划](./plans/plan-2026-12-10-0351.md)） | 每次写入少一次整页 RSC 渲染；修复 `/sites` 保存与导入后列表不更新；Action、数据库与 API 不变 |
| 2026-12-10 | 首屏查询合并：`getCollectionOverview` 取代 `listFolders` + `countUnfiled` + `getStats`，`getPublicSettings` 只读一次 `user_settings` 并与 AI 账户并行，`/memos` 三种状态计数合并为 `countMemoStatuses`（见[性能计划](./plans/plan-2026-12-10-0351.md)） | `/sites` 首屏 12→9 次查询、4→3 个顺序阶段；`/memos` 首屏 9→6 次查询；schema、索引、Action 与 API 不变 |
| 2026-12-10 | 低频弹窗按需加载：设置、书签导入、Bookmarklet、标签管理改经 `lazyDialog` 拆成独立 chunk，空闲时预取，加载失败时提示并关闭（见[性能计划](./plans/plan-2026-12-10-0351.md)） | 首屏 JS（gzip）减少：`/sites` 约 16 kB，`/skills` 约 7.5 kB，`/memos` 约 5.9 kB，`/me` 约 4.2 kB；认证页因 webpack runtime 增加约 0.1 kB；Action、数据库与 API 不变 |
| 2026-12-10 | 设置按需加载：页面快照只含显示名称与头像，AI 账户、当前账户与 Prompt 改为第一次进入设置的 AI 分页时经 `getAiSettingsAction` 读取；AI 写入不再 `router.refresh()`；`/skills` 独有查询移到第二轮（见[性能计划](./plans/plan-2026-12-10-0351.md)） | 首屏不再查询 `ai_accounts`，每轮并发不超过连接池 5；AI 写入每次少一次整页渲染；AI 分页首次打开多一次 Action 往返；schema 与 Key 加密不变 |
| 2026-12-10 | 客户端路由缓存：`staleTimes.dynamic = 30`，访问过的页面 30 秒内回访不再请求 RSC；桌面侧栏 FULL 预取沿用 300 秒，差异写入渲染与状态章节（见[性能计划](./plans/plan-2026-12-10-0351.md)） | 回访省一次整页渲染与该页首屏查询；跨设备改动在 AUTO 页面最长约 30 秒可见；写入与切换账号经 `revalidatePath` 清空缓存；Action、数据库与 API 不变 |
| 2026-12-10 | 挂载时少发读取 Action：集合与随记模块缓存 30 秒内重新挂载不复查；随记首屏带 Asia/Shanghai 当天计数，设备同日时挂载不请求摘要；`countMemoTotals` 合并状态与当天计数（见[遗留问题计划](./plans/plan-2026-12-10-2000.md)） | 回访后立刻切走不再清空路由缓存；摘要每次 3→2 条查询；其他设备的改动最长 30 秒后可见，与 staleTimes 一致 |
| 2026-12-13 | 布局重构：侧栏、手机目录面板、手机底栏与侧栏折叠偏好退役，改为顶部类型导航 + 悬浮 / 级联浮层 + 底部 Dock；新增 `hover-menu`、`cascade-menu`、`folder-nav-menu`、`tag-nav-menu`、`use-folder-preview`、`folder-wall`、`skill-discover-dialog`、`shell-config`；主题快捷键移到顶部栏（见 `features/redesign-layout/REQUIREMENTS.md`） | 前端布局与组件结构；Action、数据库、API 不变；URL 新增可选 `all=1` |
| 2026-12-14 | 交互性能切片①–④完成收藏与随记本地筛选、写入局部同步、Dock 意图预取和串行空闲预热 | 超限分页回退，按账号隔离快照与角标，按分类收敛路径校验。保留连接池和路由缓存配置，详见[切片④计划](./plans/plan-2026-12-14-1650.md) |
