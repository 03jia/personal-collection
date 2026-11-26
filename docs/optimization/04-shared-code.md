# 04 共享代码收敛

- 优先级：P1 · 类型：重构 · 规模：中（分 4 个阶段，每阶段一个 PR）
- 依赖：无。02、03、08 依赖本模块阶段 A / B
- 关联文档：`docs/architecture.md`、`docs/api.md`、`AGENTS.md` §4、§5

## 1. 背景与现状

**guard 有 4 份且已走样**

| 文件 | 未登录 | 文件夹重名 | 其他错误 | 记日志 |
| --- | --- | --- | --- | --- |
| `src/features/sites/actions.ts` | “登录状态已失效，请重新登录” | 识别 `folders_user_kind_parent_name_unique` / `FOLDER_NAME_TAKEN` | “操作失败，请稍后重试” | `console.error("[collection action]")` |
| `src/features/skills/actions.ts` | 同上 | 同上 | 同上 | **不记** |
| `src/features/settings/actions.ts` | 同上 | — | `AiError` / `AiKeyConfigError` 透传 message，其余“操作失败” | **不记** |
| `src/features/collection/actions.ts` | 同上 | — | “加载失败，请稍后重试” | `console.error("[collection query]")` |

Skills 与设置里的未知异常被吞掉，线上出错没有任何线索。客户端也无法区分“未登录”和其他失败，只能比对文案字符串。

**常量重复**：`PAGE_SIZE = 15` 定义在 `src/app/sites/page.tsx`、`src/app/skills/page.tsx`、`src/features/collection/actions.ts`、`src/features/sites/components/use-paged-bookmarks.ts` 四处。

**纯函数放在客户端组件文件里**：`UNFILED`、`collectSubtreeIds`、`folderPathOf`、`folderPathLabel`、`folderRowsInTreeOrder` 定义在带 `"use client"` 的 `src/features/sites/components/folder-rail.tsx` 中，服务端页面无法安全导入（02 需要）。

**跨功能依赖**：`src/features/skills/components/skills-view.tsx` 和 `skill-drawer.tsx` 从 `@/features/sites/components/` 导入 `collection-parts`、`collection-shell`、`command-search`、`folder-rail`、`tag-manager-dialog`、`use-collection`、`use-paged-bookmarks`、`folder-dialog`、`folder-picker`。这些其实是两个分类共用的组件，放在 `sites` 下会让人误以为改它只影响网站页。

## 2. 目标

1. 一份 `guard`，所有 Action 文件共用；未知错误一律在服务端记日志；失败结果带机器可读的 `code`。
2. `PAGE_SIZE` 只定义一次。
3. 文件夹树纯函数可以被服务端导入。
4. 两个分类共用的组件放在 `src/features/collection/`，`features/skills` 不再导入 `features/sites/components`。

## 3. 非目标

- 不改任何对外文案（用户看到的提示保持逐字一致）。
- 不改 Action 的函数名、入参与成功返回结构；只在失败结构上**新增**可选字段 `code`。
- 不改 `requireUser()`、Session、限流本身。
- 不合并 `features/sites/actions.ts` 与 `features/skills/actions.ts`。

## 4. 设计与实施

### 阶段 A：文件夹树纯函数（最先做，最小）

1. 新建 `src/features/collection/folders.ts`（不加 `"use client"`），把 `UNFILED`、`collectSubtreeIds`、`folderPathOf`、`folderPathLabel`、`folderRowsInTreeOrder` 及其用到的 `FolderOption` 类型**原样剪切**过去。
2. `folder-rail.tsx` 改为从新文件导入自己用到的函数，**不要**在 `folder-rail.tsx` 里再 `export … from` 转发；用 `rg -n 'UNFILED|collectSubtreeIds|folderPathOf|folderPathLabel|folderRowsInTreeOrder|FolderOption' src` 找到所有导入方，逐个改成新路径。
3. 若已有针对这些函数的测试（`folder-rail.test.tsx`），把纯函数部分移到 `src/features/collection/folders.test.ts`；组件交互测试留在原处。
4. 验证：`npm run check`、`npm test`。

### 阶段 B：统一 guard

新建 `src/features/collection/action-guard.ts`（**不加** `"use server"`——`"use server"` 文件只能导出 async 函数，导出普通工具会构建失败；也不加 `"use client"`）：

```ts
export type FailureCode = "UNAUTHENTICATED" | "FOLDER_NAME_TAKEN" | "UNKNOWN";
export type Failure = { ok: false; message: string; code?: FailureCode };

type Options = {
  scope: string;                                   // 日志前缀，如 "sites"
  fallbackMessage?: string;                        // 默认 "操作失败，请稍后重试"
  mapError?: (error: unknown) => string | null;    // 返回文案 = 已知错误，不记日志
};

export async function guard<T>(run: () => Promise<T>, options: Options): Promise<T | Failure>;
```

处理顺序：

1. `error.message === "UNAUTHENTICATED"` → `{ ok: false, code: "UNAUTHENTICATED", message: "登录状态已失效，请重新登录" }`，不记日志。
2. `isFolderNameTaken(error)`（同文件导出：识别 `folders_user_kind_parent_name_unique`、`FOLDER_NAME_TAKEN`；08 完成后加上新索引名）→ `code: "FOLDER_NAME_TAKEN"`、“已存在同名文件夹”，不记日志。所有 Action 都做这一步，没有副作用。
3. `options.mapError?.(error)` 返回字符串 → `{ ok: false, message }`，不记日志。设置模块用它透传 `AiError` / `AiKeyConfigError`。
4. 其余：`console.error(\`[${options.scope}]\`, error)`，返回 `code: "UNKNOWN"` 与 `fallbackMessage`。

日志只打印 `error` 对象，不拼接入参（入参里可能有 API Key、密码）。

各文件替换：

| 文件 | 调用 |
| --- | --- |
| `features/sites/actions.ts` | `guard(run, { scope: "sites" })` |
| `features/skills/actions.ts` | `guard(run, { scope: "skills" })` |
| `features/settings/actions.ts` | `guard(run, { scope: "settings", mapError: (e) => (e instanceof AiError \|\| e instanceof AiKeyConfigError ? e.message : null) })` |
| `features/collection/actions.ts` | `guard(run, { scope: "collection", fallbackMessage: "加载失败，请稍后重试" })` |

写法：每个文件顶部定义一行 `const run = <T,>(fn: () => Promise<T>) => guard(fn, { scope: "sites" });`，函数体内把 `guard(async () => …)` 改成 `run(async () => …)`，避免每处重复传参。删除旧的本地 `guard` 与本地 `Failure` 类型，改为导入。

检查 `features/auth/actions.ts`：如果它也有类似 try/catch，**本阶段不动**，在汇报里列出，交给用户决定（认证相关）。

测试：新建 `src/features/collection/action-guard.test.ts`，覆盖 4 个分支，并用 `vi.spyOn(console, "error")` 断言只有第 4 分支记日志。跑现有 `src/features/settings/actions.test.ts`，确认 AI 错误文案不变。

### 阶段 C：常量

在 `src/lib/kinds.ts` 新增 `export const COLLECTION_PAGE_SIZE = 15;`（该文件已是分类级共享定义、无客户端指令，服务端与客户端都能导入）。四处 `PAGE_SIZE` 改为导入；`collection/actions.ts` 里 zod 的 `.default(PAGE_SIZE)` 同步改。

验证：`rg -n 'PAGE_SIZE = ' src` 只剩 `kinds.ts` 一处。

### 阶段 D：共享组件搬家（最后做，冲突最大）

**开工前确认 01、02、03、05 没有进行中的分支**，否则先等它们合并。

1. 新建 `src/features/collection/components/`，用 `git mv` 移动（保留历史）：
   - `collection-parts.tsx`、`collection-shell.tsx`、`collection-sidebar.tsx`、`command-search.tsx`（及测试）
   - `folder-rail.tsx`、`folder-picker.tsx`、`folder-dialog.tsx`（及测试）
   - `tag-manager-dialog.tsx`、`sidebar-tags-dialog.tsx`
   - `use-collection.ts`、`use-paged-bookmarks.ts`（及测试）
2. 移动前用 `rg -n "from \"@/features/sites/components/<名字>\"|from \"\\./<名字>\"" src` 确认每个文件确实被两个分类使用；只被网站页使用的留在 `sites`（例如 `bookmark-card`、`bookmark-dialog`、`bookmark-import-*`、`bookmarklet-dialog`）。表格以实际搜索结果为准，有出入在计划里写明。
3. 移动后相对导入（`../actions`、`./folder-rail`）会断：组件里对 `features/sites/actions` 的依赖改为 `@/features/sites/actions` 绝对路径；如果某个共享组件依赖的是网站专属 Action（如 `deleteBookmarksAction`），说明该 Action 实际是两类共用，**不要**在本阶段搬 Action，只修路径并在汇报中列出。
4. 只改 import，不改组件内部代码。`git diff -M --stat` 应显示为重命名。
5. 验证：`npm run check`、`npm test`、`npm run build`；`rg -n '@/features/sites/components' src/features/skills` 无结果。

## 5. 验收标准

- [ ] 阶段 A：`folders.ts` 无 `"use client"`；`folder-rail.tsx` 不再定义这些函数。
- [ ] 阶段 B：`rg -n 'function guard' src` 只返回 `action-guard.ts`；`action-guard.test.ts` 通过；所有用户可见文案与改造前一致（对比 `git diff` 中被删的字符串）。
- [ ] 阶段 C：`PAGE_SIZE` 只定义一次。
- [ ] 阶段 D：`features/skills` 不再导入 `features/sites/components`；`git diff -M` 为重命名。
- [ ] 每阶段 `npm run check` + `npm test` 通过，阶段 D 另加 `npm run build`。

## 6. 文档同步

- `docs/api.md`：在“错误约定”处写明失败结构 `{ ok: false; message; code? }` 与三种 `code`，说明 `code` 是给客户端判断用的，文案仍以 `message` 为准。
- `docs/architecture.md`：Action 统一经 `action-guard.ts`；未知错误记 `[scope]` 日志、不返回细节。
- `AGENTS.md` §4 代码地图加 `src/features/collection/`；§5 “通过 `guard()` 统一转换异常”补上文件路径。

## 7. 风险与待确认

- 阶段 B 让 Skills 与设置开始记日志。Vercel 日志里会多出原本被吞掉的错误，属于预期；确认日志不含 Key（只打印 error 对象，`AiError` 的 message 已是脱敏文案——实施时读 `src/server/ai/deepseek.ts` 核对）。
- 阶段 D 文件移动会让所有进行中的 UI 分支冲突，务必单独排期。
