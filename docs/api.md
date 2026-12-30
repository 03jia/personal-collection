# 个人收藏夹 · 接口文档

- 版本：v2.0
- 日期：2026-12-14
- 状态：与当前 Server Actions 和 Route Handlers 一致
- 关联：[PRD](./PRD.md)｜[技术架构](./architecture.md)｜[数据库设计](./database.md)｜[设计规范](./design.md)

## 1. 接口形态

项目使用 Next.js Server Actions 完成认证与写操作，页面交互按需调用站内 GET；接口仅供本站使用。Server Actions 位于各功能的 `actions.ts` 文件。

- `src/features/auth/actions.ts`
- `src/features/collection/actions.ts`
- `src/features/sites/actions.ts`
- `src/features/skills/actions.ts`
- `src/features/prompts/actions.ts`
- `src/features/terms/actions.ts`
- `src/features/settings/actions.ts`
- `src/features/memos/actions.ts`

调用方式由 React 客户端直接导入函数，或在 `<form action={...}>` 中使用。Action 在服务端执行，浏览器不直接接触数据库。

站内读取由 `src/lib/read-api.ts` 发起，请求参数以 JSON 放入 `X-Collection-Query` 请求头。客户端默认使用 `encodeURIComponent` 编码，较长的输入也支持 `b64:` 加 UTF-8 Base64；请求无正文。GET 返回 JSON 和 `Cache-Control: private, no-store`，成功为 HTTP 200，会话无效或账号不匹配为 401，其余失败为 400。网络失败或网关返回非 JSON 时显示“加载失败，请检查网络后重试”。导出与头像的请求约定见 §6.1 和 §6.3。

### 1.1 通用返回结构

收藏与文件夹写操作统一返回：

```ts
type FailureCode = "UNAUTHENTICATED" | "DEMO_READ_ONLY" | "FOLDER_NAME_TAKEN" | "UNKNOWN";

type ActionResult<T = undefined> =
  | ({ ok: true } & (T extends undefined ? object : T))
  | { ok: false; message: string; code?: FailureCode };
```

示例：

```json
{ "ok": true, "id": "0b3f..." }
```

```json
{ "ok": false, "message": "这个链接已经收藏过了", "id": "0b3f..." }
```

设置与 AI 生成 Action 使用带 `value` 的返回结构，成功时没有附加字段就省略 `value`：

```ts
type Result<T = null> =
  | { ok: true; value?: T }
  | { ok: false; message: string; code?: FailureCode };
```

认证表单使用独立的返回结构：

```ts
type AuthState = {
  error: string | null;
  /** 注册成功后待验证的邮箱，前端据此显示「请查收邮件」面板。 */
  pendingEmail?: string | null;
  /** 开发模式没有真实发信，直接回显链接便于自测；生产为 null。 */
  devLink?: string | null;
  notice?: string | null;
};
```

### 1.2 鉴权约定

| 函数 | 用途 | 未登录行为 |
| --- | --- | --- |
| `requirePageUser(nextPath?)` | 页面取数前校验 | `redirect("/login")` 或携带 `next` 跳转 |
| `requireUser()` | Server Action 和站内 GET 的会话校验 | 抛出 `UNAUTHENTICATED` |
| `requireWritableUser(expectedUserId)` | 受保护的写操作及需扣减 AI 配额的请求 | 会话失效、账号不一致或只读演示时停止 |
| `guard()` | 包装 Action 和站内 GET 的处理逻辑（`src/features/collection/action-guard.ts`） | 返回 `{ ok: false, code: "UNAUTHENTICATED", message: "登录状态已失效，请重新登录" }` |

数据归属始终由服务端会话决定。五个站内 JSON GET 接口和受保护的业务 Action 均需提供页面端 `expectedUserId`。GET 通过请求头的 JSON 传入。Action 将其放在第一参数，`syncMemoAction` 放在同步对象内。校验失败停止操作，不能用这个字段切换操作对象。§2.1–§2.6 的注册、登录、验证与找回密码继续使用各自的校验。

### 1.3 通用错误

| 场景 | 返回 | `code` |
| --- | --- | --- |
| 未登录或 Session 失效 | `{ ok: false, message: "登录状态已失效，请重新登录" }` | `UNAUTHENTICATED` |
| 页面账号与会话不符 | 提示切换账号并刷新，写入停止 | `UNAUTHENTICATED` |
| 演示账号尝试写入 | 提示只读 | `DEMO_READ_ONLY` |
| 输入校验失败 | 各接口自定义提示，通常为 `{ ok: false, message: "填写内容不完整" }` | — |
| 数据库或未知异常 | `{ ok: false, message: "操作失败，请稍后重试" }` | `UNKNOWN` |
| 文件夹同级重名 | `{ ok: false, message: "已存在同名文件夹" }` | `FOLDER_NAME_TAKEN` |

失败结构为 `{ ok: false; message: string; code?: FailureCode }`，`code` 取 `"UNAUTHENTICATED" | "DEMO_READ_ONLY" | "FOLDER_NAME_TAKEN" | "UNKNOWN"`。客户端用 `code` 判断错误类型，展示文案以 `message` 为准。普通输入校验失败不带 `code`。

`guard()` 会捕获所有未处理异常并返回通用提示；未知错误日志仅包含代码内的 `[scope]` 和固定 `{ code: "UNKNOWN" }`，不传递原始异常对象、message、SQL、params 或 cause。客户端同样不接收数据库错误细节。已知鉴权、文件夹重名和受控错误映射保持原有返回规则。

## 2. 认证接口

### 2.1 `registerAction`

注册未验证账号并发送验证邮件；验证前不能登录。

```ts
registerAction(prevState: AuthState, formData: FormData): Promise<AuthState>
```

表单字段：

| 字段 | 类型 | 规则 |
| --- | --- | --- |
| `email` | string | trim、转小写、合法邮箱、最多 200 字符 |
| `password` | string | 10–200 字符 |
| `confirmPassword` | string | 与 `password` 一致 |
| `invite` | string | 与 `SIGNUP_INVITE_CODE` 去空格后完全一致 |

成功行为：

1. 插入 `users`，`email_verified_at` 留空。
2. 签发 `verify_email` token（24 小时），发送验证邮件。
3. 返回 `{ error: null, pendingEmail, devLink }`，前端切换到“去邮箱验证”面板。

返回的 `AuthState`：

| 字段 | 说明 |
| --- | --- |
| `error` | 错误文案或 `null` |
| `pendingEmail` | 成功时为规范化后的邮箱 |
| `devLink` | 仅在未配置 Resend（`RESEND_API_KEY` / `MAIL_FROM` 缺一）时返回完整链接供页面回显；配置了发信渠道后一律为 `null` |

可能的错误：

| 条件 | `error` |
| --- | --- |
| 未配置邀请码或为空 | `注册已关闭` |
| 生产环境未接入发信渠道 | `注册暂未开放：邮件服务未配置` |
| 邮箱格式错误或密码长度不合规 | `邮箱格式不正确，或密码少于 10 位` |
| 两次密码不一致 | `两次输入的密码不一致` |
| 邀请码错误 | `邀请码不正确` |
| 邮箱已存在（含并发提交撞唯一索引） | `该邮箱已注册` |
| 同一 IP 建号超过 10 次 / 小时 | `尝试过于频繁，请 N 分钟后再试` |
| 同一 IP 输错邀请码超过 20 次 / 小时 | `尝试过于频繁，请 N 分钟后再试` |
| 发信抛错 | `MailError` 的文案：`邮件服务未配置`、`发件地址未验证`、`邮件服务鉴权失败`、`发信过于频繁`、`邮件发送失败，请稍后重试` |

说明：

- 邀请码是所有受邀用户共用的一个值，不是每人独立邀请码。
- 前端先用 `^[^\s@]+@[^\s@]+\.[^\s@]{2,}$` 校验邮箱，并在注册时校验密码非空、至少 10 位、确认密码一致；服务端 zod 校验仍是最终判定。
- 注册不再直接创建 Session；未验证账号登录会被拒绝。
- 限流只统计实际创建账号的请求：格式错误、两次密码不一致、邮箱已注册都不计数；输错邀请码单独计入 `register-invite`。
- 邮箱唯一性先查后插；并发注册同一邮箱时由数据库唯一索引（`23505`）兜底，同样返回 `该邮箱已注册`。
- 发信失败时账号仍保留且未验证，用户可通过 `/verify` 重新发送。

### 2.2 `loginAction`

邮箱密码登录。

```ts
loginAction(prevState: AuthState, formData: FormData): Promise<AuthState>
```

表单字段：

| 字段 | 类型 | 规则 |
| --- | --- | --- |
| `email` | string | trim、转小写、合法邮箱、最多 200 字符 |
| `password` | string | 1–200 字符 |
| `next` | string | 可选，站内路径；登录成功后回跳，非法值忽略 |

成功行为：创建 Session，`revalidatePath("/", "layout")`，`redirect(next ?? "/sites")`。未带 `next` 时直接进入收藏夹，不经过 `/`。

错误：

| 条件 | `error` |
| --- | --- |
| 邮箱或密码为空、格式错误 | `请输入邮箱和密码` |
| 用户不存在或密码错误 | `邮箱或密码不正确` |
| 邮箱未验证 | `邮箱尚未验证，请查收验证邮件后再登录。` |
| 同一 IP 超过 30 次 / 10 分钟 | `尝试过于频繁，请 N 分钟后再试` |
| 同一邮箱超过 10 次 / 10 分钟 | `尝试过于频繁，请 N 分钟后再试` |

用户不存在与密码错误使用同一提示，避免枚举账号。失败返回前额外等待 300ms；成功登录会清零该邮箱的失败计数，IP 计数保留。未验证提示额外带 `/verify` 入口，不创建 Session。

### 2.3 `verifyEmailAction`

`/verify` 页面的确认按钮。消费 token、标记邮箱已验证并直接登录。

```ts
verifyEmailAction(formData: FormData): Promise<void>
```

表单字段：

| 字段 | 说明 |
| --- | --- |
| `token` | 邮件链接里的原始 token |
| `next` | 可选，站内路径；通过 `safeNextPath` 校验 |

行为：`consumeAuthToken(hash, "verify_email")` → `markEmailVerified` → `createSession` → `redirect(next ?? "/sites")`。token 缺失、类型不符或过期时 `redirect("/verify?state=invalid")`，不做任何写操作。

页面对 token 的处理是“先展示、再确认”：GET 链接只渲染按钮，必须点按钮才消费，避免邮件安全扫描预取链接。

### 2.4 `resendVerificationAction`

重新发送验证邮件。

```ts
resendVerificationAction(prevState: AuthState, formData: FormData): Promise<AuthState>
```

| 字段 | 规则 |
| --- | --- |
| `email` | 合法邮箱、最多 200 字符 |

行为：按 IP（10 次 / 小时）与邮箱（3 次 / 小时）限流；邮箱存在且未验证时签发新 token 并发信，旧链接立即失效。无论账号是否存在都返回同一句 `如果该邮箱有待验证的账号，验证邮件已重新发送。`，`devLink` 仅在账号存在且为开发模式时返回。

错误：`邮件服务未配置，请联系站点主人`、`请输入有效的邮箱地址`、`尝试过于频繁，请 N 分钟后再试`。

### 2.5 `requestPasswordResetAction`

申请重置密码链接。

```ts
requestPasswordResetAction(prevState: AuthState, formData: FormData): Promise<AuthState>
```

| 字段 | 规则 |
| --- | --- |
| `email` | 合法邮箱、最多 200 字符 |

行为：按 IP（10 次 / 小时）与邮箱（3 次 / 小时）限流；账号存在时签发 `reset_password` token（1 小时）并发信。无论账号是否存在都返回 `如果该邮箱已注册，重置链接已发送。`，避免账号探测；`devLink` 只在开发模式返回。

错误：`邮件服务未配置，请联系站点主人重置密码`、`请输入有效的邮箱地址`、`尝试过于频繁，请 N 分钟后再试`。

### 2.6 `resetPasswordAction`

用重置链接设置新密码。

```ts
resetPasswordAction(prevState: AuthState, formData: FormData): Promise<AuthState>
```

| 字段 | 规则 |
| --- | --- |
| `token` | 邮件链接里的原始 token |
| `password` | 10–200 字符 |
| `confirmPassword` | 与 `password` 一致 |

行为：先校验长度与两次一致，再原子消费 token；成功后更新 `password_hash`、写入 `email_verified_at`、删除该账号其余未使用的 token 与所有 Session，`redirect("/login?reset=1")`。登录页读取 `reset=1` 并显示“密码已重置，请用新密码登录。”。

错误：`新密码至少 10 位`、`两次输入的密码不一致`、`链接无效或已过期，请重新申请`。校验失败不消耗 token。

### 2.7 `changePasswordAction`

设置 → 安全里凭当前密码改密码，位于 `src/features/settings/actions.ts`。

```ts
changePasswordAction(expectedUserId: string, raw: unknown): Promise<{ ok: true } | { ok: false; message: string }>
```

入参：`{ currentPassword, password, confirmPassword }`，三个字段均为 1–200 字符，`password` / `confirmPassword` 至少 10 位。

行为：`requireWritableUser(expectedUserId)` → 读取账号 → `verifyPassword` 校验当前密码 → 比较新旧不同 → 更新哈希。当前设备保持登录，其它设备 Session 保留。

错误：`新密码至少 10 位`、`两次输入的新密码不一致`、`当前密码不正确`、`新密码不能与当前密码相同`、`账号不存在`、`登录状态已失效，请重新登录`、`尝试过于频繁，请 N 分钟后再试`（同一账号 10 次 / 10 分钟）。

成功后同时删除该账号所有未使用的验证与重置 token，旧链接立即失效。

### 2.8 `logoutAction`

删除当前 Session 与 Cookie，并跳转登录页。

```ts
logoutAction(expectedUserId: string): Promise<void>
```

退出表单绑定页面账号。当前会话已属于另一账号时跳转到 `/me`，不注销该账号。其余情况销毁会话并跳转 `/login`。客户端清除当前账号的随记草稿，保留待同步队列。


列表回跳保留有效筛选，超过上限先舍弃搜索词，再退回列表路径。快速收藏优先保留完整网址，过长时先舍弃标题，仍超限则返回 `/save?reenter=1`，提示重新粘贴。
### 2.9 `requirePageUser`

页面专用鉴权。

```ts
requirePageUser(nextPath?: string): Promise<{ id: string; email: string }>
```

未登录时重定向 `/login`；传入 `nextPath` 时重定向 `/login?next=<encodeURIComponent(nextPath)>`。已登录返回用户。

`next` 由 `safeNextPath` 校验：只接受以单个 `/` 开头的站内路径，拒绝 `//`、反斜杠与控制字符，长度上限 500。该规则同时用于登录页展示与登录/注册成功后的回跳。

## 3. 收藏与文件夹接口

### 3.1 `GET /api/sites` · `preview`

抓取网页元信息，用于新增或编辑收藏时预填。请求头参数为 `{ op: "preview", expectedUserId: string, url: string }`，URL trim 后须为 1–2000 字符。成功返回 `{ ok: true, preview: SitePreview }`。编辑时的「重新读取」只更新表单，点击保存后才持久化。

```ts
type SitePreview = {
  url: string;
  title: string;
  summary: string | null;
  siteName: string | null;
  faviconUrl: string | null;
  coverUrl: string | null;
};
```

每次抓取扣减 1 次用户抓取配额（600 次 / 小时）。超限返回“请求过于频繁，请稍后再试”。

抓取规则：

| 项 | 规则 |
| --- | --- |
| 协议 | 仅 `http` / `https` |
| 主机 | 拒绝 `localhost`、`*.localhost`、`0.0.0.0` |
| IPv4 | 拒绝 `0/8`、`10/8`、`127/8`（含 `127.1` 等缩短写法）、`169.254/16`、`172.16/12`、`192.168/16`、`100.64/10`、`192.0.0/24`、`192.0.2/24`、`198.18/15`、组播与保留段 |
| IPv6 | 拒绝 `::1`、`::`、`fc00::/7`、`fe80::/10`，并检查 `::ffff:` 映射地址 |
| DNS | 解析出的所有地址都必须是公网地址 |
| 连接 | 把已校验的 IP 固定到 `undici` 连接层（自定义 `lookup`），避免校验后再解析 |
| 重定向 | 手动跟随，最多 3 次；每一跳重新校验主机与 DNS |
| 超时 | 8 秒 |
| 响应体 | 最多 2MB，超限立即取消 |
| 内容类型 | 仅 HTML 或 `text/plain` |

元信息优先级：

| 字段 | 来源 |
| --- | --- |
| `title` | `og:title` → `<title>` → 主机名 |
| `summary` | `og:description` → `meta[name=description]` → `twitter:description` |
| `siteName` | `og:site_name` → 主机名 |
| `faviconUrl` | `link[rel~=icon]` → `/favicon.ico` |
| `coverUrl` | `og:image` → `twitter:image` |

常见失败包括“链接格式不正确”“不能抓取本机或内网地址”“域名解析失败”“抓取超时”“重定向次数过多”“页面超过 2MB，无法抓取”或“该链接不是网页”。

已知边界：连接已绑定到校验时解析出的地址，DNS rebinding 窗口关闭；上游若在连接建立前更换 DNS 记录，本次抓取会失败而不是访问新地址。

### 3.2 `createBookmarkAction`

本节及 §3.3–3.8 的写入成功后按以下范围调用 `revalidatePath`。

| 操作 | 重新校验的路径 |
| --- | --- |
| 网站新增、编辑 | `/sites` |
| 批量删除、移动、新建、重命名或删除文件夹 | 按 `kind` 仅重新校验 `/sites`、`/ai/skills`、`/ai/prompts` 或 `/ai/terms` |

新增收藏。

```ts
createBookmarkAction(expectedUserId: string, input: unknown): Promise<ActionResult<{ id: string; bookmark: Bookmark }>>
```

输入：

```ts
{
  url: string;
  title: string;
  summary: string | null;
  note: string;
  folderId: string | null;
  tags: string[];
  siteName: string | null;
  faviconUrl: string | null;
  coverUrl: string | null;
}
```

校验：

| 字段 | 规则 |
| --- | --- |
| `url` | 非空，归一化后必须是 `http` / `https` |
| `title` | 1–200 字符 |
| `summary` | 最多 500 字符，可为 `null` |
| `note` | 最多 2000 字符；空字符串存为 `null` |
| `folderId` | UUID 或 `null` |
| `tags` | 最多 8 个，每个 1–20 字符 |
| `siteName` | 最多 80 字符 |
| `faviconUrl` / `coverUrl` | 合法 URL 或 `null` |

成功返回新收藏 `id` 和 `bookmark`。网站新增、编辑及 Skills 保存、编辑、单条刷新均返回与列表一致的 `bookmark`，不含 `userId` 和 `meta.skillMd`。同一用户、同一分类下 URL 已存在时返回：

```json
{ "ok": false, "message": "这个链接已经收藏过了", "id": "<已有收藏 id>" }
```

注意：该分支的消息与 `id` 同时存在，但类型上属于失败分支；客户端当前只展示 `message`，不跳转到已有条目。

URL 归一化会：

1. 去掉 hash。
2. 域名转小写并去掉开头的 `www.`。
3. 清除 URL 内嵌的账号密码。
4. 删除 `utm_*`、`fbclid`、`gclid`、`ref`、`spm` 参数。
5. 去掉路径末尾斜杠。

### 3.3 `updateBookmarkAction`

更新收藏的标题、摘要、备注、文件夹、标签与元信息。

```ts
updateBookmarkAction(expectedUserId: string, id: string, input: unknown): Promise<ActionResult<{ bookmark: Bookmark }>>
```

输入沿用 `createBookmarkAction` 的字段，编辑表单另传 `original`，包含最初读取的 `title`、`summary`、`folderId`、`tags`、`note` 和可选的 `siteName`、`faviconUrl`、`coverUrl`。

- **`url` 会被校验，却不会被写入数据库。** 收藏创建后 URL 不可修改；客户端在编辑模式下也禁用了链接输入框。
- 更新条件为 `id + userId + kind`（固定为 `site`），无法修改其他用户的条目或其它分类的数据。
- 更新语句校验原值，已写入相同目标值时允许重试。携带 `original` 且不再匹配时提示已修改或删除，保留输入供复制核对。兼容不携带原值的调用，此时缺失记录返回“条目不存在”。
- 成功后更新 `updated_at`。

### 3.4 `deleteBookmarksAction`

批量删除收藏。

```ts
deleteBookmarksAction(expectedUserId: string, kind: CollectionKind, ids: string[]): Promise<ActionResult>
```

规则：

- `kind` 只能是 `site`、`skill`、`prompt` 或 `term`；`ids` 必须为 1–500 个合法 UUID。
- 删除条件为 `userId + kind + id IN (ids)`（Drizzle `inArray`），数组参数由驱动展开，不拼接字符串。
- 删除是永久的，不进入回收站。

### 3.5 `moveBookmarksAction`

批量移动收藏到文件夹或“未分类”。

```ts
moveBookmarksAction(
  expectedUserId: string,
  kind: CollectionKind,
  ids: string[],
  folderId: string | null,
): Promise<ActionResult<{ moved: number }>>
```

规则：

- `kind` 必须为 `site`、`skill`、`prompt` 或 `term`。
- `ids` 必须为 1–500 个合法 UUID。
- `folderId` 为 `null` 时移到未分类；非空时必须是当前用户、同一 `kind` 的文件夹。
- 更新条件同时带 `userId`、`kind` 与 `id IN (ids)`，返回实际更新行数。
- 客户端对超过 500 条的选择自动分批，并汇总 `moved`。

错误：`收藏类型不正确`、`请选择要移动的条目`、`文件夹不存在`、`登录状态已失效，请重新登录`。

### 3.6 `createFolderAction`

新建文件夹。

```ts
createFolderAction(
  expectedUserId: string,
  kind: CollectionKind,
  rawName: string,
  parentId: string | null,
): Promise<ActionResult<{ id: string }>>
```

规则：

| 项 | 规则 |
| --- | --- |
| `kind` | `site`、`skill`、`prompt` 或 `term`；决定文件夹归属的分类 |
| `rawName` | trim 后 1–24 字符 |
| `parentId` | `null` 或合法 UUID；非空时必须是当前用户、同一 `kind` 的文件夹 |
| 排序 | 同级 `position` 取当前最大值 + 1 |

错误：

- 名称不合规：`文件夹名称需为 1–24 个字符`
- 父文件夹 ID 格式错误：`父文件夹不存在`
- 同级同名返回 `已存在同名文件夹`。根级由部分唯一索引拦截，非根级有 `(user_id, kind, parent_id, name)` 唯一索引。

### 3.7 `renameFolderAction`

重命名文件夹。

```ts
renameFolderAction(expectedUserId: string, kind: CollectionKind, id: string, originalName: string, rawName: string): Promise<ActionResult>
```

规则：

- 名称 trim 后 1–24 字符。
- 同时核对 `id`、会话用户、分类和原名称，允许重复提交相同的新名称。
- 未命中时提示目录已改名或删除，保留当前输入。
- 根级和非根级都由唯一索引约束，重名提示 `已存在同名文件夹`。

### 3.8 `deleteFolderAction`

删除文件夹及其子树。

```ts
deleteFolderAction(expectedUserId: string, kind: CollectionKind, id: string, originalName: string): Promise<ActionResult>
```

行为：

1. 按会话用户、分类、目录编号和确认框内的原名称删除一条目标目录。
2. 已改名或已删除时不报告成功，提示刷新核对。
3. 由 `folders.parent_id` 的 `ON DELETE CASCADE` 清除子目录。
4. 由于 `bookmarks.folder_id` 为 `ON DELETE SET NULL`，树内收藏**不会删除**，会变为未分类。

接口不区分记录不存在和不属于当前用户。

### 3.9 URL 归一化

`src/lib/validation.ts` 提供同步工具函数，保存和导入仍在服务端重新校验。

```ts
toHttpUrl(raw: string): string | null
normalizeUrl(raw: string): string | null
```

- `toHttpUrl` 在省略协议时尝试补 `https://`。
- `normalizeUrl` 仅接受 HTTP(S)，返回规范化网址或 `null`。

### 3.10 `importBookmarksAction`

批量导入网站。浏览器先解析和查重，再按每批不超过 200 条且 JSON 不超过 768 KiB 顺序调用。

```ts
importBookmarksAction(expectedUserId: string, rawEntries: unknown): Promise<
  | { ok: true; created: number; skipped: number; foldersCreated: number }
  | { ok: false; message: string }
>
```

输入：

```ts
Array<{
  folderPath: string[];
  title: string;
  url: string;
  summary?: string | null;
  siteName?: string | null;
  faviconUrl?: string | null;
  coverUrl?: string | null;
}>
```

校验：

| 字段 | 规则 |
| --- | --- |
| 数组长度 | 1–200 |
| `folderPath` | 最多 8 段，每段 trim 后 1–24 字符 |
| `title` | trim 后 1–200 字符 |
| `url` | 归一化后必须是 `http` / `https` |
| `summary` | 可选，最多 500 字符 |
| `siteName` | 可选，最多 80 字符 |
| `faviconUrl` / `coverUrl` | 可选，合法 URL 或 `null` |

行为：

1. 调用 `requireWritableUser(expectedUserId)`，数据只写入当前用户、`kind = "site"`。
2. 对每个 URL 重新执行 `normalizeUrl`，无效条目跳过。
3. 事务内查询库中已存在的同用户、同分类 URL，过滤重复。
4. 按层级批量创建缺失文件夹；同名同父级复用，根级也由应用层去重。
5. 每 200 条插入一次 `bookmarks`，使用 `onConflictDoNothing` 兜底并发重复。
6. 新增收藏或文件夹时仅调用 `revalidatePath("/sites")`。

返回：

- `created`：实际插入的收藏数。
- `skipped`：文件内重复、库中已存在、URL 无效的条目数。
- `foldersCreated`：本次新建的文件夹数。

错误：

| 条件 | `message` |
| --- | --- |
| 数组为空、超过 200 条或字段不合规 | `导入内容不完整` |
| 所有 URL 都无效 | `没有有效的链接` |
| 未登录 | `登录状态已失效，请重新登录` |

说明：

- 该 Action 不接收文件，也不解析 HTML/JSON；解析在浏览器完成，避免 Server Action 请求体上限。
- 导入前可用 `/api/sites` 的 `importMeta` 操作抓取元信息，随后随条目传入。
- 客户端分批调用，某批失败时不会回滚之前已成功的批次。

### 3.11 `GET /api/sites` · `existing`

导入预览前按当前账号查询已存在的 URL。输入 `{ op: "existing", expectedUserId: string, urls: string[] }`，成功返回 `{ ok: true, existing: string[] }`。

- `urls` 最多 5000 条；服务端重新 `normalizeUrl` 后去重。客户端以约 7 KiB 的编码长度为分批目标，最多并发 4 批。
- 只查询当前用户、`kind = "site"`，每 1000 条分块查询。
- 返回库中已存在的归一化 URL；客户端据此从预览中剔除重复项。

### 3.12 `GET /api/sites` · `importMeta`

批量抓取导入条目的页面元信息。输入 `{ op: "importMeta", expectedUserId: string, urls: string[] }`，成功返回 `{ ok: true, results: ImportMetaResult[] }`。每项保留原请求 URL，顺序与请求一致。

```ts
type ImportMetaResult =
  | (SitePreview & { failed: false })
  | { url: string; failed: true };
```

- 每批 1–25 条，同时按编码长度分批。服务端并发 4，整批共享 8 秒截止时间。客户端并发 2 批，初次抓取 60 秒、重试 45 秒后停止发起新批次，剩余条目标记为失败。
- 单条失败只返回 URL 和 `failed: true`，客户端沿用书签标题。
- 鉴权、SSRF 与响应体限制与 §3.1 一致。
- 按本批条目数扣减用户抓取配额；超限时整批返回 `{ ok: false, message: "请求过于频繁，请稍后再试" }`，不发起网络请求。
- 抓取页面预览时不再解析封面图，`coverUrl` 固定返回 `null`；返回值不包含图片二进制。

### 3.13 `createPromptAction`

`createPromptAction(expectedUserId: string, input: unknown)` 接收标题 `title`（1–120 字符）、正文 `body`（1–20,000 字符）、可选的 `folderId` 与 `tags`。标题和正文 trim 后不能为空。正文存为 `note`，内部 `prompt://` 地址不对外跳转。成功返回 `{ ok: true, id, bookmark }`。

### 3.14 `updatePromptAction`

`updatePromptAction(expectedUserId: string, id: string, input: unknown)` 使用相同的输入字段，编辑端另传 `original: { title, note, tags, folderId }`。只操作当前用户的 `prompt` 条目，成功返回 `{ ok: true, bookmark }`。原值冲突规则同 §3.3。

### 3.15 `GET /api/collection` · `page`

术语库复用 `GET /api/collection` 的 `page`、`ids` 和 `dataset` 三种模式，均在 `X-Collection-Query` 中传 `kind: "term"` 和 `expectedUserId`。进入领域时，`folderIds` 包含该领域及其子领域。

完整数据超过上限或当前条件需使用数据库匹配时，按筛选条件分页读取。输入 `CollectionQuery & { mode: "page"; expectedUserId: string; page: number; pageSize?: number }`，成功返回 `{ ok: true, items: Bookmark[], total: number, page: number, pageSize: number }`。`items` 省略 `userId` 和 `meta.skillMd`。

`CollectionQuery`：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `kind` | `site` / `skill` / `prompt` / `term` | 收藏分类 |
| `folderIds` | string[] \| string \| null | 最多 500 个文件夹 UUID，支持数组或将每个 UUID 编为 16 字节后拼接的 Base64URL 字符串 |
| `unfiled` | boolean | 为 true 时只看未分类条目，优先于 `folderIds` |
| `tag` | string \| null | 单标签精确匹配 |
| `q` | string | 关键词 trim 后最多 120 字符，匹配标题、摘要、备注、URL、站点名、标签、Skill 来源与标识。术语还匹配 `meta` 的 `en`、`aliases`、`whenToUse`、`caution`、`related`、`example` |
| `sort` | `recent` / `oldest` / `title` / `updated` / `installs` | 排序；`installs` 读取 `meta.installs` |
| `partialOnly` | boolean? | 只看 Skills 信息不完整的条目 |

- `expectedUserId` 与会话不一致时返回 401 和 `UNAUTHENTICATED`，提示“账号已切换，请刷新页面后重试”。所有查询使用会话账号及指定分类。
- `page` 为 1–5000 的整数，`pageSize` 默认 15，最大 120。
- 返回 `total` 为同条件总数，用于“加载更多”和“选择全部 N 条结果”。
- 所有条件始终附加 `userId`；客户端传入的文件夹 id 不额外校验归属，跨账号 id 只会得到空结果。
- 参数无效提示“筛选条件不正确”，未知异常提示“加载失败，请稍后重试”。

### 3.16 `GET /api/collection` · `ids`

分页回退时供批量选择使用。输入 `CollectionQuery & { mode: "ids"; expectedUserId: string }`，成功返回 `{ ok: true, ids: string[], truncated: boolean }`。

- 最多返回 5000 个 id；超过时 `truncated: true`，前端提示只选择了前 5000 条。
- 账号绑定与失败行为同 §3.15：验证 `expectedUserId` 与会话一致后才查询，客户端字段不能改变实际归属。
- 批量删除与移动沿用每次 500 条分块调用。

### 3.17 `renameTagAction`

重命名标签；目标名称已存在时即为合并。

```ts
renameTagAction(
  expectedUserId: string,
  kind: CollectionKind,
  from: string,
  to: string,
): Promise<{ ok: true; updated: number } | { ok: false; message: string }>
```

- `kind` 必须是 `collectionKinds` 中的值；`from` 与 `to` 为 1–20 字符。
- 只更新当前用户、当前分类下包含 `from` 的收藏；`array_replace` 后按首次出现顺序去重并截断到 8 个。
- 返回更新条数；`from === to` 时返回 0，不写库。
- 写入后仅重新校验该分类的路径，即 `/sites`、`/ai/skills`、`/ai/prompts` 或 `/ai/terms`。

### 3.18 `deleteTagAction`

从当前用户、当前分类的所有收藏中移除一个标签。

```ts
deleteTagAction(
  expectedUserId: string,
  kind: CollectionKind,
  name: string,
): Promise<{ ok: true; updated: number } | { ok: false; message: string }>
```

- 只移除标签本身，不删除收藏。
- 返回受影响条数，仅重新校验该分类的路径，即 `/sites`、`/ai/skills`、`/ai/prompts` 或 `/ai/terms`。

### 3.19 `GET /api/collection` · `dataset`

读取账号某一分类的完整列表和概览。输入 `{ mode: "dataset", expectedUserId: string, kind: "site" | "skill" | "prompt" | "term" }`。`folders[].count` 已计入子树条目，术语卡包在分页模式下直接读取一级领域的计数。网站文件夹墙按需补全数据时复用该请求。`next.config.ts` 为 `/api/collection` 预置 `application/json`，本地 `next start` 可按客户端支持的编码自动压缩。缓存策略保持 `private, no-store`，客户端按 JSON 读取。

```ts
{
  ok: true;
  items: Bookmark[] | null;
  folders: Folder[];
  unfiledCount: number;
  stats: { total: number; thisWeek: number };
  tags: { name: string; count: number }[];
  fetchedAt: number; // Unix 毫秒
}
```

每账号每分类最多返回 2,000 条且列表 JSON 不超过 2 MiB，`items` 省略 `userId` 和 `meta.skillMd`。超过上限时 `items` 为 `null`，仍返回概览，Skills 还返回分页所需的 `savedExternalIds` 和 `partialCount`，客户端改用 §3.15 和 §3.16。`items: []` 表示分类中没有收藏。

### 3.20 术语写入

`src/features/terms/actions.ts` 中的三个 Action 均在 `guard()` 内调用 `requireWritableUser(expectedUserId)`，账号不一致即停止。用 Zod 校验输入，只写当前账号的 `term` 分类。会话失效返回 `UNAUTHENTICATED`，Demo 账号返回 `DEMO_READ_ONLY`，未识别异常返回 `UNKNOWN`。成功后重新校验 `/ai/terms`。

```ts
createTermAction(expectedUserId: string, input: unknown): Promise<ActionResult<{ id: string; bookmark: Bookmark }>>
updateTermAction(expectedUserId: string, id: string, input: unknown): Promise<ActionResult<{ bookmark: Bookmark }>>
importTermsAction(expectedUserId: string, input: unknown): Promise<ActionResult<{
  created: number; updated: number; skipped: number; foldersCreated: number
}>>
```

**新建与编辑**接收完整条目，成功返回列表投影。`title`、`summary`、`note` 去首尾空白后必填，长度分别为 1–80、1–300、1–4000 字符。`tags` 默认 `[]`，最多 8 项，每项 1–20 字符，校验后去重。`meta` 默认 `{}`，按 `termMetaSchema` 校验，字段和上限见 [术语字段映射](database.md#术语字段映射)。`folderId` 为 UUID 或 `null`，省略时默认 `null`。

- 输入不合法返回“术语内容不完整或超出长度限制”。指定的领域不属于当前账号或分类时返回“文件夹不存在”。
- 服务端按 `normalizeTermKey(title, meta.en)` 查重，编辑时排除自身。预查重名或并发命中唯一约束均返回“术语库中已存在同名术语”。
- 更新按 `(id, userId, kind)` 定位。`id` 非 UUID 或未匹配到条目时返回“术语不存在”。

**批量导入**接收 `{ entries, conflictMode: "skip" | "overwrite" }`。客户端先解析 JSON 或 Markdown，再提交 1–100 条结构化记录。每项沿用单条字段校验，以 `folderPath` 代替 `folderId`，默认 `[]`，最多 8 层，每层 1–24 字符。参数无效时整批返回“请检查术语内容和领域路径，每次可导入 1–100 条”。

服务端重算去重键，在同一事务内保留批内每个键的第一条。已有条目按策略跳过或覆盖，覆盖时只有非空路径才改变领域。返回新增、更新、跳过和新建领域的数量，批内重复与并发插入冲突均计入跳过。

## 4. Skills 接口

Skills 写操作位于 `src/features/skills/actions.ts`。读取使用 `GET /api/skills`，每项操作均校验会话和 `expectedUserId`。外部请求固定指向 skills.sh 与 raw.githubusercontent.com。

搜索、详情与刷新都扣减与其他抓取入口共用的用户配额（600 次 / 小时，批量刷新按条目数计费）；超限返回 `请求过于频繁，请稍后再试`，不发起外部请求。

### 4.1 `GET /api/skills` · `search`

按关键词搜索 skills.sh。输入 `{ op: "search", expectedUserId, query: string }`，成功返回 `{ ok: true, results: SkillSearchResult[] }`。

`SkillSearchResult`：

```ts
type SkillSearchResult = {
  id: string;
  source: string;
  skillId: string;
  name: string;
  installs: number;
};
```

规则：

| 项 | 规则 |
| --- | --- |
| 关键词 | trim 后 2–80 字符 |
| 上游请求 | `GET https://www.skills.sh/api/search?q=<query>&limit=100` |
| 超时 | 10 秒 |
| 过滤 | 丢弃缺少字段、`source` 不符合 `owner/repo` 或 `skillId` 含非法字符的结果 |
| 展示数量 | 请求上游 `limit=100`，过滤非法条目后全部返回，当前不做客户端截断 |

错误：

| 条件 | `message` |
| --- | --- |
| 关键词类型或长度非法 | `请输入 2–80 个字符` |
| skills.sh 不可用或返回非 2xx | `skills.sh 暂不可用，可稍后重试` |
| 未登录 | `登录状态已失效，请重新登录` |

### 4.2 `GET /api/skills` · `detail`

读取单个 Skill 的上游详情与 `SKILL.md` 快照。输入 `{ op: "detail", expectedUserId, source: string, skillId: string, force?: boolean }`，成功返回 `{ ok: true, detail: SkillDetail }`。

`SkillDetail`：

```ts
type SkillDetail = {
  source: string;
  skillId: string;
  name: string;
  summary: string | null;
  installCommand: string | null;
  installs: number | null;
  stars: string | null;
  firstSeen: string | null;
  repository: string | null;
  skillMd: string | null;
  detailUrl: string;
  partial: boolean;
};
```

规则：

- `source` 必须为 `owner/repo`，`skillId` 为单段；两段都拒绝 `.` / `..`，只允许字母、数字、点、下划线与连字符。
- 上游请求禁用自动重定向，响应体上限 2MB。
- 默认读取 5 分钟内存缓存（最多 50 条）；`force: true` 绕过缓存，用于刷新。
- `SKILL.md` 优先从 `https://raw.githubusercontent.com/{source}/main/skills/{skillId}/SKILL.md` 读取完整内容；raw 获取失败时才回退到详情页的预览片段。
- 详情页抓取失败或只返回不含详情的维护页时仍返回 `ok: true`，`partial: true`，尽量保留 `SKILL.md`，不缓存这次结果。
- 单次外部请求超时 10 秒。

错误：`技能标识不合法`、`详情读取失败，可稍后重试`、`登录状态已失效，请重新登录`。

### 4.3 `saveSkillAction`

保存或更新一个 Skill 收藏。

```ts
saveSkillAction(
  expectedUserId: string,
  input: unknown,
): Promise<
  { ok: true; id: string; created: boolean; bookmark: Bookmark } | { ok: false; message: string }
>
```

输入：

```ts
{
  detail: SkillDetail;
  folderId: string | null;
  tagNames: string[];
  note: string;
  original?: { id: string; folderId: string | null; tags: string[]; note: string | null } | null;
}
```

校验：

| 字段 | 规则 |
| --- | --- |
| `detail` | 字段结构与 `SkillDetail` 一致；`skillMd` 最多 200,000 字符；`repository` 只接受 `https://github.com/<owner>/<repo>`；`detailUrl` 必须等于 `https://www.skills.sh/<source>/<skillId>` |
| `detail.installCommand` | 可为空。非空时限 500 字符内单行 `npx skills add owner/repo` 或对应 GitHub HTTPS 地址。支持 `@技能名` 或 ` --skill 技能名`，仓库和显式技能名须与本条记录一致。历史命令无法核对时不展示、不复制，不改写历史数据 |
| `folderId` | UUID 或 `null`；非空时必须是当前用户、`kind = "skill"` 的文件夹 |
| `tagNames` | 最多 8 个，每个 1–20 字符 |
| `note` | trim 后最多 2000 字符；空字符串存为 `null` |

行为：

- `externalId` 为 `${source}/${skillId}`。
- 同一 `(userId, kind, externalId)` 已存在时返回 `created: false`，更新文件夹、标签与备注。`partial` 为真时保持原快照、标题和摘要。完整详情中个别字段缺失时保留已有值。
- 不存在时插入 `bookmarks(kind = "skill")`，返回 `created: true`。
- 整理时允许清空文件夹、标签与备注。发现弹窗传入 `original`，`null` 表示当时尚未收藏。保存状态或原整理内容已改变时返回冲突提示，不覆盖新内容。
- 成功后 `revalidatePath("/ai/skills")`。

错误包括 `保存内容不完整`、`技能标识不合法`、`安装命令与技能不匹配，请刷新详情后重试`、`文件夹不存在`、`登录状态已失效，请重新登录`。

### 4.4 `refreshSkillAction`

强制刷新单条 Skill 的元数据。

```ts
refreshSkillAction(expectedUserId: string, id: string): Promise<{ ok: true; bookmark: Bookmark } | { ok: false; message: string }>
```

规则：

- `id` 必须为 UUID，且属于当前用户、`kind = "skill"`。
- 条目缺少可解析的 Skill `meta` 时返回 `该条目缺少技能信息`。
- 抓取使用 `force: true`。抓取失败或 `partial` 为真时保留旧快照并返回错误。
- 刷新成功后更新标题、摘要与 `meta`，不修改文件夹、标签与备注。

### 4.5 `refreshSkillsAction`

批量刷新 Skill 元数据。

```ts
refreshSkillsAction(
  expectedUserId: string,
  ids: string[],
): Promise<{ ok: true; updated: number; failed: number } | { ok: false; message: string }>
```

规则：

- 最多 200 个 UUID，重复 id 会去重。
- 并发 3 个，逐个统计成功与失败。
- 单条失败不影响其他条目，返回 `{ ok: true, updated, failed }`。
- 至少一条成功时 `revalidatePath("/ai/skills")`。

错误：`请选择要刷新的条目`、`登录状态已失效，请重新登录`。

### 4.6 `GET /api/skills` · `save-state`

查询某个 Skill 是否已保存，用于从搜索结果打开详情抽屉。输入 `{ op: "save-state", expectedUserId, source: string, skillId: string }`。

```ts
{ ok: true; existing: { id: string; folderId: string | null; tags: string[]; note: string | null } | null }
```

- `source` 与 `skillId` 先经过格式校验；非法时按未保存处理。
- 按会话用户、`kind = "skill"` 与 `externalId = source/skillId` 查询。

### 4.7 `GET /api/skills` · `saved-detail`

从已保存的收藏按需读取 `SKILL.md`。输入 `{ op: "saved-detail", expectedUserId, id: UUID }`，成功返回 `{ ok: true, skillMd: string | null, updatedAt: string }`，其中 `updatedAt` 为 ISO 时间。正文缺失或无效时返回 `null`。id 非法或在当前用户的 Skill 收藏中找不到条目时返回“条目不存在”。

此操作读取本地数据库快照，不消耗外部抓取配额。客户端按账号、条目和更新时间在内存中复用，收藏写入后失效。

### 4.8 `updateSavedSkillAction`

编辑已收藏 Skill 的文件夹、标签与备注。调用 `updateSavedSkillAction(expectedUserId, id, input)`，其中 `id` 为 UUID，`input` 为 `{ folderId: string | null, tagNames?: string[], note?: string, original?: { id, folderId, tags, note } }`。校验沿用 §4.3，省略标签或备注时默认清空。只更新当前账号的 `skill` 条目，保留标题、摘要与快照，成功返回 `{ ok: true, bookmark }` 并重新校验 `/ai/skills`。

输入无效提示“保存内容不完整”。编辑端传入的 `original` 须包含同一条目编号和原整理字段。已更改或删除时提示先复制再刷新。登录失效遵循 §1.3。

## 5. 设置与 AI 生成接口

设置与 AI 生成 Action 均位于 `src/features/settings/actions.ts`，全部要求登录。对 DeepSeek 的外部请求固定指向 `https://api.deepseek.com`，不接受客户端传入地址或提供方；模型由用户在账户中选择，默认 `deepseek-chat`。

AI 生成共用每用户 30 次 / 小时的配额（`ai-user`），超限返回“请求过于频繁，请 N 分钟后再试”；网站抓取与缺失快照时的 Skill 详情抓取另扣每用户 600 次 / 小时的抓取配额。所有会请求 DeepSeek 的入口（添加账户、刷新模型、测试连接、生成备注）都先扣 `ai-user` 配额。

### 5.1 `updateProfileAction`

保存昵称与头像移除操作。图片上传独立使用 §6.3。

```ts
updateProfileAction(expectedUserId: string, input: unknown): Promise<Result<PublicUserSettings>>
```

| 字段 | 规则 |
| --- | --- |
| `displayName` | 最多 40 字符；trim 后空字符串存为 `null` |
| `avatarUrl` | 最多 500 字符，可用上传后返回的本地路径或 `null`。未改动的历史链接仅作原值比对，不写入新外链 |
| `original` | 编辑端传入 `{ displayName, avatarUrl }` 原值，用来识别并发修改 |

- 对当前用户执行 upsert，只更新改动字段。单独改名不覆盖并发上传的头像。移除头像同时清空其文件和类型。
- 成功时 `value` 含最新 `displayName` 与 `avatarUrl`，重新校验收藏、随记和个人页。
- 同字段冲突提示先保留输入再刷新。更新外部头像地址会被拒绝。

### 5.2 `GET /api/settings`

读取当前用户的 AI 账户列表、当前账户与用户 Prompt。输入 `{ expectedUserId: string }`，设置第一次进入 AI 分页及账户变更后调用。

```ts
{ ok: true; value: { accounts: PublicAiAccount[]; activeId: string | null; prompt: string | null } }
```

- `PublicAiAccount` 包含 `id`、`label`、`keyHint`、`model`、`models`、`createdAt`。`keyHint` 为 Key 的末 4 位，响应不含密钥正文或密文。
- 参数无效或账号不匹配时返回 401 和 `UNAUTHENTICATED`。其他未知异常提示“AI 设置读取失败，请稍后重试”。

### 5.3 `addAiAccountAction`

校验并新增一个 DeepSeek 账户；校验通过后才写入数据库。

```ts
addAiAccountAction(expectedUserId: string, input: unknown): Promise<Result<string>>
```

| 字段 | 规则 |
| --- | --- |
| `apiKey` | trim 后 20–200 字符 |
| `label` | 可选，最多 40 字符；空字符串存为 `null` |

- 先扣 `ai-user` 配额，再调用 `GET https://api.deepseek.com/models` 校验 Key 并读取可用模型，失败不落库。
- 默认模型优先 `deepseek-chat`，否则取上游返回的第一个。
- 使用 `AI_KEY_SECRET` 做 AES-256-GCM 加密，数据库只存密文与末 4 位；明文不返回客户端、不写日志。
- 第一个账户自动设为当前账户。
- 未配置 `AI_KEY_SECRET` 返回 `服务器未配置 AI 加密密钥`；格式不是 32 字节 base64 时返回 `服务器 AI 加密密钥格式不正确`。
- 错误：`API Key 格式不正确`、`API Key 无效，请在设置中更新`、`该 Key 没有可用模型`。

### 5.4 `deleteAiAccountAction`

删除账户，并把当前账户切到剩余账户中最近添加的一个。

```ts
deleteAiAccountAction(expectedUserId: string, id: unknown): Promise<Result>
```

- `id` 必须是 UUID，且属于当前用户。
- 没有剩余账户时当前账户置空，生成提示去设置添加。
- 错误：`账户不存在`。

### 5.5 `setActiveAiAccountAction`

切换当前使用的账户。

```ts
setActiveAiAccountAction(expectedUserId: string, id: unknown): Promise<Result>
```

- 账户必须属于当前用户；成功后 `user_settings.ai_active_account_id` 更新。

### 5.6 `updateAiModelAction`

切换某个账户使用的模型。

```ts
updateAiModelAction(expectedUserId: string, input: unknown): Promise<Result>
```

| 字段 | 规则 |
| --- | --- |
| `id` | UUID，属于当前用户 |
| `model` | trim 后 1–120 字符，且必须在该账户已保存的 `models` 列表内 |

不在列表内的模型返回 `模型不可用`。

### 5.7 `refreshAiModelsAction`

重新读取该账户的可用模型，并在当前模型不在列表时回退到默认模型。

```ts
refreshAiModelsAction(expectedUserId: string, id: unknown): Promise<Result<string[]>>
```

- 先扣 `ai-user` 配额，再请求 DeepSeek；返回最新的模型 ID 列表，同时写回 `ai_accounts.models`。

### 5.8 `testAiAccountAction`

用指定账户已保存的 Key 与其当前模型调用一次最小请求。

```ts
testAiAccountAction(expectedUserId: string, id: unknown): Promise<Result>
```

- 先扣 `ai-user` 配额，再请求 DeepSeek。
- 上游 401 返回 `API Key 无效，请在设置中更新`；402 返回 `DeepSeek 账户余额不足`。

### 5.9 内置系统 Prompt

简介备注与短标题提取均直接使用服务端内置系统 Prompt（`DEFAULT_AI_PROMPT` 与 `DEFAULT_TITLE_PROMPT`），设置页不再提供用户级自定义 Prompt。

### 5.10 `generateSiteIntroAction`

抓取网页正文并生成一句功能提炼，返回值只用于填入备注。

```ts
generateSiteIntroAction(
  expectedUserId: string,
  input: string | { url: string; content?: string },
): Promise<Result<string>>
```

规则：

- 兼容旧调用：`input` 为字符串时等价于 `{ url: input }`。
- `url` 先经过 `normalizeUrl`，非法时返回 `链接格式不正确`。
- 依次检查当前账户与 `ai-user` 配额，任一不满足直接返回错误。
- `content` 去掉首尾空白后达到 80 个非空白字符时，直接使用该正文生成：**不发起抓取，也不扣 `fetch-user` 配额**，正文截断 20000 字符。
- 没有可用 `content` 时才扣 `fetch-user` 配额并调用 `fetchSiteContent`：SSRF 校验、8 秒超时、2MB 上限、按响应头或 `<meta charset>` 解码，去掉脚本、样式、导航等节点，取 `main` → `article` → `body` 正文。
- 描述按 `og:description` → `meta[name=description]` → `twitter:description` → JSON-LD `description` 顺序取第一个非空值。
- `description` 与正文合计少于 80 个非空白字符时返回 `页面内容不足，无法生成，请手动填写或粘贴正文`，**不调用模型**。
- 正文截断 6000 字后，用当前账户与其选中的模型调用 DeepSeek；模型回复以“信息不足”开头时返回 `页面信息不足，无法可靠生成，请手动填写`。
- 成功返回清洗后的单句文本，不写数据库。

错误：

| 条件 | `message` |
| --- | --- |
| 未添加账户 | `请先在设置中添加 DeepSeek 账户` |
| AI 或抓取配额超限 | `请求过于频繁，请 N 分钟后再试` / `请求过于频繁，请稍后再试` |
| 抓取失败 | `无法读取页面内容：<原因>`，原因见下表 |
| 正文不足 | `页面内容不足，无法生成，请手动填写或粘贴正文` |
| 模型判定信息不足 | `页面信息不足，无法可靠生成，请手动填写` |
| DeepSeek 超时、401、402、429、5xx | 见 §5.14 |

抓取失败原因：

| 上游情况 | 原因文案 |
| --- | --- |
| 401 / 403 | `目标站点拒绝访问（可能需要登录或禁止抓取）` |
| 404 | `目标页面不存在` |
| 429 | `目标站点限流，请稍后重试` |
| 5xx | `目标站点暂时不可用` |
| DNS 失败 | `域名解析失败` |
| 连接超时 | `连接目标站点超时` |
| 连接被拒绝 / 重置 | `目标站点拒绝连接` / `连接被目标站点中断` |
| 证书无效 | `目标站点证书无效` |

### 5.11 `generateSkillIntroAction`

读取已保存的 Skill 快照或重新抓取详情，生成一句功能提炼。

```ts
generateSkillIntroAction(expectedUserId: string, input: unknown): Promise<Result<string>>
```

| 字段 | 规则 |
| --- | --- |
| `source` | 必须匹配 `owner/repo` |
| `skillId` | 仅允许字母、数字、点、下划线与连字符 |

规则：

- 先按 `(userId, kind = "skill", externalId = source/skillId)` 读取已保存条目及其 `meta`。
- 有 `skillMd` 时使用快照中的简介、安装命令与 `SKILL.md`，不发起抓取。
- 没有 `skillMd` 时扣减抓取配额并调用 `fetchSkillDetail`，失败返回 `无法读取 Skill 内容：<原因>`。
- 内容合计少于 80 个非空白字符时返回 `Skill 信息不足，无法生成，请手动填写`，**不调用模型**。
- 正文截断 8000 字；模型回复“信息不足”时返回 `Skill 信息不足，无法可靠生成，请手动填写`。
- 成功返回清洗后的单句文本，不写数据库。

### 5.12 `generateTitleAction`

根据提示词或随记正文提取短标题，返回值只用于填入标题输入框。

```ts
generateTitleAction(expectedUserId: string, input: unknown): Promise<Result<string>>
```

| 字段 | 规则 |
| --- | --- |
| `kind` | `"prompt"` 或 `"memo"` |
| `content` | 最多 20000 字符，压缩空白后需至少 8 个非空白字符 |

规则：

- 先做参数与字数校验，未通过时直接返回提示，**不扣 `ai-user` 配额**；不触发网页抓取，也不扣 `fetch-user` 配额。
- 依次检查当前账户与 `ai-user` 配额，复用当前账户与其选中的模型。
- 始终使用内置专用标题提取 Prompt（`DEFAULT_TITLE_PROMPT`），不拼接用户自定义的简介备注 Prompt。
- 正文截断 6000 字；返回结果经 `sanitizeAiTitle` 清洗（额外去除 `#`、编号、`标题：` 前缀与整段外层书名号/引号/加粗符号，截断 120 字符）。
- 清洗后为空或以“信息不足”开头时返回 `正文信息不足，无法提取标题，请手动填写`。
- 组件端把结果填入标题输入框；已有标题时先弹 `Confirm` 确认覆盖，用户点击保存后才持久化。

### 5.13 生成结果清洗

- 简介备注清洗（`sanitizeAiText`）：去掉代码围栏、成对引号与“介绍 / 简介 / 摘要 / 总结：”前缀，压缩空白，截断 200 字。
- 标题清洗（`sanitizeAiTitle`）：在 `sanitizeAiText` 基础上额外去除 `#`、编号、`标题：` 前缀与整段外层成对符号，截断 120 字。
- 结果为空时返回 `AI 没有返回有效内容，请稍后重试`（标题清洗后为空返回 `正文信息不足，无法提取标题，请手动填写`）。
- 组件端把结果填入对应输入框；已有内容时先确认覆盖，用户点击保存后才持久化。

### 5.14 DeepSeek 错误映射

| 上游状态 / 情况 | `message` |
| --- | --- |
| 请求超时（30 秒） | `DeepSeek 请求超时，请稍后重试` |
| 网络不可达 | `无法连接 DeepSeek，请稍后重试` |
| 401 | `API Key 无效，请在设置中更新` |
| 402 | `DeepSeek 账户余额不足` |
| 429 | `DeepSeek 请求过于频繁，请稍后再试` |
| 5xx | `DeepSeek 服务暂时不可用` |
| 其他非 2xx / 返回体无法解析 | `AI 生成失败，请稍后重试` / `AI 返回格式异常，请稍后重试` |

上游响应原文、密钥与请求体都不返回客户端。

## 6. 页面路由

页面路由如下。导出下载见 §6.1，交互读取路由见 §6.2。

| 路径 | 鉴权 | 说明 |
| --- | --- | --- |
| `/login` | 公开 | 已登录访问返回合法 `next` 或 `/sites` |
| `/` | 公开 | 重定向到 `/sites` |
| `/save` | 需要登录 | Bookmarklet 落点页，预填标题与链接 |
| `/sites` | 需要登录 | 网站收藏页。未登录重定向 `/login` |
| `/skills`、`/ai` | 兼容入口 | 转入 `/ai/skills`，旧 Skills 链接保留有效筛选 |
| `/ai/skills`、`/ai/prompts` | 需要登录 | Skills 与提示词收藏 |
| `/ai/terms` | 需要登录 | AI 术语库，登录回跳保留有效的领域、视图与筛选 |
| `/demo` | 公开 | 已配置演示账号时提供只读体验 |
| `/verify`、`/forgot`、`/reset` | 公开 | 验证邮箱、申请密码重置与重置密码 |
| `/memos` | 需要登录 | 登录后返回随记及已识别的筛选条件 |
| `/me` | 需要登录 | 我的页面，进入 AI 设置时按需读取账户信息 |

收藏、随记、个人和快速保存页面均依赖当前会话。数据结构以 [数据库迁移清单](database.md#5-迁移) 为准。

### 6.1 `GET /api/export`

从个人设置下载当前账号已同步的收藏和随记，链接随页面账号生成。

```ts
GET /api/export?format=json&expectedUserId=<UUID>
GET /api/export?format=html&expectedUserId=<UUID>
```

- Node runtime，`dynamic = "force-dynamic"`，不缓存。
- 未登录跳转 `/login`，演示账号返回 403，页面账号缺失或不一致返回 401。
- JSON 查询当前用户的所有文件夹、收藏和已同步随记。HTML 只查询网站与网站文件夹。一次下载用同一只读快照，全部查询成功并释放连接后才开始按行生成文件流，各表结果仍会驻留服务端内存。
- 响应头：`content-type` 为 `application/json` 或 `text/html`（UTF-8），`content-disposition: attachment; filename="collection-YYYY-MM-DD.json|html"`，`cache-control: private, no-store, max-age=0`。
- JSON 结构：`{ version: 2, exportedAt, user: { email }, folders: [...], bookmarks: [...], memos: [...] }`。随记每项白名单为 id、title、body、sourceUrl、tags、status、doneAt、pinnedAt、createdAt、updatedAt，无记录时为 `[]`，未置顶的 pinnedAt 为 null。收藏和随记均**不输出 `userId`**；不含 `ai_accounts`、密钥、Session、头像文件、待同步队列或草稿。
- HTML 为 `<!DOCTYPE NETSCAPE-Bookmark-file-1>` 格式，`<H3>` 表示文件夹、`<A HREF ADD_DATE>` 表示书签；标题、文件夹名与 URL 做 HTML 转义。

### 6.2 交互读取路由

下列 GET 均要求登录，使用 Node runtime 和 `dynamic = "force-dynamic"`，请求格式和状态码见 §1。

| 路径 | 用途 | 详细契约 |
| --- | --- | --- |
| `/api/sites` | 网站预览、导入查重及抓取 | §3.1、§3.11–§3.12 |
| `/api/collection` | 网站、Skills、Prompts 与术语的完整列表、分页和批选 ID | §3.15–§3.16、§3.19 |
| `/api/skills` | 搜索、上游详情、保存状态、已收藏正文 | §4.1–§4.2、§4.6–§4.7 |
| `/api/settings` | AI 账户与 Prompt | §5.2 |
| `/api/memos` | 随记列表、统计和月历 | §8 |

### 6.3 `/api/avatar`

- `GET /api/avatar?v=<version>&expectedUserId=<UUID>` 读取本人头像，未登录或账号不匹配返回 401，没有上传头像返回 404。旧版 HTTP(S) 外链不经此接口。
- `POST /api/avatar` 通过 `X-Expected-User-Id` 传递页面账号，使用 `multipart/form-data` 的 `file` 字段。服务端校验 PNG、JPEG、WebP 文件标识和 32 KiB 体积上限。账号不一致返回 401，演示写入返回 403，格式错误返回 400，超限返回 413。成功返回 `{ ok: true, avatarUrl }`，上传立即生效。
- 两种响应均禁止缓存，图片响应附带 `nosniff`。

## 7. 新增接口约定

密码自助重置已通过邮件一次性链接实现，见 §2.5 和 §2.6。

已完成：注册/登录限流、抓取配额、Bookmarklet 保存、元信息刷新、服务端分页与检索、标签管理、AI 生成备注与个人设置、数据导出。


新增 Action 的约定：

1. 函数所在文件使用 `"use server"`。
2. 受保护业务操作在 `guard()` 内调用 `requireWritableUser(expectedUserId)`，读取接口核验会话及页面账号。
3. 输入用 zod 校验，不信任客户端类型。
4. 数据访问层强制传入 `userId`。
5. 返回 `{ ok, message? }`，不把底层异常直接暴露给客户端。
6. 写操作成功后调用与分类对应的 `revalidatePath`。

## 8. 随记接口（阶段 A / B）

实现位于 `src/features/memos/actions.ts`。Action 在 `guard()` 中核对页面账号，数据库只使用会话中的用户编号。

| Action | 输入 | 成功返回 |
| --- | --- | --- |
| `createMemoAction(expectedUserId, input)` | `{ title?: string \| null, body: string, sourceUrl?: string \| null, tags?: string[], status?: "note" \| "inbox" }`，默认 `note` | `{ ok: true, memo }` |
| `syncMemoAction(input)` | 创建字段加必填 `{ clientId: UUID, expectedUserId: UUID, createdAt: ISO datetime }`，时间允许时区 offset | `{ ok: true, memo }`，可能返回同编号已存在的云端最新记录 |
| `updateMemoAction(expectedUserId, id, input)` | UUID id 与 `{ title?, body, sourceUrl?, tags, original? }` | `{ ok: true, memo }`，只更新内容 |
| `setMemoStatusAction(expectedUserId, id, status)` | UUID id 与 `"inbox" \| "done"`，目标记录必须原本为待办 | `{ ok: true, memo }` |
| `setMemoPinnedAction(expectedUserId, id, pinned)` | UUID id 与 boolean（运行时严格校验 unknown） | `{ ok: true, memo }`，包含服务端 pinnedAt |
| `deleteMemoAction(expectedUserId, id)` | UUID id | `{ ok: true }` |
| `renameMemoTagAction(expectedUserId, input)` | `{ type: "note" \| "todo", from: string, to: string }`，名称 trim 后 1–20 字符 | `{ ok: true, updated: number }`，同名不写库返回 0，目标已存在时合并 |

### 8.1 `GET /api/memos`

请求头参数为 `{ mode, expectedUserId, input }`。账号与会话不一致时返回 401 和 `UNAUTHENTICATED`，不查询随记数据。

| `mode` | `input` | 成功返回 |
| --- | --- | --- |
| `dataset` | 可省略 | `{ ok: true, items: Memo[] \| null, fetchedAt: number }`，当前账号最多 2,000 条且列表 JSON 不超过 2 MiB 时返回全部随记，超限返回 `null` 并回退分页。`fetchedAt` 为服务端毫秒时间戳，响应使用 `Cache-Control: private, no-store` |
| `list` | `{ status?: "note" \| "inbox" \| "done", createdFrom?: string, createdBefore?: string, q?: string, tag?: string, tagType?: "note" \| "todo", offset: number }`，q trim 后最多 120 字符，offset 为 0–100000 的整数 | `{ ok: true, items, total }`，固定每页 20 条；`total` 为匹配筛选的数量 |
| `summary` | `{ createdFrom: string, createdBefore: string }`，设备本地当天的 ISO 起止时间 | `{ ok: true, totals: { note, inbox, done, today }, tags }`，与当前列表搜索、标签及分页无关 |
| `days` | `{ createdFrom: string, createdBefore: string, timeZone: string }`，本地月初到下月月初的 ISO 半开区间与设备时区 | `{ ok: true, days: [{ date: "YYYY-MM-DD", inbox, total }], firstCreatedAt: string \| null }`，日期无记录时省略该行，无随记时 `firstCreatedAt` 为 `null` |

### 8.2 字段、行为与错误

`tags` 摘要为 `{ type: "note" | "todo", name: string, count: number }[]`，note 仅笔记，todo 包含待处理与已完成。查询有 status 时按该状态限定，否则 tag 与 tagType 共同限定；没有 tagType 的旧链接仍跨类型匹配同名标签。重命名先鉴权并校验类型/名称，只更新当前用户本组已同步记录，不接收客户端 userId。客户端遇到本机该类型队列未清空时先提示同步；失败走 notifyFailure 且保留弹窗输入。

`memo` 包含 id、userId、title、body、sourceUrl、tags、status、doneAt、pinnedAt、createdAt、updatedAt；日期序列化为 ISO 字符串，可空时间为 `null`。

- 新建 UI 经本机队列调用 `syncMemoAction`，先校验同步对象，再使用对象内的 `expectedUserId` 与会话核对。不一致时返回 `UNAUTHENTICATED`，不会写入。`createMemoAction` 与其他写操作一样在第一参数传页面账号。
- 同一 `clientId` 插入冲突后只按 `(id,userId)` 返回当前云端记录，不重复插入、不覆盖云端编辑；无法取回时返回编号冲突提示。格式错误提示导出本机备份后检查，其他异常由 guard 返回“云端暂时无法同步，本机记录已保留，请稍后重试”。客户端保留失败队列、暂停失效会话并提供手动重试；请求超时不代表数据库一定未写入，后续必须沿用同一编号。

- 标题可空，至多 120 字符。正文保留原文与换行，不能全为空白，最多 5000 字符；标签最多 8 个，每个 trim 后 1–20 字符。正文中的 `#xxx` 不会转为标签。
- 创建时只有未传 `sourceUrl` 才从正文提取第一个 http(s) 链接；显式 `null` / 空字符串表示不设来源。来源通过 `normalizeUrl` 规范化，非法来源视为空；不抓取网页。传入来源字符串的长度上限为 2000 字符。
- 类型独立于主题标签：`note` 为笔记，`inbox` 为待处理待办，`done` 为已完成待办。新建默认 note、可显式传 inbox，拒绝直接创建 done；旧记录不重写。笔记与待办不互转，状态接口拒绝目标 note，SQL 同时限定原记录 status 在 inbox/done 内，不能通过旧请求把笔记改为待办。
- 更新只保存标题、正文、来源、标签与 `updatedAt`，旧请求附带的 status 作为多余字段忽略，不传入数据层；记录类型、状态、完成时间、置顶时间保持。待办独立切换到 done 时写入完成时间，重新打开/撤销完成为 inbox 时清空 `doneAt`，同时更新 `updatedAt`；保留正文、来源、标签与创建时间。删除为硬删除，客户端使用 `Confirm` 确认。
- 更新、状态切换和删除同时匹配 `(id, userId)`。编辑端传入 `original: { title, body, sourceUrl, tags }`，原内容变更或条目不存在时返回 `{ ok: false, conflict: true, message }`。目标内容已相同的重试仍可成功，独立的置顶和待办状态变动不造成正文冲突。
- 首屏标签建议由服务端页面调用 `listMemoTags(userId)` 读取；成功写入后，以及挂载时设备当天区间与服务端 `initialToday`（Asia/Shanghai 当天）不同时，客户端用 `summary` 更新统计与标签。服务端并行查询会话用户的笔记、待办、已完成及区间内记录数（`countMemoTotals`）和全部标签。标签按次数降序、名称升序。
- 列表省略 `status` 时查询三种状态；省略时间区间时不限制日期。`createdFrom` / `createdBefore` 必须同时提供且为合法 ISO 时间、起点早于终点，查询条件为 `created_at >= createdFrom AND created_at < createdBefore`。今日区间由设备本地日历边界转换，使用下一日零点而非固定增加 24 小时。
- `q` trim 后最多 120 字符，在正文和来源链接做 `ilike %关键词%`，空白时不加关键词条件；`%` / `_` 保留 SQL 通配符语义。`tag` trim 后为 1–20 字符，按数组成员精确匹配，可与状态和关键词组合。列表与计数使用相同条件。服务端在查询前拒绝超长 `q`、超限或非法 `offset`。
- 列表先按当前用户与全部筛选条件过滤，再按 pinnedAt 倒序且 null 最后、createdAt 倒序、id 倒序分页；页面将置顶笔记单独置于日期组之前，未置顶记录以设备本地创建日期分组。处理时间不参与排序。
- 置顶接口先鉴权、校验 UUID 和 boolean，仅更新当前用户且状态为 note 的记录；true 使用数据库首次置顶时间，false 清空，返回完整 memo，原状态和内容不改。普通编辑保留 pinnedAt；待办状态接口无法命中笔记，不涉及笔记置顶。客户端禁止重复请求，内存模式直接更新记录，分页模式重读已加载页；置顶仅 revalidate `/memos`，不影响侧栏状态计数。新接口与查询依赖 `0010`；已于 2026-12-01 经授权在当前应用连接库执行并核验列表 SQL，真实置顶写入交互仍待验收，其他环境执行前须确认目标及授权。
- `days` 校验起止 ISO 时间、先后关系、最大 32 天及有效时区。按该时区统计会话用户每日待办和记录总数，并返回最早现存记录的 ISO 创建时间。客户端将翻月限制在首条记录日至今天，重新打开或切月时更新边界和统计。日期筛选使用列表的半开区间，可与状态、`q`、`tag` 组合。
- 随记写入仅重新校验 `/memos`。Dock 按账号订阅内存中的待办数。随记与收藏写入成功后通过 `pc-cache-sync` 广播 `{ userId, domain }`，其他标签页按账号与类型刷新。列表与导出为只读操作，不刷新路径。

| 场景 | `message` |
| --- | --- |
| 创建时正文、来源长度、标签或记录类型校验失败 | `请检查正文、标签与记录类型：正文 1–5000 字符，标签最多 8 个、每个 1–20 字符` |
| 编辑时正文、来源长度或标签校验失败 | `请检查正文与标签：正文 1–5000 字符，标签最多 8 个、每个 1–20 字符` |
| id 非法、记录不存在或不属于当前用户 | `这条随记不存在或已删除` |
| 状态非法 | `随记状态不正确` |
| 置顶参数非 boolean | `置顶状态不正确` |
| 合法 id 的置顶记录缺失、属于他人或不是 note | `笔记不存在或已删除，请刷新后重试` |
| 列表参数非法 | `筛选条件不正确` |
| 搜索 trim 后超出 120 字符 | `搜索内容最多 120 字符，请缩短后重试` |
| offset 超出 100000 | `已达到列表浏览上限，请按日期、标签或关键词缩小范围后重试` |
| 侧栏摘要日期参数非法 | `日期范围不正确` |
| 月历范围或时区非法 | `日期范围或时区不正确，请重新打开日期选择器` |

鉴权失效与未知异常复用 §1.3。客户端使用 `notifyFailure()` 呈现通用失败提示。
