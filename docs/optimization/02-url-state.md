# 02 筛选状态写入 URL

- 优先级：P1 · 类型：交互 · 规模：中
- 依赖：**04 阶段 A**（文件夹树纯函数必须先移出 `"use client"` 文件，服务端页面才能用）；建议在 03 之后
- 关联文档：`docs/PRD.md` F-06、F-15；`docs/design.md` §2；`docs/architecture.md`

## 1. 背景与现状

- `src/features/sites/components/collection-view.tsx`：`query`、`appliedQuery`、`tag`、`sort`、`view` 都是 `useState`。
- `src/features/sites/components/use-collection.ts` 的 `useFolderNavigation`：当前文件夹 `folder` 是 `useState`。
- `src/features/skills/components/skills-view.tsx`：`tab`、`query`、`appliedQuery`、`tag`、`sort`、`onlyPartial` 都是 `useState`。
- `src/features/sites/components/collection-shell.tsx`：侧栏折叠 `sidebarCollapsed` 是 `useState`。
- `src/app/sites/page.tsx` / `src/app/skills/page.tsx` 服务端只取默认条件的第一页（`sort: "recent"` / `"updated"`，15 条），通过 `initialKey` 交给 `usePagedBookmarks` 避免重复请求。

结果：刷新页面丢失文件夹与筛选；浏览器后退不会回到上一个文件夹；无法给“某个文件夹”加浏览器书签；网格/列表、侧栏折叠每次都重置。

## 2. 目标

1. 文件夹、标签、已提交的关键词、排序、Skills 的 Tab 与“仅显示不完整”写入查询参数。
2. 刷新后保持同一视图，且服务端首屏直接按 URL 条件渲染，不出现“先显示全部再跳到文件夹”的闪烁。
3. 浏览器后退 / 前进在文件夹、标签、Tab 之间切换。
4. 网格/列表与侧栏折叠记在本机（`localStorage`），不进 URL。

## 3. 非目标

- 不把分页页码、选择模式、已选 ID、弹窗开关写入 URL。
- 不把“搜索 Skills”（外部 skills.sh 搜索）的关键词写入 URL：刷新会再次消耗抓取配额。
- 不把偏好存到数据库，不做跨设备同步。
- 不改 `listBookmarks` / `listBookmarksAction` 的签名与查询逻辑。

## 4. 设计

### 4.1 参数约定

| 参数 | 适用 | 取值 | 默认（默认值不写进 URL） | 写入方式 |
| --- | --- | --- | --- | --- |
| `folder` | 两者 | 当前用户该分类下的文件夹 id，或 `unfiled` | 无 = 全部收藏 | push |
| `tag` | 两者 | 标签原文，trim 后 1–20 字符 | 无 | push |
| `q` | 两者（Skills 仅“我的 Skills”） | 已提交的关键词，trim 后 ≤120 字符 | 无 | replace |
| `sort` | 两者 | 网站：`recent` / `oldest` / `title`；Skills：`updated` / `recent` / `installs` / `title` | 网站 `recent`，Skills `updated` | replace |
| `tab` | Skills | `library` / `discover` | 有收藏时 `library`，否则 `discover` | push |
| `partial` | Skills | `1` | 无 | replace |

- 内部常量 `UNFILED = "__unfiled"` 与 URL 中的 `unfiled` 只在解析/序列化函数里互转，组件内部继续用 `UNFILED`。
- 非法值一律当作“未设置”，不报错；非法的 `folder`（不存在、属于其他分类或其他用户）在服务端丢弃，客户端挂载后用 `replaceState` 把它从 URL 里去掉。
- push 用于“换了一个地方”（文件夹、标签、Tab），让后退有意义；replace 用于“同一地方换个看法”（排序、关键词、不完整筛选），避免历史记录被刷满。
- 参数顺序固定为 `tab, folder, tag, q, sort, partial`，保证同一状态生成同一 URL。

### 4.2 新文件 `src/features/collection/url-state.ts`（不加 `"use client"`，服务端和客户端共用）

```ts
export type CollectionUrlState = {
  folder: string | null;   // 文件夹 id、UNFILED 或 null
  tag: string | null;
  q: string;
  sort: SortKey;
  tab?: "library" | "discover";   // 仅 skill
  partialOnly?: boolean;          // 仅 skill
};

export function parseCollectionUrlState(
  params: URLSearchParams | Record<string, string | string[] | undefined>,
  kind: CollectionKind,
): CollectionUrlState;

export function serializeCollectionUrlState(state: CollectionUrlState, kind: CollectionKind): string; // "" 或 "?a=b"

export function toCollectionQuery(
  state: CollectionUrlState,
  folders: Folder[],
  kind: CollectionKind,
): CollectionQuery;
```

- `string[]` 取第一个值。
- `CollectionQuery` 类型从 `src/features/sites/components/use-paged-bookmarks.ts` 移到这里，原文件改为 `import type`。
- `toCollectionQuery` 负责把 `folder` 展开成 `folderIds`（用 04 移出的 `collectSubtreeIds`）和 `unfiled`。**服务端与客户端必须都用它构造查询对象**，因为 `usePagedBookmarks` 用 `JSON.stringify(query)` 和 `initialKey` 比较，属性顺序不同就会多发一次请求。
- 先读现有 `collection-view.tsx` / `skills-view.tsx` 里构造 `query` 的代码，`toCollectionQuery` 的输出必须和现在逐字段一致（含 `partialOnly` 何时出现）。

### 4.3 服务端页面

`src/app/sites/page.tsx`、`src/app/skills/page.tsx`：

1. 增加 `searchParams: Promise<Record<string, string | string[] | undefined>>`（Next 15 是 Promise）。
2. `requirePageUser()` 后解析：`const urlState = parseCollectionUrlState(await searchParams, kind)`。
3. 取到文件夹列表后校验：`folder` 既不是 `UNFILED` 也不在列表中 → 置为 `null`。
4. 首屏查询改为 `toCollectionQuery(urlState, folders, kind)`，用它调用 `listBookmarks`（`limit: PAGE_SIZE`），`initialKey = JSON.stringify(query)`。
5. 把 `urlState` 作为 `initialUrlState` 传给视图（客户端首帧与服务端一致，避免 hydration 不一致）。
6. Skills 的默认 `tab` 仍按 `stats.total > 0` 决定；URL 有 `tab` 时以 URL 为准。

### 4.4 客户端 hook `src/features/collection/use-url-state.ts`

```ts
"use client";
export function useCollectionUrlState(kind: CollectionKind, fallback: CollectionUrlState): {
  state: CollectionUrlState;
  update: (patch: Partial<CollectionUrlState>, mode: "push" | "replace") => void;
};
```

- `state` 由 `useSearchParams()` 解析得到；URL 没有参数时与 `fallback` 合并（`fallback` 用于 Skills 的默认 `tab`）。
- `update` 计算新 URL：`pathname + serializeCollectionUrlState({ ...state, ...patch }, kind)`，与当前 URL 相同则什么都不做；否则调用 `window.history.pushState(null, "", url)` 或 `replaceState`。
- **不要用 `router.push` / `router.replace`**：它们会重新执行服务端组件、重新取首屏，和 `usePagedBookmarks` 的客户端请求重复。Next 14.1+ 的原生 `history.pushState` 会同步到 `useSearchParams()`，后退/前进也会更新它——实施前在 Next 15.5 官方文档“Using the native History API”一节核对一次。
- 换文件夹或标签时如果需要滚回顶部，保持现有行为（先确认现在是否滚动），不额外加。

### 4.5 视图改造

**`collection-view.tsx`**

- 删除 `appliedQuery`、`tag`、`sort` 的 `useState`，改从 `state` 读；`setTag(x)` → `update({ tag: x }, "push")`，`setSort` → `update({ sort }, "replace")`，提交搜索 → `update({ q: query.trim() }, "replace")`。
- 草稿 `query` 仍是本地 `useState`，初始值为 `state.q`；`state.q` 变化（后退、清除筛选）时同步：`useEffect(() => setQuery(state.q), [state.q])`。
- `useFolderNavigation(folders)` 改为 `useFolderNavigation(folders, folder, setFolder)`：`folder` 来自 `state.folder`，`setFolder` 为 `(id) => update({ folder: id }, "push")`。原来“文件夹被删除后置空”的 effect 改用 `update({ folder: null }, "replace")`。
- 面包屑“全部收藏”、侧栏点击、文件夹带点击都走同一个 `setFolder`。
- 标签管理 `onChanged` 里的 `setTag(null)` → `update({ tag: null }, "replace")`。

**`skills-view.tsx`**：同上，另加 `tab`（push）与 `partialOnly`（replace）。“搜索 Skills” Tab 内的关键词保持本地状态。

切换文件夹、标签时，现有代码如果会清空选择或退出选择模式，保持不变；如果不会，也不要顺手加。

### 4.6 本机偏好 `src/lib/preferences.ts`

```ts
export function readPreference<T extends string>(key: string, allowed: readonly T[], fallback: T): T;
export function writePreference(key: string, value: string): void;
```

- 内部 `try/catch`：Safari 隐私模式、存储被禁用时 `localStorage` 会抛错，读失败返回 `fallback`，写失败静默。
- 键名：`pc.view.site`（`grid` / `list`）、`pc.sidebar`（`open` / `collapsed`）。Skills 若也有视图切换，用 `pc.view.skill`；没有就不加。
- 只在 `useEffect` 里读（挂载后再应用），首帧使用默认值，避免 hydration 不一致；接受挂载瞬间的一次切换。若该闪动在 1440px 下明显，记录在汇报里，不改用 cookie（那是另一个任务）。

## 5. 实施步骤

1. 确认 04 阶段 A 已合并，`collectSubtreeIds` 可从非 `"use client"` 文件导入。
2. 先写 `src/features/collection/url-state.test.ts`，再实现 `url-state.ts`。
3. 实现 `use-url-state.ts` 与 `src/lib/preferences.ts`。
4. 改 `src/app/sites/page.tsx` 与 `collection-view.tsx`、`use-collection.ts`，完成网站页手工验证 1–6 项再继续。
5. 改 `src/app/skills/page.tsx` 与 `skills-view.tsx`。
6. 改 `collection-shell.tsx` 的侧栏折叠持久化，`collection-view.tsx` 的视图模式持久化。
7. 运行 `npm run check`、`npm test`、`npm run build`（改了路由页面）。若 build 提示 `useSearchParams()` 需要 Suspense 边界，在页面里给视图包一层 `<Suspense>`，fallback 用现有骨架屏。
8. 同步文档。

## 6. 测试

### 6.1 自动化 `src/features/collection/url-state.test.ts`

- 空参数 → 网站默认 `sort: "recent"`，Skills 默认 `sort: "updated"`。
- `folder=unfiled` ↔ `UNFILED` 互转。
- 网站页 `sort=installs` 视为非法，回落默认；Skills 页合法。
- `tag` 超过 20 字符、`q` 超过 120 字符被丢弃或截断（与现有 zod 规则保持一致：先看 `src/features/collection/actions.ts` 的 `querySchema`）。
- 数组参数取第一个。
- `serialize(parse(x))` 对合法输入幂等；默认值不出现在结果中；参数顺序固定。
- `toCollectionQuery` 的属性顺序与改造前视图构造的对象一致（直接断言 `JSON.stringify` 结果）。

### 6.2 手工（网站与 Skills 各做一遍）

1. 进入某个子文件夹 → 刷新：仍在该文件夹，首屏无“全部收藏”闪烁（DevTools 网络面板确认首屏后没有多一次 `listBookmarksAction`）。
2. 文件夹 A → B → 标签 X，连续后退：依次回到 B、A、全部收藏，列表随之变化。
3. 改排序、提交关键词后后退：直接离开页面（replace 生效），不会逐个撤销排序。
4. 手动把 URL 的 `folder` 改成随机 uuid、另一个账号的文件夹 id、Skills 的文件夹 id：都显示全部收藏，URL 参数被清掉，无报错。
5. 切到列表视图、折叠侧栏 → 刷新：保持。
6. 复制带参数的 URL 到新标签打开：同一视图；退出登录后打开：跳登录页，登录后回到该 URL（若 `next` 未保留查询参数，记录为遗留，不在本模块改认证）。
7. Skills：`?tab=discover` 刷新停留在搜索 Tab，且不自动发起外部搜索。

## 7. 验收标准

- [ ] §6.1 测试存在且通过；`npm run check`、`npm test`、`npm run build` 通过。
- [ ] §6.2 七项在汇报中逐条给出结果。
- [ ] `collection-view.tsx` 与 `skills-view.tsx` 中不再有 `appliedQuery`、`tag`、`sort` 的 `useState`。
- [ ] 代码中没有 `router.push` / `router.replace` 用于筛选状态。

## 8. 文档同步

- `docs/PRD.md` F-06：补“筛选状态保存在地址栏，可刷新、后退、加书签”，列出参数表。
- `docs/design.md` §2：补 URL 参数与 push / replace 规则；§5.1 侧栏折叠会记忆。
- `docs/architecture.md`：补“URL 是筛选状态的唯一来源，服务端首屏按 URL 渲染，客户端用原生 History API 更新”。
- `docs/api.md`：Action 签名不变则不改。

## 9. 风险与待确认

- **已定（2026-11-26）**：关键词 `q` 写入 URL（replace）。代价是关键词会进入浏览器历史，可接受。
- `next` 参数是否保留查询串取决于 `src/features/auth/next-path.ts` 与中间件/页面的跳转方式，本模块只观察记录，不修改认证代码。
