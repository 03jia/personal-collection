# 12 随记收件箱

- 优先级：P1 · 类型：功能 · 规模：中（分 A / B / C 三个阶段，每阶段一个分支、一个 PR）
- 依赖：无未完成模块。会新增表 `memos`，修改共享文件 `src/server/db/schema.ts`（见 `AGENTS.md` §12.6，开工前在状态表备注）。
- 关联文档：`docs/PRD.md`、`docs/database.md`、`docs/api.md`、`docs/architecture.md`、`docs/design.md`、`README.md`
- 规格基于 `origin/master` `d466c79`（2026-11-28）；行号、文件名以实施时代码为准。

## 1. 背景与现状

用户经常在手机上刷到文章、看到点子或突然有想法，现在只能发到微信“文件传输助手”或自己的聊天窗口，事后很少回看。需要一个记得快、能回顾的地方，放在本站里，和收藏共用同一个账号。

现有代码中和这个需求相关的部分：

| 事实 | 位置 | 对本模块的影响 |
| --- | --- | --- |
| 收藏只有 `site` / `skill` 两类，共用 `bookmarks` 表 | `src/lib/kinds.ts`、`src/server/db/schema.ts` | 随记**不**加入 `collectionKinds`，也不复用 `bookmarks` |
| `bookmarks.url` 为 `NOT NULL`，并有 `(user_id, kind, url)` 唯一索引；抓取、去重、卡片、导出都默认条目有 URL | `schema.ts`、`docs/database.md` §2.4 | 随记大多没有链接，所以单独建表 `memos` |
| Server Action 统一用 `requireUser()` + `guard()`，返回 `ActionResult` | `src/server/auth/session.ts`、`src/features/collection/action-guard.ts`、`src/features/sites/actions.ts` 约 28 行 | 新 Action 照抄这套写法 |
| 页面用 `requirePageUser(nextPath)` 保护，未登录跳 `/login?next=` | `src/features/auth/actions.ts` 约 361 行、`src/app/save/page.tsx` | `/memos` 照此保护 |
| 侧栏的分类切换遍历 `collectionKinds` 渲染 | `src/features/collection/components/collection-sidebar.tsx` 约 152–171 行 | 随记入口要单独加一个链接，不改 `collectionKinds` |
| 已有 `/save?url=&title=` 加 Bookmarklet，保存成功进入 `/sites` | `src/app/save/page.tsx`、PRD F-12 | “转成网站收藏”直接跳 `/save`，不写新逻辑 |
| 输入框回车提交已有处理输入法组字的写法：`if (event.nativeEvent.isComposing) return;` | `bookmark-dialog.tsx` 约 403 行 | 快速记录框沿用 |
| 项目里没有 `middleware.ts` | — | 不新增 middleware |
| 迁移脚本 `npm run db:migrate -- <file>`，不随部署自动执行 | `scripts/migrate.mjs`、`docs/database.md` §5 | 新迁移为 `0009`，生产库需用户批准后手动执行 |

## 2. 目标

1. **记得快**：打开 `/memos` 光标就在输入框里，输入后回车保存，整个过程不超过 5 秒；正文里有链接时自动记为来源。
2. **回头看**：随记默认进“待处理”。用户可以逐条标记“已处理”，在两种状态之间切换查看，也能搜索、按标签筛选、编辑和删除。
3. **不遗忘**：网站与 Skills 页的侧栏都显示“随记”入口和待处理数量。
4. **手机可用**：390px 宽度下能完成以上全部操作；阶段 C 支持“添加到主屏幕”，点开直接进入记录页。

## 3. 非目标

- 系统分享菜单直接存入（Web Share Target）、iOS 快捷指令接口、个人 API token：涉及认证，放第二版，另写规格。
- 邮件或通知提醒（对外发送消息，需用户另外同意）。
- AI 自动摘要或打标签（PRD §4.3 明确不做）。
- 文件夹、图片或附件、Markdown 渲染、富文本。
- 打开来源链接时抓取网页标题、摘要或封面（随记不调用 `preview.ts`）。
- 改动 `bookmarks` 表、`collectionKinds` 或现有收藏的行为。

## 4. 设计

### 4.1 数据：新表 `memos`

| 字段 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `id` | `uuid` | PK，默认 `gen_random_uuid()` | |
| `user_id` | `uuid` | NOT NULL，FK → `users.id`，`ON DELETE CASCADE` | 所属用户 |
| `body` | `text` | NOT NULL | 应用层限制 trim 后 1–5000 字符 |
| `source_url` | `text` | 可空 | 规范化后的 http(s) 链接，应用层限制 ≤ 2000 字符 |
| `tags` | `text[]` | NOT NULL，默认 `{}` | 最多 8 个，规则同收藏标签（PRD F-05） |
| `status` | `text` | NOT NULL，默认 `'inbox'` | `inbox` 待处理 / `done` 已处理；取值由应用层限定，与 `kind` 做法一致 |
| `done_at` | `timestamptz` | 可空 | 标记已处理的时间；改回待处理时置空 |
| `created_at` | `timestamptz` | NOT NULL，默认 `now()` | |
| `updated_at` | `timestamptz` | NOT NULL，默认 `now()` | 编辑正文、来源、标签或状态时更新 |

索引：

```sql
create index memos_user_status_created_idx on memos (user_id, status, created_at);
```

- 用 Drizzle 在 `src/server/db/schema.ts` 定义，再用 `npm run db:generate` 生成 `drizzle/0009_*.sql`。不手写快照。
- 不加 URL 去重：同一链接可以对应多条想法。
- 隔离方式与现有表相同：**所有**查询和写入都带 `eq(memos.userId, userId)`，更新和删除用 `where id = ? and user_id = ?`，命中 0 行时按“不存在”处理。

### 4.2 代码组织

```text
src/app/memos/page.tsx                 受保护页面：requirePageUser("/memos")，服务端取首屏数据
src/app/memos/loading.tsx              可选：照 sites/loading.tsx
src/server/db/memos.ts                 list / count / create / update / setStatus / delete / listMemoTags，全部带 userId
src/features/memos/schema.ts           zod 输入校验、MemoStatus 类型、常量（MEMO_PAGE_SIZE = 20、长度上限）
src/features/memos/parse.ts            纯函数 extractFirstUrl(body)
src/features/memos/actions.ts          "use server"；requireUser + guard
src/features/memos/components/         memos-view.tsx（页面）、memo-capture.tsx（输入框）、memo-item.tsx（单条）
src/app/styles/memos.css               新样式文件，在 globals.css 里 import（globals.css 是共享文件，只加一行 import）
```

不放进 `features/collection/`，不依赖 `features/sites/components/*`。需要的通用组件（`Modal`、`Confirm`、`Topbar`、`icons`、`cn`、`toast`）从 `src/components`、`src/lib` 引入。

### 4.3 Server Actions（`src/features/memos/actions.ts`）

返回值沿用 `ActionResult<T>`；错误由 `guard({ scope: "memos.<name>" })` 收敛。每个 Action 第一行 `const user = await requireUser();`。

| Action | 输入 | 输出 | 说明 |
| --- | --- | --- | --- |
| `createMemoAction(input)` | `{ body, sourceUrl?, tags? }` | `{ memo }` | 没传 `sourceUrl` 时，用 `extractFirstUrl(body)` 补上；`tags` 来自记录框的标签控件（§4.5.1）；正文原样保留 |
| `updateMemoAction(id, input)` | `{ body, sourceUrl?, tags }` | `{ memo }` | 不存在或不属于当前用户时返回“这条随记不存在或已删除” |
| `setMemoStatusAction(id, status)` | `"inbox" \| "done"` | `ActionResult` | 改为 `done` 时写 `done_at = now()`，改回 `inbox` 时置空 |
| `deleteMemoAction(id)` | `id` | `ActionResult` | 硬删除；前端先确认 |
| `listMemosAction(input)` | `{ status, q?, tag?, offset }` | `{ items, total }` | 用于“加载更多”和筛选切换；`limit` 固定为 `MEMO_PAGE_SIZE` |

- `id` 用 `z.string().uuid()` 校验。
- 标签校验与收藏一致：`z.array(z.string().trim().min(1).max(20)).max(8).default([])`。现状是 `src/features/sites/actions.ts` 约 32 行和 `src/features/skills/actions.ts` 约 28 行各有一份本地 `tagsSchema`，没有共享函数；本模块在 `features/memos/schema.ts` 里同样写一份，**不**顺手抽成共享函数（跨模块重构，记入计划“风险与待确认”即可）。去重沿用前端标签输入组件现有的行为。
- `sourceUrl` 经 `src/lib/validation.ts` 的 `safeHttpUrl` / `normalizeUrl` 处理，非法值视为空，不报错。
- 成功后调用 `revalidatePath("/memos")`；侧栏计数受影响时同时 revalidate `/sites` 和 `/skills`。
- 搜索：`q` trim 后拼成 `%${q}%`，在 `body` 和 `source_url` 上做 `ilike`，写法照 `src/server/db/bookmarks.ts` 的 `listConditions`（约 69–77 行）。现有实现**不转义** `%` 和 `_`，本模块保持一致，不单独修复。
- 排序：待处理与已处理均按 `created_at desc, id desc`，使创建日期分组与分页顺序一致。

### 4.4 `extractFirstUrl(body)`

- 从正文中取第一个 `https?://` 开头的片段，遇到空白字符或中文标点（`，。！？；：、）》」`）就截断，再去掉末尾的英文标点 `.,;:!?)]}'"`。
- 结果交给 `safeHttpUrl`，非法时返回 `null`。
- 例子：`"看这篇 https://a.com/x?y=1，很好"` → `https://a.com/x?y=1`；`"没有链接"` → `null`；`"(https://a.com/b)."` → `https://a.com/b`。
- 微信分享的文本常带 `【标题】` 和多余空格，测试要覆盖一条微信风格的样例。

### 4.5 页面 `/memos`

布局：单栏，最大宽度沿用现有内容区 token。**不使用** `CollectionShell` 和文件夹侧栏（那是收藏专用的）。从上到下：

1. **顶部**：`Topbar`，或与现有页面一致的标题区，显示“随记”和简短说明，并提供回到“网站”“Skills”的链接。
2. **快速记录框**：多行 `textarea`，`autoFocus`，占位文案“想到什么，先记下来…”。
   - Enter 或“记下”按钮保存，Shift+Enter 换行；先判断 `event.nativeEvent.isComposing`，组字时不提交。
   - 提交中禁用输入，连续回车只保存一次；成功后清空输入框并保持焦点，新条目立刻出现在列表顶部（先在本地插入，再刷新与服务端对账，做法同 PRD F-04 的文件夹）。
   - 输入框下方一行小字：识别到链接时显示“来源：域名”；为空时显示 `Enter 保存 · Shift+Enter 换行`。
   - 标签：记录框下方加标签控件，记录时可以直接选已有标签或新建标签（§4.5.1）。正文不解析 `#xxx`。
3. **筛选条**：`待处理 N` / `已处理` 两个分段按钮（默认待处理）和一个搜索框（输入停顿约 300ms 后搜索）。下面固定显示当前用户已有标签的筛选 chip，点击切换标签筛选，再点选中项取消；标签过多时手机端横向滚动，不挤压记录列表。
   - 筛选状态不写入 URL（第一版不做，保持简单）。
4. **列表**：按随记创建时的设备本地日期分组，日期倒序；同一天内按创建时间倒序，翻页加载后同日条目仍合并到同一组。每条显示正文（保留换行，超过 6 行折叠，点击展开）、来源域名（新标签页打开，`rel="noopener noreferrer"`）、标签 chip（点击即按该标签筛选）、相对时间。
   - 行操作：`标记已处理` / `移回待处理`、`编辑`（弹窗：正文、来源、标签）、`转成网站收藏`（有来源时才显示，跳 `/save?url=<来源>&title=<正文前 60 字>`）、`删除`（`Confirm` 二次确认）。
   - 标记已处理后，该条从当前列表移除，并提示“已处理 · 撤销”，撤销即调用 `setMemoStatusAction(id, "inbox")`。
   - 底部“加载更多”，每页 `MEMO_PAGE_SIZE` 条。
5. **空状态**：待处理为空时显示“收件箱清空了”，提示“临时信息和待办念头，都可以在上方记下来。”；主屏幕功能暂缓。

视觉沿用 `docs/design.md` 和 `src/app/styles/tokens.css` 里的 token、按钮和 chip 类名，不引入新颜色。浅色和深色都要正常显示。

### 4.5.1 记录框标签控件（阶段 A）

分类（灵感 / 待办 / 临时信息等）统一用标签表达，不加“类型”字段，表结构不变。

- 位置：快速记录框正下方一行。默认收起，只显示一个“+ 标签”小按钮，以及已选标签的 chip（带 × 移除）；点“+ 标签”展开一个单行输入框和常用标签建议。手机上也不要挤占输入区。
- 选已有标签：建议 chip 来自 `listMemoTags(userId)`，即当前用户所有随记的标签，按使用次数降序，同次数按名称排序。最多显示 8 个，已选的不再显示，点击即加入。输入框里有文字时，建议按包含关系过滤。
- 新建标签：在标签输入框里输入后按 Enter 或逗号加入；标签成功加入后收起选择区，已选 chip 仍显示。失焦时收起选择区但不创建未提交的草稿。规则同收藏标签：trim 后 1–20 字符、最多 8 个、重复不加；`isComposing` 时不处理。键盘焦点移到同一控件内的建议按钮时不收起，以便使用键盘选择。写法参照 `src/features/sites/components/bookmark-dialog.tsx` 约 380–435 行的标签区，在 `src/features/memos/components/memo-tag-picker.tsx` 里写一份，**不**把收藏弹窗的标签区抽成共享组件（跨模块重构）。
- 选已有标签：点击建议 chip 加入后收起选择区，已选 chip 保留。
- 键盘：标签输入框里的 Enter 只加标签，**不**保存随记；正文框里的 Enter 保存随记，同时带上已选标签。
- 保存成功后，正文和已选标签一起清空，焦点回到正文框；新建的标签立刻加入本地建议列表，不用刷新页面。
- 编辑弹窗复用同一个 `memo-tag-picker`。
- `listMemoTags` 放在 `src/server/db/memos.ts`，带 `userId` 条件，写法参照 `src/server/db/tags.ts` 的 `listTags`，但查的是 `memos` 表。`/memos` 页面首屏把结果传给组件。

### 4.6 侧栏入口与待处理计数（阶段 B）

- 在 `collection-sidebar.tsx` 的分类导航（`kind-switch`）中与“网站”“Skills”并列加入 `Link href="/memos"`，图标用 `src/components/icons.tsx` 里已有的图标（没有合适的就从 `lucide-react` 加一个导出），文案为“随记”，右侧显示待处理数量（为 0 时不显示）。折叠状态下只显示图标和 `title`。
- 数量由 `src/app/sites/page.tsx`、`src/app/skills/page.tsx` 在现有 `Promise.all` 里加一个 `countMemos(user.id, "inbox")`，通过 `SidebarConfig` 新增的可选字段 `memosInbox?: number` 传进去。不新建全局状态。

### 4.7 导出（阶段 B）

- JSON 导出新增顶层字段 `memos`（id、body、sourceUrl、tags、status、doneAt、createdAt、updatedAt）。浏览器书签 HTML 导出不变。
- 改动 `src/features/export/export.ts`、`src/app/api/export/route.ts` 和对应测试；导出格式版本号若存在则递增，不存在则不新增。

### 4.8 添加到主屏幕（阶段 C，待确认后再做）

- 新增 `src/app/manifest.ts`（Next.js 内置 Metadata Route），`name: "个人收藏夹"`、`short_name: "随记"`、`start_url: "/memos"`、`display: "standalone"`，图标复用 `public/` 下已有资源。
- iOS 主屏幕应用和 Safari 的 Cookie 互相独立：第一次打开需要重新登录一次，之后 Session 有效期 30 天。这一点要写进 README。

## 5. 实施步骤

每个阶段一个分支、一个计划文件、一个 PR；上一阶段合并后再开始下一阶段。

**阶段 A：数据层与记录页**（分支 `feat/opt-12a-ideas-core`）

1. 在 `schema.ts` 定义 `memos`，运行 `npm run db:generate` 生成 `0009`，检查生成的 SQL 只包含建表和建索引。
2. 写 `parse.ts` 及测试，再写 `schema.ts`（zod）。
3. 写 `src/server/db/memos.ts`。
4. 写 `actions.ts` 及测试（mock `requireUser`、`next/cache`、db 层，写法照 `src/features/sites/actions.test.ts`）。
5. 写 `/memos` 页面、组件和 `memos.css`，覆盖 §4.5 的 1、2、4、5（筛选条只做待处理 / 已处理切换），并完成 §4.5.1 的标签控件、`listMemoTags` 和相关测试。
6. 把 `test-account.txt` 加入 `.gitignore`（规则只匹配这一个文件）。
7. 迁移：**先问用户** `.env.local` 指向哪个库、是否允许执行 `0009`；得到同意后再运行 `npm run db:migrate -- drizzle/0009_*.sql`。
8. 用测试账号在浏览器里手工验收（§7），同步文档（§8）。

**阶段 B：搜索、侧栏入口与导出**（分支 `feat/opt-12b-memos-review`）

1. 加入搜索、可见标签筛选行和按创建日期分组的随记列表（§4.5 第 3、4 点）；筛选 chip 在移动端横向滚动。
2. 侧栏入口与计数（§4.6）。
3. JSON 导出（§4.7）。

**阶段 C：添加到主屏幕**（分支 `feat/opt-12c-memos-pwa`，开工前确认 §9 第 2 条）

1. `manifest.ts`、README 说明，在 iPhone Safari 和安卓 Chrome 上各验证一次。

## 6. 测试

| 层 | 文件 | 至少覆盖 |
| --- | --- | --- |
| 纯函数 | `src/features/memos/parse.test.ts` | §4.4 的例子、微信风格文本、无链接、`javascript:` 等非法协议返回 `null` |
| 组件 | `src/features/memos/components/memo-tag-picker.test.tsx` | Enter 和逗号加标签、`isComposing` 不加、重复不加、满 8 个后禁用、点击建议加入、已选标签不出现在建议里 |
| 组件 | `memo-capture.test.tsx` | 标签输入框里按 Enter 不保存随记；正文框 Enter 保存时带上已选标签；保存后标签清空 |
| Action | `src/features/memos/actions.test.ts` | 未登录返回 `UNAUTHENTICATED`；空正文和超长正文被拒；自动提取来源；`update` / `setStatus` / `delete` 调用 db 层时都带 `user.id`；状态非法被拒；超过 8 个标签或单个超过 20 字符被拒 |
| 组件 | `src/features/memos/components/memo-capture.test.tsx` | Enter 提交、Shift+Enter 不提交、`isComposing` 不提交、提交中重复回车只调用一次 |
| 组件（B） | `memos-view.test.tsx` 或侧栏测试 | 待处理数量为 0 时不显示 |
| 组件（B） | `memos-view.test.tsx`、`memo-tag-picker.test.tsx` | 日期分组、同日排序和翻页合组；Enter/建议选择后收起；失焦收起但不创建；标签筛选行能切换 |
| 导出（B） | `export.test.ts`、`route.test.ts` | JSON 含 `memos`，HTML 不含 |

每阶段至少运行：`npm run lint`、`npm run typecheck`、`npm test`；阶段 A 和 B 还要跑一次 `npm run build`。

## 7. 验收标准

阶段 A：

- 已登录打开 `/memos`，光标在输入框里；输入“测试 https://example.com/a，很好”回车后，列表顶部出现该条，来源显示 `example.com`，输入框清空且保持焦点。
- 中文输入法组字时按回车不会保存；Shift+Enter 换行。
- 标记已处理后条目从待处理消失，切到“已处理”能看到；点撤销后回到待处理。
- 编辑、删除（需确认）生效且刷新后不变。
- 有来源的条目点“转成网站收藏”进入 `/save`，链接和标题已预填。
- 在记录框里点“+ 标签”，新建标签 `临时信息`，再从建议里选已有标签 `待办`，在正文框输入“周一交水费”后回车：新条目带这两个标签，记录框清空，`临时信息` 出现在建议里。
- 在标签输入框里按 Enter 只加标签，不会保存随记；编辑这条随记，删掉 `待办` 标签并保存，刷新后不会回来。
- 未登录访问 `/memos` 跳 `/login?next=%2Fmemos`，登录后回到 `/memos`。
- 用账号 B 无法读取、修改、删除账号 A 的随记（Action 测试覆盖“带 userId”，另由手工或测试证明更新别人的 id 时命中 0 行）。
- 390 / 1024 / 1440 宽度、浅色 / 深色下布局正常，并截图。
- 现有 `/sites`、`/skills`、`/save` 行为不变，原有测试全部通过。

阶段 B：

- 搜索正文里的 2 个汉字能命中；点击标签 chip 只显示该标签的条目，再点一次取消。
- 待处理和已处理条目均按设备本地创建日期分组、日期倒序；同日内按创建时间倒序，加载更多不会拆散同一天。
- 标签筛选行展示已有标签并能选中/取消；390px 下可以横向滚动标签行，不出现整页横向溢出。
- 标签创建成功或选择已有标签后选择区收起，chip 保留；焦点离开标签控件后收起且不创建草稿，键盘仍可进入建议并选择。
- `/sites` 和 `/skills` 侧栏在同一分类导航组内显示“随记 N”，N 与待处理数量一致；新增或处理一条后刷新页面，数量随之变化。
- JSON 导出包含 `memos`。

阶段 C：

- 在手机上添加到主屏幕后，图标打开即进入 `/memos`（首次需要登录）。

## 8. 文档同步

| 文档 | 内容 |
| --- | --- |
| `docs/PRD.md` | 新增 F-19 随记收件箱（描述、规则、验收），§4.1 加一行，§4.2 移除对应条目，版本号 +0.1 |
| `docs/database.md` | §1 关系图加 `users 1 ─── n memos`；新增 §2.x `memos`；§5 迁移表加 `0009` 并写明生产库执行情况 |
| `docs/api.md` | 新增随记 Actions 一节 |
| `docs/architecture.md` | 代码地图加 `features/memos`、`server/db/memos.ts`、`/memos` 路由 |
| `docs/design.md` | 随记页布局、快速记录框交互、侧栏入口 |
| `README.md` | 功能列表；阶段 C 的主屏幕使用说明与 iOS 登录说明 |
| `docs/optimization/README.md` | 状态表 |

## 9. 风险与待确认

| # | 事项 | 状态 |
| --- | --- | --- |
| 1 | 迁移 `0009` 在哪个库执行、何时在生产库执行。`.env.local` 可能直接指向生产库，执行前必须向用户确认 | **待确认**（阶段 A 第 7 步前问） |
| 2 | 阶段 C 的 manifest 会让整站“添加到主屏幕”都从 `/memos` 打开，而不是 `/sites` | **待确认**（阶段 C 开工前问） |
| 3 | 表名用 `memos`，路由用 `/memos`，界面文案用“随记” | 已定（架构师） |
| 4 | 随记标签与收藏标签相互独立，不出现在收藏的标签管理里 | 已定（架构师） |
| 5 | 首页 `/` 仍跳 `/sites` | 已定（架构师） |
| 6 | 筛选状态第一版不写 URL | 已定（架构师），刻意保持简单 |
| 7 | 修改 `schema.ts`（阶段 A）和 `globals.css`（只加一行 import）属于共享文件，开工时在状态表备注 | 执行者照做 |
| 8 | 硬删除、无回收站；误删只能靠数据库备份 | 已知限制，写进 PRD |
| 9 | 分类（灵感 / 待办 / 临时信息等）统一用标签，不加“类型”字段；不解析正文 `#xxx`；记录时可在记录框里选已有标签或新建标签，阶段 A 实现 | 已定（用户，2026-11-28） |
