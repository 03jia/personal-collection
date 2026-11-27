# 08 数据库加固：根级文件夹唯一索引

- 优先级：P2 · 类型：数据库 · 规模：小
- 依赖：04 阶段 B（错误映射集中在 `action-guard.ts`）
- **迁移需用户明确批准后才能在任何数据库执行；生产库由用户本人执行**
- 关联文档：`docs/database.md` §folders、§6；`AGENTS.md` §6

## 1. 背景与现状

- `src/server/db/schema.ts` 的 `folders_user_kind_parent_name_unique` 覆盖 `(user_id, kind, parent_id, name)`。Postgres 中 `NULL` 互不相等，根级文件夹（`parent_id IS NULL`）同名不会被拦截。
- `createFolder` / `renameFolder` 在写入前做应用层检查，挡住了常规操作，但两个请求并发（双击、两个标签页同时操作、书签导入批量建文件夹）时仍可能写入重名。
- `docs/database.md` §6 已给出可选索引 SQL，尚未实施。

## 2. 目标

数据库层面保证同一用户、同一分类下根级文件夹不重名；重名时用户看到的提示与现在一致（“已存在同名文件夹”）。

## 3. 非目标

- 不改为 `NULLS NOT DISTINCT`（Supabase 的 Postgres 版本需另行确认，且会改动现有索引）。
- 不删除应用层检查（它提供了更早、更友好的反馈）。
- 不处理其他表。

## 4. 设计

### 4.1 Schema

`src/server/db/schema.ts` 的 `folders` 表索引数组新增：

```ts
uniqueIndex("folders_user_root_name_unique")
  .on(table.userId, table.kind, table.name)
  .where(sql`${table.parentId} is null`),
```

实施前在 Drizzle 0.44 文档确认部分索引的 `.where()` 写法与 `sql` 导入路径（`drizzle-orm`）。运行 `npm run db:generate` 生成 `drizzle/0008_*.sql`，人工审阅：应只包含一条 `CREATE UNIQUE INDEX … WHERE "parent_id" IS NULL`。

### 4.2 存量重复数据处理

索引创建前必须没有重复，否则迁移失败。**不要把清理写进迁移文件**——合并文件夹涉及数据移动，需要人看过再执行。

1. 检查（只读，可以直接在非生产库运行）：

   ```sql
   select user_id, kind, name, count(*) as n, array_agg(id order by created_at) as ids
   from folders
   where parent_id is null
   group by user_id, kind, name
   having count(*) > 1;
   ```

2. 若有结果，编写 `scripts/dedupe-root-folders.mjs`（参照 `scripts/user.mjs` 的连接方式），对每组：保留 `created_at` 最早的一个；把其余文件夹的**收藏**（`bookmarks.folder_id`）和**子文件夹**（`folders.parent_id`）改指向保留项；子文件夹改父后若与保留项下已有子文件夹同名，脚本停止并打印冲突，交给用户手动处理；最后删除多余的根文件夹。全部在一个事务中执行，默认 `--dry-run` 只打印计划，带 `--apply` 才写入。
3. 结果为空则不写脚本，在计划里记录“检查结果为 0 行”。

### 4.3 错误映射

`src/features/collection/action-guard.ts` 的 `isFolderNameTaken` 增加识别 `folders_user_root_name_unique`。`createFolder` / `renameFolder` 不需要改。

书签导入批量建文件夹的路径（`src/features/sites/actions.ts` 中导入相关 Action，以实际代码为准）：确认它遇到重名时是“复用已有文件夹”还是报错。若是先查后建，并发下可能撞上新索引而整批失败——此时改为捕获该唯一冲突后重新查询并复用，并在计划里写明。

## 5. 实施步骤

1. 在非生产库执行 4.2 第 1 步的查询，记录结果。
2. 修改 schema、生成迁移、审阅 SQL。
3. 更新 `isFolderNameTaken`，在 `action-guard.test.ts` 增加新索引名的用例。
4. 在非生产库执行 `npm run db:migrate`，用 `\d folders`（或 Supabase 表编辑器）确认索引存在且带 `WHERE`。
5. 手工：非生产环境下在根级连续快速创建两个同名文件夹（两个标签页同时提交），只成功一个，另一个提示“已存在同名文件夹”。
6. 把生产库的检查查询、可能的去重脚本命令、迁移命令整理成步骤交给用户，由用户执行。

## 6. 验收标准

- [ ] 迁移文件只包含部分唯一索引；`npm run check`、`npm test`、`npm run build` 通过。
- [ ] 非生产库验证结果（索引存在、并发重名被拦截）写入汇报。
- [x] 生产库操作步骤已交给用户；用户已于 2026-11-27 16:02 CST 执行迁移 0008（查重 0 组，`pg_indexes` 确认索引存在，行数前后一致）。

## 7. 文档同步

- `docs/database.md`：folders 索引表加入新索引；删除“根级同名不会被该索引阻止”的说明与 §6 的“可选加固”小节，改为迁移 `0008` 的说明。
- `AGENTS.md` §6：删除“根级文件夹由应用层检查保证……不要把应用层检查说成数据库约束”，改为“根级与非根级都由唯一索引保证，应用层检查用于提前提示”。
- `docs/design.md` §9：删除“根级文件夹并发写入仍可能重名”。
