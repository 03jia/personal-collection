# 03 错误页、加载失败与登录失效

- 优先级：P1 · 类型：健壮性 · 规模：小–中
- 依赖：**04 阶段 B**（需要失败结果里的 `code: "UNAUTHENTICATED"`）
- 关联文档：`docs/design.md` §7、§10；`docs/PRD.md` F-15

## 1. 背景与现状

- `src/app/` 下没有 `error.tsx`、`not-found.tsx`、`global-error.tsx`：服务端取数抛错时显示 Next 默认错误页（生产环境是一行英文），访问不存在的路径显示默认 404。
- `src/features/sites/components/use-paged-bookmarks.ts`：筛选变化后的首次加载、`loadMore`、`reload` 失败时只 `toast.error(result.message)`。首次加载失败后 `items` 已被清空，列表区域会显示**“没有匹配的收藏”空状态**——这是错误信息，用户会以为数据没了。
- 会话过期时，所有 Action 返回“登录状态已失效，请重新登录”，只是一条 toast，没有去登录的入口；用户得自己刷新。
- `src/features/auth/next-path.ts` 的 `safeNextPath` 与 `/login?next=` 已经支持登录后跳回。

## 2. 目标

1. 路由级错误和 404 有符合设计风格的中文页面，并提供“重试”/“回到收藏”。
2. 列表加载失败时在列表区域原位显示错误与“重试”按钮，不显示空状态。
3. 任何 Action 返回未登录时，统一提示并提供“重新登录”，登录后回到当前页面。

## 3. 非目标

- 不加错误上报服务（Sentry 等）。
- 不改 Session 有效期、Cookie 或 `requireUser()` 逻辑。
- 不做离线检测、自动重试。

## 4. 设计

### 4.1 路由错误页

**`src/app/error.tsx`**（必须 `"use client"`，签名 `{ error: Error & { digest?: string }; reset: () => void }`）

- 布局：复用 `empty-state` / `empty-plate` 样式（见 `src/features/sites/components/collection-parts.tsx` 的 `EmptyState`），垂直居中于视口，`min-h-screen`、`app-bg`。
- 图标：`icons.tsx` 中已有的警告类图标；没有就新增一个 lucide 导出，遵守 `strokeWidth=1.6`。
- 文案：标题“页面出了点问题”，说明“可能是网络或服务暂时不可用。你的收藏没有受影响。”；若有 `error.digest`，在下方用 `font-mono text-xs text-muted` 显示“错误编号 {digest}”，便于对照服务端日志。不显示 `error.message`。
- 按钮：主按钮“重试”→ `reset()`；次按钮“回到收藏”→ `<a href="/sites">`（用 `<a>` 强制整页加载，避开坏掉的客户端状态）。
- `useEffect(() => console.error(error), [error])`。

**`src/app/not-found.tsx`**：标题“找不到这个页面”，说明“链接可能已失效。”，按钮“回到收藏”。服务端组件即可。

**`src/app/global-error.tsx`**：根布局本身出错时使用，必须自带 `<html lang="zh-CN"><body>`；内容同 `error.tsx` 的精简版，只放“重试”。因为根布局失效时 `globals.css` 可能也没加载，用少量内联样式保证可读。

页面 `<title>`：not-found 用 `export const metadata = { title: "页面不存在" }`。

### 4.2 列表加载失败原位显示

`use-paged-bookmarks.ts`：

- 新增状态 `error: string | null`。
- 首次加载失败：`setError(result.message)`，**不 toast**（原位已显示）；成功或开始新请求时 `setError(null)`。
- `loadMore` 失败：保留已有列表，继续 toast，同时把 `loadMoreError` 设为 true，“加载更多”按钮文案变为“加载失败，点击重试”。
- `reload` 失败：保留旧列表 + toast（现状），不进入整块错误态。
- 新增 `retry()`：用当前 `queryRef` 重新执行首次加载逻辑（把 effect 里的请求体抽成内部函数，effect 和 `retry` 共用，不要复制）。
- 返回值加 `error`、`retry`、`loadMoreError`。

视图（`collection-view.tsx`、`skills-view.tsx`）渲染优先级：`loading` 骨架 → `error` 错误块 → 空状态 → 列表。

错误块：复用 `EmptyState`，标题“加载失败”，说明用 `error`（服务端文案，如“加载失败，请稍后重试”），操作区一个 `btn btn-secondary`“重试”。容器加 `role="alert"`，让读屏读出。

### 4.3 登录失效统一处理

新建 `src/lib/action-feedback.ts`（`"use client"`）：

```ts
export function notifyFailure(result: { message: string; code?: string }): void;
```

- `code === "UNAUTHENTICATED"`：
  `toast.error("登录状态已失效", { id: "session-expired", description: "重新登录后会回到当前页面。", duration: Infinity, action: { label: "重新登录", onClick: () => window.location.assign(\`/login?next=${encodeURIComponent(location.pathname + location.search)}\`) } })`。
  固定 `id` 让多次失败只显示一条。实施前在 `node_modules/sonner` 的类型定义里核对 `action` 与 `duration` 的写法。
- 其他：`toast.error(result.message)`。

把客户端里所有 `toast.error(result.message)`（处理 Action 失败的那类）替换为 `notifyFailure(result)`：先 `rg -n 'toast.error\((result|res|failed)\.message\)' src` 列清单写进计划，逐个替换。表单内联显示错误的地方（登录、注册、设置表单的 `role="alert"` 区）不改，它们本来就在原位。

4.2 的整块错误态遇到 `code === "UNAUTHENTICATED"` 时：错误块的按钮改为“重新登录”，行为同上，不显示“重试”。

## 5. 实施步骤

1. 确认 04 阶段 B 已合并。
2. 新增 `error.tsx`、`not-found.tsx`、`global-error.tsx`。
3. 先写 `use-paged-bookmarks.test.tsx` 的新用例（§6.1），再改 hook。
4. 改两个视图的渲染优先级。
5. 新增 `action-feedback.ts` 并替换调用点。
6. `npm run check`、`npm test`、`npm run build`（新增了路由文件）。
7. 手工验证、同步文档。

## 6. 测试

### 6.1 自动化

`src/features/sites/components/use-paged-bookmarks.test.tsx`（若 04 阶段 D 已搬家，以新路径为准）：

- 筛选变化后 Action 返回失败 → `error` 为文案、`items` 为空、未调用 `toast.error`。
- 调 `retry()` 且成功 → `error` 为 null、`items` 有数据。
- `loadMore` 失败 → 已有 `items` 保留、`loadMoreError` 为 true。

`src/lib/action-feedback.test.ts`：mock `sonner`，断言未登录时带 `id: "session-expired"` 与 `action`，其他失败只传 message。

### 6.2 手工

1. 访问 `/not-exist`：中文 404，按钮回到 `/sites`。
2. 在 `src/app/sites/page.tsx` 临时 `throw new Error("test")`（**验证后删除，不提交**）：显示错误页，“重试”可用。
3. DevTools 把网络设为 Offline 后切换文件夹：列表区出现“加载失败 + 重试”，不出现“没有匹配的收藏”；恢复网络点重试成功。
4. 登录后在另一个标签页退出，再回原标签页保存一条收藏：出现带“重新登录”的提示，点击后登录，回到原页面（含查询参数）。
5. 连续触发三次未登录失败：只有一条提示。

## 7. 验收标准

- [ ] 三个路由文件存在，`npm run build` 通过。
- [ ] §6.1 测试通过；`npm run check`、`npm test` 通过。
- [ ] §6.2 五项在汇报中逐条给出结果；第 2 项的临时代码不在 diff 中。

## 8. 文档同步

- `docs/design.md` §7：补错误页、列表加载失败、登录失效三段文案；§10 勾选“空状态、加载失败、无结果都有明确文案”（验证后）。
- `docs/architecture.md`：补错误边界与 `notifyFailure` 的约定。
- `AGENTS.md` §7：客户端处理 Action 失败统一用 `notifyFailure`。

## 9. 风险与待确认

- `next` 是否完整保留查询串，以 `safeNextPath` 现有行为为准（它允许 `?`，截断 500 字符），本模块不改。
