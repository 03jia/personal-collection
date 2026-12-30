# 个人收藏夹 · 数据库设计

- 版本：v1.9
- 日期：2026-11-29
- 状态：描述当前 schema；`0000`–`0009` 已在生产库执行
- 关联：[PRD](./PRD.md)｜[技术架构](./architecture.md)｜[接口文档](./api.md)｜[设计规范](./design.md)

## 1. 数据库与访问方式

- 数据库：Supabase Postgres。
- 访问方式：应用通过 `pg` 连接池 + Drizzle ORM 访问，只使用服务端连接串。
- 不启用 Supabase Auth，不使用 PostgREST，不向浏览器暴露数据库凭证。
- RLS 未启用。多租户隔离由应用层保证：所有查询和写入都必须带 `userId`。
- 所有主键使用 `gen_random_uuid()`；所有时间字段为 `timestamptz`。

```text
users 1 ─── n sessions
users 1 ─── n auth_tokens（邮箱验证与重置密码的一次性 token）
users 1 ─── 1 user_settings（个人资料、当前账户与 Prompt）
users 1 ─── n ai_accounts（每个账户一份加密 Key 与模型选择）
users 1 ─── n folders ─── n folders（自引用 parent_id，kind = site / skill / prompt / term）
users 1 ─── n bookmarks（kind = site / skill / prompt / term）
users 1 ─── n memos（独立随记）
folders 1 ─── n bookmarks（folder_id 可为 NULL）

rate_limits（与业务表无外键，按 bucket + key 计数）
```

`bookmarks` 与 `folders` 都是多分类共用表。`kind` 目前为 `site`、`skill`、`prompt` 或 `term`。应用层通过 `src/lib/kinds.ts` 限定取值，数据库层面是 `text` 加默认值，没有 `CHECK` 约束。

## 2. 表结构

### 2.1 `users`

账号主表。

| 字段 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `id` | `uuid` | PK，默认 `gen_random_uuid()` | 用户 ID |
| `email` | `text` | NOT NULL，唯一索引 `users_email_unique` | 注册时 trim 并转小写 |
| `password_hash` | `text` | NOT NULL | scrypt 哈希，格式见 §3 |
| `email_verified_at` | `timestamptz` | 可空 | 邮箱验证时间；`NULL` 表示未验证，未验证账号不能登录 |
| `created_at` | `timestamptz` | NOT NULL，默认 `now()` | 创建时间 |

索引：

```sql
create unique index users_email_unique on users (email);
```

### 2.2 `sessions`

登录会话表。浏览器持有原始 token，数据库只保存其 SHA-256。

| 字段 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `token_hash` | `text` | PK | token 的 SHA-256 十六进制 |
| `user_id` | `uuid` | NOT NULL，FK → `users.id`，`ON DELETE CASCADE` | 所属用户 |
| `expires_at` | `timestamptz` | NOT NULL | 过期时间，创建时加 30 天 |
| `created_at` | `timestamptz` | NOT NULL，默认 `now()` | 创建时间 |

索引：

```sql
create index sessions_user_idx on sessions (user_id);
```

行为：

- 每次创建 Session 前，会删除所有已过期的 Session。
- 读取时校验 `expires_at > now()`；过期记录不会自动立即清理，直到下一次创建 Session。
- 删除用户时，其 Session 随外键级联删除。

### 2.3 `folders`

多级文件夹。`parent_id` 为 `NULL` 表示根级。

| 字段 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `id` | `uuid` | PK，默认 `gen_random_uuid()` | 文件夹 ID |
| `user_id` | `uuid` | NOT NULL，FK → `users.id`，`ON DELETE CASCADE` | 所属用户 |
| `kind` | `text` | NOT NULL，默认 `'site'` | 分类：`site` / `skill` / `prompt` / `term` |
| `name` | `text` | NOT NULL | 应用层限制 1–24 个字符 |
| `parent_id` | `uuid` | 可空，FK → `folders.id`，`ON DELETE CASCADE` | 父文件夹；`NULL` 为根级 |
| `position` | `integer` | NOT NULL，默认 `0` | 同一父级内的排序位置 |
| `created_at` | `timestamptz` | NOT NULL，默认 `now()` | 创建时间 |

索引：

```sql
create index folders_user_kind_parent_idx on folders (user_id, kind, parent_id);
create unique index folders_user_kind_parent_name_unique
  on folders (user_id, kind, parent_id, name);
create unique index folders_user_root_name_unique
  on folders (user_id, kind, name)
  where parent_id is null;
```

行为与已知限制：

- 非根级文件夹由 `folders_user_kind_parent_name_unique` 保证同一用户、同一分类、同一父级下不重名。
- 根级文件夹由 `folders_user_root_name_unique` 保证同一用户、同一分类下不重名；该索引只覆盖 `parent_id is null` 的部分，生产库已于 2026-11-27 执行迁移 `0008`。
- `createFolder` 进入写操作前检查重名。`renameFolder` 在更新条件中同时核对用户、分类、目录编号和旧名称，重复提交相同的新名可以成功。两个唯一索引保证并发下的同级唯一性。
- 删除目录时核对确认时的名称和归属。外键级联删除子目录，关联收藏的 `folder_id` 改为 `NULL`，收藏本身保留。
- 不同分类可以有同名文件夹；网站收藏的文件夹不会出现在 Skills 页面。
- `position` 只用于同级排序；当前没有拖拽排序接口。

### 2.4 `bookmarks`

收藏主表。

| 字段 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `id` | `uuid` | PK，默认 `gen_random_uuid()` | 收藏 ID |
| `user_id` | `uuid` | NOT NULL，FK → `users.id`，`ON DELETE CASCADE` | 所属用户 |
| `kind` | `text` | NOT NULL，默认 `'site'` | 分类：`site` / `skill` / `prompt` / `term` |
| `external_id` | `text` | 可空 | 分类去重键，Skills 为 `source/skillId`，术语为归一化名称 |
| `folder_id` | `uuid` | 可空，FK → `folders.id`，`ON DELETE SET NULL` | 所属文件夹；`NULL` 为未分类 |
| `url` | `text` | NOT NULL | 网站和 Skills 用规范化网址，Prompt 与术语分别用内部标识 `prompt://` 和 `term://` 加 UUID |
| `title` | `text` | NOT NULL | 网站最多 200 字符，Prompt 最多 120 字符，术语 1–80 字符 |
| `summary` | `text` | 可空 | 网站最多 500 字符，术语必填 1–300 字符 |
| `note` | `text` | 可空 | 网站和 Skill 备注最多 2,000 字符，Prompt 正文最多 20,000 字符，术语指令必填 1–4,000 字符 |
| `tags` | `text[]` | NOT NULL，默认 `'{}'` | 应用层限制最多 8 个，每个 1–20 字符 |
| `site_name` | `text` | 可空 | 应用层限制 80 个字符 |
| `favicon_url` | `text` | 可空 | 应用层要求合法 URL |
| `cover_url` | `text` | 可空 | 保留历史封面 URL，新的网站预览不提取封面 |
| `meta` | `jsonb` | NOT NULL，默认 `{}` | 分类扩展数据，含 Skills 快照或术语元数据 |
| `created_at` | `timestamptz` | NOT NULL，默认 `now()` | 创建时间 |
| `updated_at` | `timestamptz` | NOT NULL，默认 `now()` | 更新时间，由应用写入 |

索引：

```sql
create unique index bookmarks_user_kind_url_unique
  on bookmarks (user_id, kind, url);
create unique index bookmarks_user_kind_external_unique
  on bookmarks (user_id, kind, external_id)
  where external_id is not null;
create index bookmarks_user_kind_created_idx
  on bookmarks (user_id, kind, created_at);
create index bookmarks_user_kind_folder_idx
  on bookmarks (user_id, kind, folder_id);
```

行为：

- 同一用户、同一分类下 URL 唯一；不同用户可以收藏同一个链接。
- Skills 与术语使用部分唯一索引 `(user_id, kind, external_id)` 去重，`external_id` 为 `NULL` 的网站收藏不参与该约束。
- 编辑网站、Skill 整理字段或 Prompt 时，将表单打开时的可编辑字段一起放入更新条件。原值不再匹配时，仅目标值已一致的重试可成功。匹配条件始终包括条目、用户和分类，刷新 Skill 元信息不覆盖用户的整理字段。
- 同一账号重复保存同一个 Skill 会更新原记录，不会新增。
- 删除文件夹时，`folder_id` 被置为 `NULL`，收藏本身保留，出现在“未分类”。
- 网站书签批量导入在单个事务内按每 200 条插入，使用 `onConflictDoNothing` 兜底并发重复；文件夹按层级批量创建，同名同父级复用。
- 网站书签导入前查重与事务内查重都按 `(user_id, kind, url)` 进行；URL 先去重，再按每 1000 条分块查询，避免 `IN` 参数过多。
- 批量移动按 `(user_id, kind, id IN (...))` 更新 `folder_id` 与 `updated_at`，单次最多 500 条；批量删除同样单次最多 500 条。
- 删除用户时，其收藏随外键级联删除。
- 没有 `ON UPDATE` 规则；主键不更新。
- `tags` 使用 Postgres 数组，没有独立的标签表；标签筛选通过数组包含判断完成。
- Skills 的 `meta` 由 `src/lib/skill-meta.ts` 中的 `skillMetaSchema` 校验。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `source` | string | 仓库来源，格式 `owner/repo` |
| `skillId` | string | 技能标识 |
| `repository` | string? | GitHub 仓库地址 |
| `installCommand` | string? | `npx skills add ...` |
| `installs` | number? | 安装量快照 |
| `stars` | string? | Stars 展示值 |
| `firstSeen` | string? | 上游首次收录时间 |
| `summary` | string? | 技能摘要 |
| `skillMd` | string? | `SKILL.md` 快照，最大 200,000 字符 |
| `detailUrl` | string | skills.sh 详情页 |
| `snapshotAt` | string | 快照时间（ISO） |
| `partial` | boolean? | 详情页抓取失败时为 `true` |

#### 术语字段映射

术语库复用 `bookmarks` 和 `folders` 的 `kind = 'term'` 记录，无需新增表或 SQL 迁移。`folder_id` 指向同一账号的领域文件夹，未分类时为 `NULL`。`title` 存中文名称，`summary` 存通俗解释，`note` 存可发给 AI 的指令，`tags` 存最多 8 个口语场景标签。

新建时生成 `url = term://<uuid>`，改名时保留。`external_id` 取 `normalizeTermKey(title, meta.en)`，优先用去首尾空白后的标题，空标题才回退英文名。合并连续空白、转小写后最多保留 160 字符。部分唯一索引 `bookmarks_user_kind_external_unique` 防止同账号的术语重名。

`src/lib/term-meta.ts` 的 `termMetaSchema` 定义以下可选字段。字符串去首尾空白，数组校验后去重。读取缺失或非法元数据时 `parseTermMeta` 返回 `{}`。

| `meta` 字段 | 类型与上限 | 用途 |
| --- | --- | --- |
| `en` | string，120 字符 | 英文名或缩写 |
| `aliases` | string[]，最多 12 项，每项 1–30 字符 | 口语别名、症状词 |
| `whenToUse` | string，600 字符 | 适用场景 |
| `caution` | string，600 字符 | 注意事项与代价 |
| `related` | string[]，最多 10 项，每项 1–40 字符 | 相关术语名称 |
| `example` | string，800 字符 | 实践案例 |

### 2.5 `rate_limits`

固定窗口限流计数，与业务表没有外键关系。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `bucket` | text | 限流维度，如 `login-ip`、`login-email`、`register-ip`、`fetch-user`、`ai-user` |
| `key` | text | 维度取值：IP、规范化邮箱或用户 id |
| `count` | integer | 当前窗口内已消耗次数，默认 0 |
| `window_start` | timestamptz | 当前窗口开始时间，默认 `now()` |

```sql
create table rate_limits (
  bucket text not null,
  key text not null,
  count integer default 0 not null,
  window_start timestamptz default now() not null,
  constraint rate_limits_bucket_key_pk primary key (bucket, key)
);
create index rate_limits_window_idx on rate_limits (window_start);
```

写入使用 `insert ... on conflict (bucket, key) do update`：窗口过期时把计数重置为本次消耗，否则累加。应用每小时清理一次超过 24 小时的记录。

### 2.6 `user_settings`

每个用户至多一行，保存个人资料与 AI 配置。没有行时按空设置处理，首次保存时插入。

| 字段 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `user_id` | `uuid` | PK，FK → `users.id`，`ON DELETE CASCADE` | 所属用户 |
| `display_name` | `text` | 可空 | 应用层限制 40 个字符 |
| `avatar_url` | `text` | 可空 | `/api/avatar?v=…` 或历史 HTTP(S) 地址，读取本地头像时另附页面账号标识 |
| `avatar_data` | `text` | 可空 | 编码为 Base64 的图片，原始字节上限 32 KiB，不进入公开设置或内容导出 |
| `avatar_mime` | `text` | 可空 | 头像文件的媒体类型 |
| `ai_active_account_id` | `uuid` | 可空，FK → `ai_accounts.id`，`ON DELETE SET NULL` | 当前使用的 DeepSeek 账户 |
| `ai_prompt` | `text` | 可空 | 自定义 Prompt，应用层限制 2000 个字符；为空时使用默认 Prompt |
| `created_at` | `timestamptz` | NOT NULL，默认 `now()` | 创建时间 |
| `updated_at` | `timestamptz` | NOT NULL，默认 `now()` | 更新时间，由应用写入 |

行为：

- 主键即 `user_id`，不存在按用户查询到多行的可能；所有读写由应用层带当前 `userId`。
- 保存资料、Prompt 都使用 `insert ... on conflict (user_id) do update`，不会覆盖未提交的其它字段。
- 头像上传单独生效，移除时同步清空地址、内容和类型。保存资料只更新变动字段，并在写入时核对这些字段的原值。并发修改其他字段不会被旧表单覆盖。
- `ai_active_account_id` 指向当前账户；账户被删除时外键置空，应用层随后回退到最近添加的账户。
- 查询公开设置时不读取任何密文；明文 Key 不落库、不返回客户端。

### 2.7 `ai_accounts`

每个用户可保存多个 DeepSeek 账户，每个账户独立保存 Key、可用模型与当前模型。

| 字段 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `id` | `uuid` | PK，默认 `gen_random_uuid()` | 账户 ID |
| `user_id` | `uuid` | NOT NULL，FK → `users.id`，`ON DELETE CASCADE` | 所属用户 |
| `label` | `text` | 可空 | 备注名称，应用层限制 40 个字符 |
| `key_encrypted` | `text` | NOT NULL | API Key 的 AES-256-GCM 密文，格式 `v1:<iv>:<tag>:<ciphertext>` |
| `key_hint` | `text` | NOT NULL | Key 末 4 位，仅用于界面展示 |
| `model` | `text` | NOT NULL | 当前选中的模型 |
| `models` | `jsonb` | NOT NULL，默认 `[]` | 添加或刷新时从 `/models` 读取的可用模型 |
| `created_at` | `timestamptz` | NOT NULL，默认 `now()` | 创建时间 |
| `updated_at` | `timestamptz` | NOT NULL，默认 `now()` | 更新时间，由应用写入 |

```sql
create index ai_accounts_user_idx on ai_accounts (user_id);
```

行为：

- 添加账户前先调用 DeepSeek `/models` 校验 Key，校验失败不写入。
- 所有读写都带 `user_id`；删除按 `(id, user_id)` 双条件。
- 密文使用环境变量 `AI_KEY_SECRET` 解密；该变量缺失或更换后，旧密文无法解密，用户需重新添加账户。
- 明文 Key 不落库、不返回客户端，界面只显示末 4 位。
- 删除账户后，`user_settings.ai_active_account_id` 由外键置空，应用层自动切到最近添加的账户。

### 2.8 `auth_tokens`

邮箱验证与重置密码的一次性 token。浏览器只持有邮件链接里的原始 token，数据库只保存其 SHA-256。

| 字段 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `token_hash` | `text` | PK | token 的 SHA-256 十六进制 |
| `user_id` | `uuid` | NOT NULL，FK → `users.id`，`ON DELETE CASCADE` | 所属用户 |
| `type` | `text` | NOT NULL | `verify_email` 或 `reset_password` |
| `expires_at` | `timestamptz` | NOT NULL | 验证 token 24 小时，重置 token 1 小时 |
| `created_at` | `timestamptz` | NOT NULL，默认 `now()` | 创建时间 |

```sql
create index auth_tokens_user_type_idx on auth_tokens (user_id, type);
```

行为：

- 签发前先删除所有已过期记录，再删除该用户同类型的旧 token；重新发送邮件会让旧链接立刻失效。
- 消费使用 `DELETE … WHERE token_hash = ? AND type = ? AND expires_at > now() RETURNING user_id`，一条语句完成校验与作废，只能成功一次。
- 过期记录在下次签发时顺带清理；删除用户时随外键级联删除。

### 2.9 `memos`

随记独立于收藏分类，不要求有 URL，不对来源去重。

新建随记的本机同步沿用现有 UUID 主键：`syncMemo` 接收客户端稳定编号和设备创建时间，插入使用 `ON CONFLICT (id) DO NOTHING`；冲突后只按 `(id,user_id)` 取回现有记录，不覆盖其内容或后续编辑，其他账号的编号返回空结果。此功能没有新增字段、索引或 SQL 迁移，无需重跑 `0009` / `0010`。浏览器 IndexedDB 仅保存尚未确认上传的新增记录，详见 architecture §7；设备时钟不准可能影响创建日期归组。

笔记/待办标签继续使用 `tags text[]`，按 `status=note` / `inbox,done` 分组聚合，不共享同名标签的计数或管理操作。重命名按当前 `user_id`、类型对应 status 和原标签限定更新，数组替换后按首次位置去重，保留正文、状态、创建时间等字段，仅更新 tags/updated_at。无需新增标签表、类型列或迁移。

| 字段 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `id` | `uuid` | PK，默认 `gen_random_uuid()` | 随记 ID |
| `user_id` | `uuid` | NOT NULL，FK → `users.id`，`ON DELETE CASCADE` | 所属用户 |
| `title` | `text` | 可空，无默认值 | 选填短标题，应用层限制最多 120 字符、空白归一化为 null；`0011` 新增，旧记录默认 null |
| `body` | `text` | NOT NULL | 非空纯文本，应用层限制最多 5000 字符 |
| `source_url` | `text` | 可空 | 规范化 http(s) 来源，最多 2000 字符 |
| `tags` | `text[]` | NOT NULL，默认 `{}` | 最多 8 个，每个 trim 后 1–20 字符 |
| `status` | `text` | NOT NULL，数据库默认仍为 `'inbox'` | 应用层限定 `note`（笔记）/ `inbox`（待办）/ `done`（已完成）；应用创建显式传入，默认 `note` |
| `done_at` | `timestamptz` | 可空 | 完成时间；重新打开或撤销完成时置空，普通编辑已完成记录保留 |
| `pinned_at` | `timestamptz` | 可空，无默认值 | 笔记置顶时间；`0010` 新增，旧记录默认 null |
| `created_at` | `timestamptz` | NOT NULL，默认 `now()` | 创建时间 |
| `updated_at` | `timestamptz` | NOT NULL，默认 `now()` | 编辑与状态变更时更新 |

```sql
create index memos_user_status_created_idx on memos (user_id, status, created_at);
```

- 所有读取和统计带 `user_id`；更新、状态切换和删除同时匹配 `(id, user_id)`，命中 0 行视为不存在。
- 列表先筛选，再按 `pinned_at DESC NULLS LAST, created_at DESC, id DESC` 分页，每页 20 条；置顶笔记独立展示，其余按设备本地创建日期分组，翻页后同一天合组。`done_at` 不参与排序。状态取值扩展未改 schema；后续置顶由 `0010` 新增一列，不新增索引，不重写历史记录。
- 列表与计数共用当前用户、可选状态、创建时间区间、关键词和标签条件：关键词 trim 后在 `title` / `body` / `source_url` 做参数化 `ilike %关键词%`，标签用 `= any(tags)` 精确匹配；`%` / `_` 保持现有通配符语义。
- 随记编辑在更新时核对原始标题、正文、来源和标签，或接受目标内容已一致的重试。置顶、完成和重开独立更新，文本编辑不会重置这些状态。
- `exportMemos(userId, tx)` 只用于 JSON 导出，按用户读取全部状态的随记，不分页。与文件夹和收藏共用一个只读事务及一致快照。HTML 导出不查询随记。
- 省略状态时读取全部三种状态；今日使用 `created_at >= createdFrom AND created_at < createdBefore` 的设备本地日历半开区间，不在客户端筛首屏数据。`getMemoSummaryAction` 与 `/memos` 首屏的三种状态总数和今日数量都由 `countMemoTotals(userId, today)` 用一条 `count(*) filter` 查询返回（首屏的今日区间是 Asia/Shanghai 当天，摘要的今日区间由设备传入），不附加页面的关键词和标签；月历 `inbox` 分子只统计未完成待办，`total` 包含三种状态。
- 创建必须显式传入 `note` / `inbox`；笔记与待办不互相转换。`updateMemo` 显式只更新标题、正文、来源、标签和 updated_at，忽略多余属性，不写 status、done_at 或 pinned_at。`setMemoStatus(userId, id, status)` 的目标仅为 inbox/done，WHERE 同时匹配 `(id, user_id)` 与原 status 在 inbox/done 内，笔记不能被命中；完成时写入当前完成时间，重新打开/撤销完成时清空，保留正文、来源、标签与创建时间。
- `setMemoPinned(userId, id, pinned)` 只匹配 `(id, user_id, status=note)`，命中 0 行返回 null；置顶写 `coalesce(pinned_at, now())`，重复请求保留首次时间，取消写 null，均更新 updated_at。普通编辑保留 pinned_at，待办状态更新不能命中笔记；不依赖客户端类型限制，不改正文、来源、标签或 created_at。
- `listMemoTags(userId)` 从当前用户全部随记展开 `tags`，按使用次数降序、名称升序返回；标签与收藏标签相互独立。
- `listMemoDays({ userId, timeZone, createdFrom, createdBefore })` 在指定月半开时间范围内，以参数化 `created_at AT TIME ZONE timeZone` 的本地日期聚合每日 `inbox` / `total`，按日期升序返回；无记录日期由月历补零。不带页面状态、标签、关键词或分页条件，不读取正文，不新增表、索引或迁移。
- `getFirstMemoCreatedAt(userId)` 仅按当前用户筛选、以 `created_at ASC LIMIT 1` 读取最早现存记录的创建时间并返回 ISO 字符串，无记录返回 `null`；不附加月份或状态条件。月历以此限定日期下界，删除最早记录后重开会取得新边界。该只读查询不涉及结构或迁移变更。
- 不从正文解析 `#标签`，只保存标签控件显式选定的值；删除随记为硬删除。

## 3. 密码哈希格式

密码不明文存储，也不可逆。格式为：

```text
scrypt$16384$<salt-hex>$<derived-key-hex>
```

| 部分 | 说明 |
| --- | --- |
| `scrypt` | 算法标识 |
| `16384` | scrypt cost `N` |
| `salt-hex` | 16 字节随机盐 |
| `derived-key-hex` | 64 字节派生密钥 |

其他参数固定为 `r=8`、`p=1`。密码在哈希前执行 Unicode NFKC 归一化。校验时使用 `timingSafeEqual` 比较派生结果。

## 4. 典型查询

以下 SQL 只用于排查与备份，应用实际通过 Drizzle 执行。

```sql
-- 某个用户的收藏总数与本周新增
select
  count(*) as total,
  count(*) filter (where created_at >= now() - interval '7 days') as this_week
from bookmarks
where user_id = $1 and kind = 'site';

-- 某个文件夹及其子树中的收藏
with recursive subtree as (
  select id from folders where id = $1 and user_id = $2 and kind = 'site'
  union all
  select f.id
  from folders f
  join subtree s on f.parent_id = s.id
  where f.user_id = $2 and f.kind = 'site'
)
select b.*
from bookmarks b
where b.user_id = $2
  and b.kind = 'site'
  and b.folder_id in (select id from subtree);

-- 某用户使用过的标签及数量
select tag, count(*) as count
from (
  select unnest(tags) as tag
  from bookmarks
  where user_id = $1 and kind = 'site'
) t
group by tag
order by tag;

-- 重命名/合并标签：替换后按首次出现顺序去重并截断到 8 个
update bookmarks
set tags = (
  select coalesce(array_agg(tag order by ord), '{}')
  from (
    select btrim(tag) as tag, min(ord) as ord
    from unnest(array_replace(tags, $3, $4)) with ordinality as u(tag, ord)
    where btrim(tag) <> ''
    group by btrim(tag)
    order by ord
    limit 8
  ) normalized
)
where user_id = $1 and kind = $2 and $3 = any(tags);

-- 检查根级同名文件夹
select user_id, name, count(*)
from folders
where parent_id is null
group by user_id, kind, name
having count(*) > 1;

-- 某个分类的收藏数量
select kind, count(*)
from bookmarks
where user_id = $1
group by kind;
```

## 5. 迁移

Schema 定义在 `src/server/db/schema.ts`，迁移文件在 `drizzle/`。

修改 schema 后：

```bash
npm run db:generate
```

检查生成的 SQL，再对目标数据库执行：

```bash
npm run db:migrate -- drizzle/<生成的迁移文件>.sql
```

迁移脚本按文件在事务内执行，失败会回滚该文件。迁移不会随 Vercel 部署自动运行。应用、维护脚本和 Drizzle 共用远程 `verify-full` 校验，预览环境应先验证证书链和连接主机名，配置见 [README](../README.md#环境变量)。

当前有 13 份 SQL 迁移。新库按顺序执行，已有库只执行尚未应用的迁移。执行前确认目标、备份与授权。历史执行记录只适用于当时的目标库。

| 文件 | 内容 |
| --- | --- |
| `drizzle/0000_loud_shotgun.sql` | 创建 `users`、`sessions`、`folders`、`bookmarks` 及索引 |
| `drizzle/0001_collection_kinds.sql` | 为 `bookmarks` 增加 `kind`、`external_id`、`meta`，为 `folders` 增加 `kind`，并重建分类相关索引 |
| `drizzle/0002_volatile_manta.sql` | 创建 `rate_limits` 表与 `window_start` 索引 |
| `drizzle/0003_cold_wendigo.sql` | 创建 `user_settings` 表及指向 `users` 的级联外键 |
| `drizzle/0004_pretty_wolf_cub.sql` | 创建 `ai_accounts` 表与索引，为 `user_settings` 增加 `ai_active_account_id` 外键 |
| `drizzle/0005_sudden_storm.sql` | 删除 `user_settings.ai_key_encrypted` 与 `ai_key_hint`，Key 改由 `ai_accounts` 保存 |
| `drizzle/0006_overconfident_ronan.sql` | 删除 `bookmarks.archived`，索引改为 `bookmarks_user_kind_created_idx` |
| `drizzle/0007_same_masked_marvel.sql` | 创建 `auth_tokens` 表与索引，为 `users` 增加 `email_verified_at`，并把存量账号标记为已验证 |
| `drizzle/0008_fixed_kate_bishop.sql` | 新增根级文件夹部分唯一索引 `folders_user_root_name_unique` |
| `drizzle/0009_worried_garia.sql` | 创建 `memos`、用户外键和 `memos_user_status_created_idx`；2026-11-28 已在生产库执行并核验 |
| `drizzle/0010_memo_pins.sql` | 仅 ADD COLUMN memos.pinned_at timestamptz，可空无默认值；2026-12-01 已经授权在当前应用连接的生产库执行并只读核验 |
| `drizzle/0011_memo_title.sql` | 仅 ADD COLUMN memos.title text，可空无默认值；2026-12-15 已经授权在当前应用连接的库执行迁移 |
| `drizzle/0012_user_avatar_blob.sql` | 增加 `user_settings.avatar_data` 与 `avatar_mime`，均为可空文本 |

`0011` 与 `0012` 的快照须与 `drizzle/meta/_journal.json` 一致。快照仅供 Drizzle 比较结构，不能代替执行 SQL。缺少 0011 的随记标题或 0012 的头像字段会触发 PostgreSQL `42703` 缺列错误。发版前逐环境核对这些字段。

`0001` 尚未应用到生产库时，`/sites` 与 `/skills` 的 `kind` 查询会失败；`0002` 未应用时，登录、注册与抓取会因缺少 `rate_limits` 表而失败；`0003` 未应用时，设置页读取与保存资料会失败；`0004` 与 `0005` 未应用时，AI 账户管理与生成会失败；`0006` 未应用时旧列仍存在，不影响新代码运行，但归档列会保留在库中；`0007` 未应用时登录、注册与设置会因缺少 `email_verified_at` 或 `auth_tokens` 而失败；`0008` 未应用时根级文件夹仍有并发重名窗口，新代码可正常运行。`0000`–`0009` 的既有生产执行记录保持，本轮未重跑或全面复验。`0010` 缺列会使新代码的随记查询失败；当前应用连接库的迁移与只读查询核验已完成，其他环境仍须单独确认授权和迁移状态。新库部署时先确认目标数据库，再按文件名顺序运行，现有库不要重跑旧迁移。

`0007` 里的 `UPDATE "users" SET "email_verified_at" = now()` 是刻意的：存量账号都是邮箱主人自己注册的，不补这一句会让所有人在上线后都无法登录。之后再注册的账号必须完成邮件验证。

`0009` 仅包含 `memos` 建表、用户外键和索引，不修改已有表或数据；记录框标签选择不改变表结构，无需重新生成迁移。经用户确认目标生产库 `aws-1-ap-northeast-1.pooler.supabase.com` 并授权后，已于 2026-11-28 12:08–12:10 CST（执行与核验窗口）运行 `npm run db:migrate -- drizzle/0009_worried_garia.sql`，一次成功。执行前 `users` 为 2 行；执行后通过 `information_schema.tables` 确认 `public.memos` 存在，通过 `pg_indexes` 确认 `memos_user_status_created_idx` 存在，`indexdef` 为 `CREATE INDEX memos_user_status_created_idx ON public.memos USING btree (user_id, status, created_at)`；`pg_constraint` 确认用户外键含 `ON DELETE CASCADE`；`users` 仍为 2 行。回滚方式是 `drop table if exists memos;`，会删除全部随记及其索引，执行前须另行确认并备份随记数据。迁移不会随部署自动运行。

`0010` 已于 2026-12-01 05:23（Asia/Shanghai）经本轮用户授权，在当前应用使用的上述生产主机完成执行与只读核验。执行前 `public.memos` 缺少 `pinned_at`，原列表 SQL 的 EXPLAIN 返回 `42703`，确认缺列。应用与迁移脚本的连接变量回退顺序不同，本轮在进程内将应用实际选择的连接固定为迁移脚本的 `DATABASE_URL`，未修改环境文件或持久配置；复核默认 schema 为 public 后，通过现有事务脚本仅执行 `drizzle/0010_memo_pins.sql`，设置 5 秒锁等待、15 秒语句超时，返回 `migrated` 且退出码为 0。执行后确认新列为 `timestamp with time zone`、允许 null、无默认值；按报错账号过滤的随记数执行前后均为 3，现有 3 条的 `pinned_at` 均为空；原列表 SQL 在只读事务中执行并仅返回聚合计数，既有 `memos_user_status_created_idx` 与关联 users 的级联外键仍存在。未创建、修改或删除真实随记，没有测试记录需清理；未验收真实页面的置顶/取消、转换清理或跨账号交互。已应用该迁移的库不要重复运行。

## 6. 维护脚本

脚本读取 `DATABASE_URL`，回退到 `POSTGRES_URL_NON_POOLING` 或 `POSTGRES_URL`，并移除连接串中的 `sslmode`。

```bash
# 重置密码，至少 10 位
npm run user:reset -- user@example.com "new-password"

# 删除账号及其 Session、文件夹与收藏
npm run user:delete -- user@example.com
```

删除账号不可恢复。执行前应确认目标邮箱，并对生产数据库做好备份。

### 根级同名文件夹唯一索引（迁移 0008）

迁移 `drizzle/0008_fixed_kate_bishop.sql` 新增根级部分唯一索引：

```sql
create unique index folders_user_root_name_unique
  on folders (user_id, kind, name)
  where parent_id is null;
```

执行前必须先确认没有重复的根级文件夹（检查查询见 `docs/plans/plan-2026-11-27-1028.md`），否则索引创建会失败并回滚。若存在重复，需要人工清理：把重复文件夹中的收藏与子文件夹合并到保留项后再删除多余文件夹，不能直接删除收藏。

生产库已于 2026-11-27 16:02 CST 执行该迁移：执行前查重为 0 组；执行后 `pg_indexes` 确认 `folders_user_root_name_unique` 存在，`indexdef` 为 `CREATE UNIQUE INDEX folders_user_root_name_unique ON public.folders USING btree (user_id, kind, name) WHERE (parent_id IS NULL)`；执行前后行数一致（`folders` 65 行、根级 15 行、`users` 2 行）。回滚方式是 `drop index if exists folders_user_root_name_unique;`。

## 7. 安全与备份

- 不启用 RLS 意味着数据库连接串一旦泄露，攻击者可读取所有账号数据。连接串只放在服务端环境变量中。
- 所有新增查询必须包含 `where user_id = $currentUser`；更新与删除必须同时匹配 `id` 与 `user_id`。
- 不把 `password_hash`、`token_hash`、`ai_accounts.key_encrypted` 或连接串写入日志。
- `ai_accounts.key_encrypted` 只是密文；没有 `AI_KEY_SECRET` 无法还原。备份数据库时不要把该密钥与备份放在同一位置。
- 备份建议使用 Supabase 控制台的数据库备份能力，或在维护窗口用 `pg_dump` 导出；备份文件不得提交到仓库。
- 恢复备份前先停止写入，确认目标数据库与环境变量指向正确。
