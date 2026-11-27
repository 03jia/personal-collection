# 11 树形列表与客户端内存缓存

- 优先级：P1 · 类型：交互 / 性能 · 规模：大
- 依赖：02（URL 状态）已完成；04 阶段 D（共享组件）已完成。树形列表会改 `collection-view.tsx`、`skills-library-tab.tsx` 与共享的 collection 组件，开工前确认 07 没有同时修改这些文件。
- 关联文档：`docs/design.md`、`docs/architecture.md`、`docs/PRD.md`、`docs/optimization/README.md`

## 1. 背景与现状

### 1.1 Sites 的文件夹树

`src/features/sites/components/collection-view.tsx`（行号基于 `c38e061`）：

- `rootMode`（约 179 行）：`folder === null && !appliedQuery.trim() && !tag`，只有根层级且没有关键词、标签时才成立。
- `showFolders`（约 180 行）：没有关键词、标签，且位于根层级或当前文件夹还有子文件夹时为真。
- `foldersHere`（约 182 行）：根层级取 `rootFolders`，未分类取空，其余取当前文件夹的直接子文件夹。
- `foldersByParent`（约 183–193 行）：按 `parentId` 分组，供递归树使用。
- `renderTreeRows(parentId, depth)`（约 226–264 行）：递归渲染文件夹行；行内展开按钮只展开子文件夹，文件夹名称按钮直接进入该文件夹，行尾只有条数。
- 目前只有“根层级 + 列表视图”使用 `renderTreeRows(null, 0)`（约 522 行）；根层级网格视图使用 `FolderBand` 卡片（约 477–486 行）。
- 非根层级的子文件夹在约 546–551 行统一渲染 `FolderBand`，没有判断 `view`。这是本规格 §4.2 的 Bug。

现状总结：

| 页面 / 层级 | 视图 | 当前文件夹展示 |
| --- | --- | --- |
| Sites 根层级 | 网格 | `FolderBand` 卡片 |
| Sites 根层级 | 列表 | `renderTreeRows`，只显示文件夹，不显示收藏预览 |
| Sites 任意文件夹 | 网格 | 子文件夹 `FolderBand` 卡片 |
| Sites 任意文件夹 | 列表 | 子文件夹仍是 `FolderBand` 卡片（Bug） |

### 1.2 Skills 的文件夹展示

- `src/features/skills/components/skills-view.tsx` 负责 Tab、抽屉、`CollectionShell` 组装；`usePagedBookmarks` 在约 124 行调用，返回的 `reload` 作为 `useBookmarkSelection` 的 `onChanged`（约 148 行）。
- `src/features/skills/components/skills-library-tab.tsx` 的 `showFolders`（约 143 行）只在“无关键词、无标签、有子文件夹”时为真；当前子文件夹用 `FolderBand` 卡片（约 346–351 行）。
- Skills 没有网格 / 列表切换，根层级不显示文件夹树，而是直接显示全部 Skills 列表；只有进入某个文件夹后才在列表上方显示子文件夹卡片。

### 1.3 分页与缓存现状

- `src/features/collection/components/use-paged-bookmarks.ts` 当前没有缓存。
- `src/lib/kinds.ts` 的 `COLLECTION_PAGE_SIZE = 15`。
- `loadFirstPage`（约 40–64 行）先清空 `items`、`total`，置 `loading=true`，请求成功后写入；失败时显示页内错误。
- `loadMore`（约 72–100 行）请求下一页，追加并按 `item.id` 去重，`pageRef` 加 1。
- `reload`（约 109–128 行）按 `pageRef.current` 并行重取所有页，成功后整体替换；失败时保留旧数据并 `notifyFailure`。
- `requestRef` 已经能丢弃过期请求，但没有“相同键 / 相同页不重复请求”的机制，也没有跨组件共享的请求结果。
- SSR 页面 `src/app/sites/page.tsx`（约 48、59 行）与 `src/app/skills/page.tsx`（约 61、71 行）都取第一页 15 条，并把 `JSON.stringify(query)` 作为 `initialKey`。

结果：每次进入文件夹、切换筛选或从文件夹返回都要重新请求；同一文件夹的展开预览、进入文件夹、后退回来无法复用已有数据。

## 2. 目标

1. Sites 与 Skills 的文件夹列表统一为树形列表：点整行展开 / 收起，行尾“打开”按钮进入文件夹。
2. 展开文件夹后显示该文件夹的前 30 条收藏；底部提供“加载更多”和“进入文件夹”。加载更多每次增加一页 15 条。
3. 修复网格模式进入子目录后切到列表，子文件夹仍显示卡片的 Bug；先写失败测试，再修。
4. 在 `use-paged-bookmarks` 上增加模块级、标签页内存缓存：同一次页面会话内，返回已访问的筛选条件时立即显示缓存内容，不显示骨架屏；后台按缓存的页数重新请求并替换。
5. 缓存最多 50 个查询键，按最近访问淘汰；任何增删改成功后清空缓存，避免展示旧数据。
6. 展开文件夹时预取 2 页（30 条），并与进入该文件夹时的缓存键、页数完全对齐。

## 3. 非目标

- 不引入 SWR、React Query、Redis、Service Worker、localStorage 或服务端缓存。
- 不改数据库 schema、Server Action 签名、鉴权、查询条件或 URL 参数语义。
- 不做跨标签页、跨设备或刷新后仍然存在的缓存；F5 后内存缓存自然清空。
- 不改网格视图的卡片视觉；不把 Sites 网格视图改成树。
- 不做文件夹拖拽、批量移动树节点、虚拟滚动或无限递归优化。
- 不改变现有选择模式、批量操作、快捷键与 02 的 URL 行为。

## 4. 设计

### 4.1 共享树形列表

#### 4.1.1 组件位置与复用

在 `src/features/collection/components/` 新建客户端组件（建议名 `collection-folder-tree.tsx`，具体文件名实现时可调整），供 Sites 与 Skills 共用。组件只负责：

- 根据 `folders` 与当前层级计算要渲染的文件夹行；
- 维护或接收 `expanded` 集合；
- 渲染展开区域、30 条预览、加载更多与错误重试；
- 把“打开文件夹”“展开 / 收起”回传给页面。

页面继续负责 URL 更新、`usePagedBookmarks` 主列表、选择模式、编辑 / 删除弹窗。不要把 `usePagedBookmarks` 整体搬进树组件，否则每个展开行都会被当成一个完整页面列表，状态与请求会失控。

文件夹预览不使用独立的后端接口：直接调用现有的 `listBookmarksAction`，用 `toCollectionQuery` 生成与进入文件夹完全相同的 `CollectionQuery`，再配合 §4.3 的缓存模块读写。

#### 4.1.2 各页面的落地范围

| 页面 / 层级 | 网格视图 | 列表视图 |
| --- | --- | --- |
| Sites 根层级 | 保留 `FolderBand` 卡片 | 使用共享树形列表，替换现有 `renderTreeRows` |
| Sites 任意文件夹 | 保留 `FolderBand` 卡片，但必须只在 `view === "grid"` 时渲染（修 §4.2） | 使用共享树形列表，替换当前错误的 `FolderBand` |
| Skills 根层级 | 无视图切换 | 在现有“全部 Skills”列表上方增加根文件夹树（仅无 `q` / `tag` 且存在根文件夹时）；列表本身保留 |
| Skills 任意文件夹 | 无视图切换 | 使用共享树形列表，替换现有 `FolderBand` |

这样 Sites 的列表模式与 Skills 的根 / 子层级都使用同一套树行，同时不改变 Sites 网格视图。Skills 根层级保留“全部 Skills”列表，树只作为文件夹入口，不把全部列表替换掉。

#### 4.1.3 行的结构与交互

每个文件夹行由两个兄弟按钮组成，不能把按钮嵌套在按钮里：

```text
[展开箭头] [文件夹图标 + 名称 + 条数]        [打开]
└──────────── 展开 / 收起按钮 ────────────┘  └ 进入文件夹 ┘
```

- 展开 / 收起按钮占据除“打开”外的整行，使用原生 `<button type="button">`，这样 Enter / Space 自动可用。
- 有子文件夹或可能有收藏时设置 `aria-expanded={open}`、`aria-controls={regionId}`；展开区域使用对应 `id`。
- 没有子文件夹且没有收藏的叶子文件夹，展开按钮仍可点击但展开区域显示“暂无收藏”；不做成禁用按钮，避免键盘焦点跳过整行。
- 行尾“打开”按钮必须有可读名称，例如 `aria-label="打开 设计"`，点击执行 `update({ folder: item.id }, "push")`。
- 整行 hover、`focus-within`、当前文件夹高亮沿用现有 `folder-tree-row` / `list-panel` 的 token；新增类名前先在 `globals.css` 搜索可复用样式。
- 行的 DOM 顺序保持“展开按钮 → 打开按钮 → 展开区域”，展开区域不能插到两个按钮之间导致 Tab 顺序断裂。
- 390px 下“打开”必须保持可点；条数可按现有响应式规则隐藏或缩写，但不能隐藏“打开”。

不建议引入 `role="tree"` / `role="treeitem"`。这需要完整的上下左右键、`aria-level`、`aria-setsize` 等键盘模型，本模块不实现；使用带 `aria-expanded` 的普通按钮即可满足当前可访问性要求。

#### 4.1.4 展开后的内容

展开一个文件夹后，按以下顺序渲染：

1. 该文件夹的直接子文件夹行（递归，深度缩进沿用现有 `depth * 18` 的视觉节奏）。
2. 该文件夹自己的收藏预览，先显示最多 30 条。
3. 预览底部：左侧“加载更多”（还有更多时），右侧“进入文件夹”。

预览收藏使用现有列表行样式（`BookmarkRow` 或同视觉的紧凑行）；编辑、删除、打开链接等行为沿用当前列表，不新增第二套交互。展开区不显示整页骨架屏，只在预览区域显示行内加载状态。

“进入文件夹”与行尾“打开”等价：`update({ folder: item.id }, "push")`，保留当前排序；不写选择模式、不打开弹窗。

#### 4.1.5 展开时的取数与 30 条对齐

- `COLLECTION_PAGE_SIZE = 15`，所以“30 条”固定为 2 页，不另设 `pageSize: 30`。
- 第一次展开时：
  1. 计算该文件夹的 `CollectionQuery`：`toCollectionQuery({ ...当前 URL 状态, folder: item.id }, folders, kind)`；树只在无 `q` / `tag` 时显示，因此实际为 `folderIds: [item.id]`、`unfiled: false`、`tag: null`、`q: ""`，Skills 再带当前 `partialOnly`。
  2. 用 `JSON.stringify(query)` 查缓存。已有条目且 `pages >= 2` 或 `items.length >= min(total, 30)` 时立即显示，不再请求。
  3. 没有缓存时先请求第 1 页（15 条）；如果 `total <= 15` 或第 1 页不足 15 条，停止，缓存 `pages: 1`。否则请求第 2 页，追加去重后缓存 `pages: 2`。
  4. 缓存只有 1 页但 `total > 15` 时，先显示已有 15 条，再在预览底部显示“加载中”，补第 2 页；不整块清空。
- “加载更多”请求 `pages + 1` 页，追加去重，缓存 `pages + 1`；每次只增加 15 条。这样展开预览产生的 `pages` 与进入文件夹后的 `usePagedBookmarks` 完全一致，进入文件夹时可以直接命中缓存。
- 预览取数失败：保留已加载内容，底部显示“加载失败，重试”；没有内容时显示行内错误。不要收起文件夹，也不要弹整页错误。
- 同一个文件夹 / 同一页已有请求在途时复用同一个 Promise，不重复发请求（与 §4.3 的 in-flight 去重共用）。
- 展开多个文件夹时，每个文件夹独立维护 `pages`、`loading`、`error`；不要把预览数据塞进主列表的 `items`，否则主列表分页、全选和计数都会错。

### 4.2 Bug：列表视图下子文件夹仍显示卡片

#### 4.2.1 复现

1. 打开 `/sites`，进入“AI 工具”文件夹（该文件夹有 11 个子文件夹）。
2. 确认当前是列表视图：视图切换按钮的 `data-active="list"`，`localStorage` 中 `pc.view.site` 为 `"list"`。
3. 页面标题正确显示“AI 工具”，但“子文件夹”区域仍是 `FolderBand` 卡片。

#### 4.2.2 原因

`collection-view.tsx` 约 546–551 行：

```tsx
{showFolders && foldersHere.length > 0 && (
  <FolderBand title="子文件夹" folders={foldersHere} onSelect={...} />
)}
```

这段没有判断 `view`。根层级在约 477 行有 `view === "grid" ? FolderBand : renderTreeRows` 的分支，非根层级漏了同样的分支；`view` 状态本身与 `pc.view.site` 都是正确的。

#### 4.2.3 先写失败测试

新建 `src/features/sites/components/collection-view.test.tsx`（或复用未来的树组件测试，但必须先有能覆盖该 Bug 的测试）：

1. 保持默认网格偏好（或显式 `localStorage.setItem("pc.view.site", "grid")`），渲染 `CollectionView`，`initialUrlState.folder = "ai-tools"`，`folders` 包含“AI 工具”和 11 个子文件夹；mock `next/navigation` 与 `listBookmarksAction`。
2. 断言网格模式下存在 `.folder-tile`。
3. 点击 `aria-label="列表视图"` 的按钮，等待 `data-active="true"` 且 `pc.view.site === "list"`。
4. 断言页面中没有 `.folder-tile`，并存在带“打开 …”按钮的文件夹行。
5. 当前代码会因切换列表后 `FolderBand` 仍渲染 `.folder-tile` 而失败；修复后通过。
6. 再切回网格，断言 `.folder-tile` 重新出现，防止把网格卡片一起删掉。

#### 4.2.4 修复

- 网格模式：`showFolders && foldersHere.length > 0 && view === "grid"` 才渲染 `FolderBand`。
- 列表模式：复用 §4.1 的共享树形列表渲染当前文件夹的直接子文件夹；如果树组件尚未落地，第一阶段可以先用现有 `renderTreeRows(folder, 0)` 做最小修复，但必须保证最终由共享组件替换，不保留两套树实现。
- 不改根层级的网格 / 列表分支，不改 `FolderBand` 组件本身（除非新增行式变体，见下）。

`FolderBand` 是共享组件，也被 Skills 使用。不要把“列表模式”的判断放进 `FolderBand` 内部；由调用方决定渲染卡片还是树行，避免 Skills 与 Sites 的视图状态互相污染。

### 4.3 客户端内存缓存

#### 4.3.1 模块与数据结构

新建 `src/features/collection/components/collection-cache.ts`（建议名，放 collection 共享目录），文件顶部加 `"use client"`，防止被服务端组件误用。

```ts
type CollectionCacheEntry = {
  items: Bookmark[];
  total: number;
  pages: number;
};

const MAX_ENTRIES = 50;
const cache = new Map<string, CollectionCacheEntry>();
const inFlight = new Map<string, Promise<unknown>>();
let epoch = 0;
```

- 只用模块级 `Map`，存在标签页内存里；不写 `localStorage`、`sessionStorage`、IndexedDB。
- F5、关闭标签页、重新打开标签页后缓存自然为空。
- 缓存键固定为 `JSON.stringify(query)`，`query` 必须是 `toCollectionQuery` 的返回值，字段为：
  - 网站：`kind`、`folderIds`、`unfiled`、`tag`、`q`、`sort`；
  - Skills：再带 `partialOnly`。
- 不要手工拼键，也不要给网站额外补 `partialOnly: false`；否则与 SSR 的 `initialKey` 不一致，永远无法命中。
- 值固定为 `{ items, total, pages }`；`pages` 表示已经合并进 `items` 的 15 条页数，空结果也是 `pages: 1`，不允许 0。
- 同一个键只能有一个条目；写入时覆盖旧条目。`items` 必须是当前已去重后的完整数组，不是单页。

建议导出：

```ts
export function getCollectionCache(key: string): CollectionCacheEntry | undefined;
export function setCollectionCache(key: string, entry: CollectionCacheEntry): void;
export function clearCollectionCache(): void;
```

`getCollectionCache` 命中时把条目移到 Map 末尾（最近使用）；`setCollectionCache` 先删除旧键再写入末尾。超过 50 条时从 Map 头部删除最旧条目：

```ts
function set(key: string, entry: CollectionCacheEntry) {
  cache.delete(key);
  cache.set(key, entry);
  while (cache.size > MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}
```

#### 4.3.2 写入时机

`usePagedBookmarks` 必须在以下四个时机写入或替换缓存：

1. **SSR 首次数据**：没有缓存命中时，把 `initialItems` / `initialTotal` 写入 `initialKey`，`pages: 1`。这是为了让第一次进入页面后立即展开、返回或再次进入同一筛选能够复用。
2. **loadFirstPage 成功**：用第 1 页结果替换该键，`pages: 1`。失败不写入。
3. **loadMore 成功**：把新页 `items` 追加到旧 `items` 后，按 `item.id` 去重；`pages` 加 1；整体替换该键。失败不写入，也不能提前把 `pageRef` 加 1。
4. **reload 成功**：按当前 `pageRef.current` 页数并行重取；把合并后的完整 `items`、第一页返回的 `total`、实际请求页数写回该键。失败保留旧条目。

缓存数据始终只在请求成功后写入；不要先把 `loading`、错误状态、选择状态写进缓存。

#### 4.3.3 命中时的行为

缓存命中分两种入口，行为一致：

1. 首次挂载时 `initialKey` 命中；
2. 筛选变化后新的 `key` 命中。

命中时：

- 立即用缓存条目的 `items`、`total` 初始化显示；`pageRef.current = entry.pages`。
- 不调用 `setItems([])`、不显示整页骨架屏、不显示“加载中…”，列表保持可见。
- 后台按缓存 `pages` 重新请求所有页（复用 `reload` 的并行取数逻辑），但使用静默模式：不设置 `loading=true`。
- 后台成功：用新数据替换显示内容和缓存条目，页数保持实际请求页数。
- 后台失败：保留旧 `items` / `total`，调用 `notifyFailure(result)`；不要清空列表、不要把整页切到错误态。
- 后台请求必须继续使用 `requestRef` 等 token：如果用户已切换到别的筛选，旧响应必须丢弃，不能覆盖新列表或缓存。
- 缓存命中后用户立即点“加载更多”时，先等待后台重校验结束，避免旧 `pages` 与新响应交错；或者用同一个请求 token 取消后台重校验。实现时二选一，但测试必须覆盖。

未命中时保持现有行为：清空列表、显示加载状态、按第 1 页请求；成功后写入缓存。

#### 4.3.4 SSR 与客户端缓存的关系

服务端渲染无法读取浏览器标签页的模块级 Map，因此首屏 HTML 仍然是最新 SSR 的 15 条。客户端 hydration 时：

- 有缓存：用 `useState` 的惰性初始化读取缓存，首帧直接使用缓存条目；不要先渲染 SSR 的 15 条再在 effect 里换成缓存，否则会闪一下。
- 无缓存：使用 SSR 的 `initialItems` / `initialTotal`，并在首次 effect 中写入缓存；不要重复请求第 1 页。

这意味着网络较慢时，服务端 HTML 可能先显示 15 条，hydration 后替换为缓存中的 30/45 条；这是没有 localStorage 时的固有限制。验收要求是“不显示骨架屏、不清空列表”，不是“服务端 HTML 也来自缓存”。

#### 4.3.5 同键 / 同页请求去重

- 模块级维护 `inFlight`，键为 `${cacheKey}\u0000${page}`；相同键 + 相同页在途时，直接复用已有 Promise。
- 初次加载、筛选切换、展开预览、后台重校验可能同时触发；同一 `cacheKey` 的第 1 页只允许有一个请求。
- `loadMore` 的第 2 页与第 1 页是不同请求，不应被第 1 页阻塞；但 `usePagedBookmarks` 现有 `loading` / `loadingMore` 守卫要保留。
- Promise 结束后（无论成功失败）从 `inFlight` 删除。
- `clearCollectionCache()` 必须同时清空 `cache` 与 `inFlight`，并递增 `epoch`。在途请求返回时如果 `epoch` 已变化，不得写入缓存，也不得把旧数据写回当前列表；这是避免“写入成功后旧请求又把脏数据写回缓存”的必要条件。

#### 4.3.6 失效：`clearCollectionCache()`

导出 `clearCollectionCache()`，清空整个缓存。缓存不按单条失效，因为一次写入可能影响多个键（文件夹结构、标签、排序、统计、预览）。

已搜索到的写操作与推荐位置（行号基于 `c38e061`）：

| 调用点 | 成功后的现有动作 | 是否清缓存 | 推荐位置 |
| --- | --- | --- | --- |
| `src/features/sites/components/bookmark-dialog.tsx:102-107` 创建文件夹 | `router.refresh()` | 是 | 成功分支里、`router.refresh()` 前 |
| `src/features/sites/components/bookmark-dialog.tsx:158-169` 新建 / 更新收藏 | `router.push()` 或 `router.refresh()` | 是 | 结果 `ok` 后、两个分支之前 |
| `src/features/sites/components/bookmark-import-dialog.tsx:249-280` 导入批次、中断、异常 | `router.refresh()` | 是 | 每个 `router.refresh()` 前各一次；循环内不要每批都清 |
| `src/features/skills/components/skill-drawer.tsx:90-97` 创建文件夹 | `router.refresh()` | 是 | 成功分支、`router.refresh()` 前 |
| `src/features/skills/components/skill-drawer.tsx:128-135` 保存 / 更新 Skill | `onSaved()` + `router.refresh()` | 是 | 成功分支、`onSaved()` 前；`onSaved` 会触发 `reload` |
| `src/features/skills/components/skills-library-tab.tsx:180-187` 单条刷新 | `void reload()` | 是 | `reload()` 前 |
| `src/features/skills/components/skills-library-tab.tsx:198-215` 批量刷新 | `void reload()` | 是 | `reload()` 前 |
| `src/features/skills/components/skills-view.tsx:213` 抽屉保存回调 | `void reload()` | 是（抽屉已清，重复清空无害） | 可依赖 `skill-drawer` 的清理；若抽屉未来改成不清理，则在此处补 |
| `src/features/skills/components/skills-view.tsx:222-224` 标签管理回调 | `update + void reload()` | 是 | 在 `TagManagerDialog` 的 `done()` 中统一清理，见下一行 |
| `src/features/collection/components/tag-manager-dialog.tsx:33-34` 重命名 / 删除标签 | `onChanged()` + `router.refresh()` | 是 | `done()` 内、`onChanged()` 前；Sites 与 Skills 共用 |
| `src/features/collection/components/folder-rail.tsx:41-64` 新建 / 重命名 / 删除文件夹 | `router.refresh()` | 是 | 每次成功后、`router.refresh()` 前 |
| `src/features/collection/components/use-collection.ts:76-93` 删除收藏 | `refresh()`（成功和部分成功后失败都会调用） | 是 | 每次 `refresh()` 前；部分批次已写入时也必须清 |
| `src/features/collection/components/use-collection.ts:102-125` 移动收藏 | `refresh()`（成功和部分成功后失败都会调用） | 是 | 每次 `refresh()` 前；部分批次已写入时也必须清 |
| `src/features/sites/components/collection-view.tsx:350-352` 标签管理 | `update + void reload()` | 是（由标签弹窗清理） | 不需要在调用点重复清理 |
| `src/features/settings/components/settings-dialog.tsx:78-96` AI 设置加载 / 保存 | `router.refresh()` / 本地 state | 否 | 不影响收藏缓存；不要清 |
| `src/features/settings/components/settings-dialog.tsx:154-201` 资料、密码、AI 模型 | `router.refresh()` | 否 | 不影响收藏缓存；不要清 |

推荐方案：

1. **显式调用，不放在通用 `reload()` 里**。`reload()` 还用于缓存命中后的后台重校验与标签切换后的刷新；如果在 `reload()` 内部清空，会把其他文件夹的缓存全部删掉，缓存等于失效。
2. 在“写操作成功之后、`router.refresh()` / `router.push()` / `onChanged()` / `reload()` 之前”调用 `clearCollectionCache()`。
3. `useBookmarkSelection` 的删除 / 移动是共享路径，在每次 `refresh()` 前调用一次（包括部分成功后失败的分支），Sites 与 Skills 都覆盖；不要依赖调用方记得清。
4. 上传导入、批量刷新这种“一个动作多次请求”的流程，只在流程结束、准备 `router.refresh()` / `reload()` 时清一次；中途清空会让其他已展开预览失效，但没有正确性收益。
5. 可选：新增一个很小的 `invalidateAndRefresh(refresh)` 辅助，内部只做 `clearCollectionCache(); refresh()`，减少漏写；不要把它命名为会误导成“清空所有页面状态”的通用刷新。

#### 4.3.7 展开预取与缓存键、页大小的对齐

- 展开预览的 `query` 必须与“打开”该文件夹后的 `query` 完全相同：`toCollectionQuery({ ...当前状态, folder: id }, folders, kind)`。
- 不允许预览用 `folderIds: null`、`unfiled: true` 或“当前文件夹子树”代替，否则进入文件夹时命中不了缓存。
- `COLLECTION_PAGE_SIZE = 15`，30 条就是第 1、2 页；缓存条目的 `pages: 2`。
- “加载更多”从 `pages + 1` 开始请求第 3 页，得到 45 条、`pages: 3`；不要把 30 条当成一页再让 `pages + 1` 变成 2，否则会与 `usePagedBookmarks` 的 15 条页大小错位。
- 如果以后把首屏页大小改成 30，必须先统一 `COLLECTION_PAGE_SIZE` 与缓存的 `pages` 定义；本期不建议另设参数。
- 预览的请求使用与主列表相同的 `listBookmarksAction`，参数必须包含 `page`、`pageSize: COLLECTION_PAGE_SIZE` 和完整 `CollectionQuery`。
- 预览命中缓存时也要更新 LRU 顺序；后台重校验失败只提示、不删除缓存条目。

#### 4.3.8 静态数据示例

用 `K1` 表示“全部收藏”、`K2` 表示“AI 工具”：

```text
K1 = {"kind":"site","folderIds":null,"unfiled":false,"tag":null,"q":"","sort":"recent"}
K2 = {"kind":"site","folderIds":["ai-tools"],"unfiled":false,"tag":null,"q":"","sort":"recent"}
```

`a1…a15`、`b1…b45` 代表完整的 `Bookmark` 对象；Map 的顺序为“最旧 → 最新”，末尾是最近访问。

初始状态（刚打开 `/sites`，SSR 15 条）：

```text
Map {
  K1 => { items: [a1…a15], total: 419, pages: 1 }
}
```

操作 1：在根层级展开“AI 工具”，预取第 1、2 页：

```text
Map {
  K1 => { items: [a1…a15], total: 419, pages: 1 },
  K2 => { items: [b1…b30], total: 87, pages: 2 }
}
```

操作 2：点“打开”进入“AI 工具”（K2 命中，后台重校验 2 页），再点“加载更多”取第 3 页：

```text
Map {
  K1 => { items: [a1…a15], total: 419, pages: 1 },
  K2 => { items: [b1…b45], total: 87, pages: 3 }
}
```

操作 3：按浏览器后退回到“全部收藏”（K1 命中，后台重校验 1 页）：

```text
Map {
  K2 => { items: [b1…b45], total: 87, pages: 3 },
  K1 => { items: [a1…a15], total: 419, pages: 1 }
}
```

K1 被访问后移到末尾；如果此时再写入第 51 个键，Map 头部最旧的键会被删除。

### 4.4 何时不缓存

- 不缓存“搜索 Skills”的外部搜索结果（`skill-discovery` 不属于 `usePagedBookmarks`）。
- 不缓存错误、加载中、选择状态和弹窗状态。
- 不缓存展开预览的临时 loading / error；只缓存成功合并后的 `items`、`total`、`pages`。
- 写操作成功后不保留任何旧条目；不要只删除当前键。

## 5. 实施步骤

### 阶段 1：修复视图模式 Bug

1. 新建 `collection-view.test.tsx`，按 §4.2.3 写出先失败的列表模式用例和通过的网格模式用例。
2. 在 `collection-view.tsx` 的非根分支增加 `view === "grid"` 判断；列表模式先渲染现有树行或共享行式文件夹。
3. 运行该测试、`npm run check`、`npm test`。

### 阶段 2：缓存核心与失效

1. 新建 `collection-cache.ts`，实现 `get` / `set` / `clear`、LRU 50、in-flight 去重、`epoch`。
2. 写纯单元测试，覆盖读写、LRU、清空、键隔离、在途请求。
3. 改 `use-paged-bookmarks.ts`：缓存初始化、四个写入时机、命中后台静默重校验、`loadMore` 追加去重、`reload` 写回。
4. 扩展 `use-paged-bookmarks.test.tsx`，覆盖命中 / 未命中 / 失败保留 / 过期响应 / 加载更多 / SSR 写入。
5. 按 §4.3.6 的表格给所有写操作加 `clearCollectionCache()`，每个共享路径补测试或 mock 断言。
6. 这一步必须与失效一起合并；不要先上线“有缓存但写后不清”的版本。

### 阶段 3：共享树形列表与 30 条预览

1. 在 `src/features/collection/components/` 实现共享树组件，先写行的展开 / 收起、打开按钮、键盘测试。
2. Sites 列表视图接入；Skills 子文件夹层级接入；Skills 根层级按建议在全部列表上方接入根文件夹树（若 §8 确认不做，则跳过根层级，只做子层级）。
3. 接入 §4.1.5 的 2 页预取、加载更多、进入文件夹、行内错误重试。
4. 补集成测试：展开 30 条、加载更多 45 条、进入文件夹命中缓存、无重复请求。
5. 运行 `npm run check`、`npm test`、`npm run build`。

### 阶段 4：文档与状态

1. 更新 `docs/design.md`：树形文件夹的交互、30 条预览、键盘与移动端规则。
2. 更新 `docs/architecture.md`：客户端内存缓存、键、LRU、失效边界；明确不是服务端缓存。
3. 如产品行为变化明显，补 `docs/PRD.md` 的浏览 / 文件夹规则。
4. 更新 `docs/optimization/README.md` 状态表，把 11 标记为完成并关联计划。

## 6. 测试清单

### 6.1 缓存纯逻辑

新建 `collection-cache.test.ts`：

- 未命中返回 `undefined`；写入后能读出完整 `items` / `total` / `pages`。
- 相同键覆盖旧值；不同 `kind`、`sort`、`q`、`tag`、`folderIds`、`partialOnly` 不串键。
- 访问一个键后它移到 Map 末尾；写入第 51 个键时删除最久未访问的键，最近访问的保留。
- 调用 `clearCollectionCache()` 后所有键消失，`epoch` 变化使旧请求不能再写入。
- 同一键 + 同一页的 in-flight Promise 只创建一次，结束后可以从头再请求。

### 6.2 `usePagedBookmarks`

扩展 `use-paged-bookmarks.test.tsx`：

- 没有缓存时使用 SSR 的 `initialItems`，不重复请求，并把 `pages: 1` 写入缓存。
- 首次挂载命中缓存时直接显示缓存，`loading === false`；后台按 `pages` 请求，成功后替换显示与缓存。
- 后台重校验失败时保留缓存内容，调用 `notifyFailure`，不进入整页错误态。
- 筛选切换到命中键时立即显示缓存，不清空列表；切换到未命中键时保持现有清空 + 加载行为。
- `loadFirstPage` 成功覆盖缓存；`loadMore` 追加去重、`pages` 加 1；重复 ID 只保留一次。
- `reload` 成功整体替换缓存；失败保留旧缓存；过期响应不覆盖新键。
- 缓存命中后切换筛选，旧后台请求晚返回不会覆盖新列表或新缓存。
- 清除缓存后再次进入同一键会重新请求，不会读到旧数据。

### 6.3 树形列表

- 行内展开 / 收起：点击整行切换 `aria-expanded`；展开区域出现，再次点击消失。
- “打开”按钮：点击后调用 URL update，文件夹参数正确，使用 push；不会触发展开按钮。
- 键盘：Tab 到行按钮，Enter / Space 切换；Tab 到“打开”，Enter 进入；焦点样式可见。
- 30 条：展开一个有 40 条收藏的文件夹，显示前 30 条；第 31 条不可见。
- 加载更多：点一次后显示 45 条；再点一次显示 60 条（总数允许时），每次只请求下一页。
- 缓存命中：先进文件夹再返回，再展开时立即显示原数据，不出现骨架屏；后台请求失败不清空。
- 无收藏：展开显示“暂无收藏”，仍可点“进入文件夹”。
- 错误：预览失败显示行内错误与重试；重试成功后恢复，不收起行。
- Sites 网格：文件夹仍是 `FolderBand` 卡片；Sites 列表：文件夹是树行，没有 `.folder-tile`。
- Skills：子文件夹位置为树行，不再渲染 `FolderBand` 卡片；根层级在全部 Skills 列表上方显示根文件夹树（若确认不做根层级，则测试保持现有列表）。
- 390 / 1024 / 1440：无横向溢出，“打开”可点，名称截断正常。

### 6.4 失效调用点

- 新建 / 编辑收藏后，下一次进入同一筛选不再显示旧标题、旧标签或旧计数。
- 删除 / 移动收藏后，不再显示已删除项或旧文件夹归属。
- 创建 / 重命名 / 删除文件夹后，树结构、路径和计数更新。
- 导入书签后，目标筛选不显示旧列表。
- 单条 / 批量刷新 Skill 后，详情与列表不是旧快照。
- 重命名 / 删除标签后，标签筛选与条目标签更新。
- 修改资料、密码、AI 设置后，收藏缓存不被无谓清空（可用 mock 断言 `clearCollectionCache` 未被调用）。

## 7. 验收标准

- Sites 与 Skills 的文件夹列表使用同一个共享组件；列表模式不存在 `FolderBand` 渲染的 `.folder-tile`。
- Skills 根层级在没有 `q` / `tag` 时，在全部 Skills 列表上方显示根文件夹树；子层级用树行替换原来的子文件夹卡片。
- 列表模式进入“AI 工具”（11 个子文件夹）后，`data-active="list"`、`pc.view.site="list"`，页面显示行式文件夹，不显示卡片；网格模式仍显示卡片。
- 文件夹行支持整行展开 / 收起，行尾“打开”进入文件夹；键盘可完成同样操作。
- 展开后第一次显示 30 条（不足 30 条时显示全部），底部有“加载更多”和“进入文件夹”；每次加载更多增加 15 条。
- 进入已预取的文件夹时立即显示缓存内容，不显示骨架屏；后台成功后更新，失败时保留旧内容并提示。
- 缓存使用模块级 Map，F5 后清空；不使用 localStorage / SWR / React Query / Redis / 服务端缓存。
- 缓存键与 `JSON.stringify(toCollectionQuery(...))` 一致；网站与 Skills 的 `partialOnly` 差异不串键。
- LRU 最多 50 个条目；超过后最旧条目被删除。
- 所有写操作成功后清空缓存；只读操作（筛选、排序、分页、展开、进入文件夹、切换视图）不清空。
- `npm run check`、`npm test`、`npm run build` 全部通过；新增测试覆盖上述测试清单。
- 手工检查 390 / 1024 / 1440、浅色 / 深色：无横向溢出，深色下树行、预览、按钮可读，焦点可见。

## 8. 风险与待确认

1. **30 条的实现方式**：建议固定 2 × `COLLECTION_PAGE_SIZE`（15），不新增 `pageSize: 30`。如果产品希望一次请求 30 条，必须同时调整缓存 `pages` 的定义、SSR 首屏与 `loadMore` 页码，成本更大。
2. **Skills 根层级**：当前根层级不显示文件夹，只显示全部 Skills。建议本期在全部 Skills 列表上方新增根文件夹树，仅在无 `q` / `tag` 时显示，并复用同一组件，保证两页体验一致；如果产品认为“全部列表 + 根文件夹树”重复，可以改为与 Sites 根层级一样只显示树，但这会改变现有浏览方式，需要确认。
3. **带 `q` 的查询是否缓存**：键包含 `q`，技术上可以缓存；建议缓存并由 LRU 50 控制数量。展开预取只在 `q=""` 时发生，因为树在有关键词时隐藏。若担心搜索占满缓存，可后续单独给 `q` 条目降权，本期不做。
4. **展开预览是“直接文件夹”还是“子树”**：建议用直接文件夹（`folderIds: [id]`），与“打开”后的列表一致；子树只在带 `q` / `tag` 时由现有 `toCollectionQuery` 产生，但那时树不显示。
5. **Sites 网格是否也要树**：建议网格保留 `FolderBand` 卡片，只修列表模式 Bug；如果产品希望网格也用树，需要另做视觉设计，不在本期。
6. **SSR 与已有缓存冲突**：建议客户端缓存优先（避免 hydration 后从 30 条退回 15 条），服务端 HTML 仍按 URL 生成。若无缓存，SSR 数据写入 `pages: 1`。
7. **失效调用位置**：建议显式调用 `clearCollectionCache()`，不要放进通用 `reload()`；否则后台重校验也会清空其他键。实现时如果发现某个写入口无法在成功分支清理，必须在计划里列出并补测试。
8. **技能刷新与标签操作的边界**：`settings-dialog` 的资料、密码、AI 设置不影响收藏列表，不清缓存；若未来设置页增加收藏相关写操作，需要重新审查此表。
9. **与 07 的冲突**：`skills-library-tab.tsx` 刚在 13b 拆出，`collection-view.tsx` 仍是单文件；开工前确认 13c / 13d / 13e 没有同时改这些文件，避免共享文件冲突。

## 9. 分阶段 PR 建议

| 顺序 | 分支建议 | 范围 | 独立验收 |
| --- | --- | --- | --- |
| 1 | `fix/opt-11-folder-band-view` | 失败测试 + 非根层级 `view === "grid"` 判断 + 最小行式渲染 | 该 Bug 测试由红转绿；网格不回归；`npm run check`、`npm test` |
| 2 | `feat/opt-11-collection-cache` | `collection-cache.ts`、`use-paged-bookmarks` 缓存读写 / LRU / in-flight / 静默重校验、全部写操作失效、测试 | 缓存与失效测试通过；F5 清空；写后无旧数据；`npm run check`、`npm test`、`npm run build` |
| 3 | `feat/opt-11-folder-tree` | 共享树组件、Sites 列表与 Skills 子层级接入、30 条预取 / 加载更多 / 进入文件夹、测试 | 树形交互与预取测试通过；390 / 1024 / 1440 手工检查 |
| 4 | `docs/opt-11-docs` | `docs/design.md`、`docs/architecture.md`、必要时 `docs/PRD.md`、状态表与计划 | 文档与实现一致；`npm run check` |

每个 PR 都必须能单独通过检查；第 2 个 PR 不要把“缓存”与“失效”拆开上线，否则用户会看到写后旧数据。
