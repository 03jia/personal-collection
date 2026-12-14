# 交互性能切片 ②–④ 路线图与架构决策备忘（2026-12-14）

> 长期路线图与跨会话决策记录。新会话接手时，先读根目录 [`AGENTS.md`](../../AGENTS.md) 与本文件，再按当前推进到的切片读对应 `docs/plans/plan-*.md` 与局部源码，无需全仓扫描。
> 原则：**架构决策与护栏集中沉淀在本文件；每个切片的正式施工计划书（`plan-*.md`）在上一片验收完成后按真实代码现写，避免提前写死导致漂移。**

## 1. 仓库与分支状态

- **项目路径**：`/Users/jia/Development/personal-projects/awesome-project/personal-collection`
- **当前分支**：`feat/opt-13-collection-memory`（基于 `feature/redesign-skills-memos` `13ae6da`，领先 `master` 34 个提交；采用直接在当前分支上按切片依次推进并提交的策略）
- **最新基线提交**：`0602e7f`（已单独提交精简后的 `AGENTS.md`、`GEMINI.md`、`.antigravityignore` 与本文件初版）
- **既有历史未提交文件（全程严禁改动、暂存或还原）**：
  - `M docs/plans/plan-2026-11-14-0016.md`
  - `M docs/security-audit.md`
  - `?? CLAUDE.md`

## 2. 全局技术红线（跨全部切片保持不变）

- **零新增外部状态/请求库**：不引入 TanStack Query、SWR、Redux、Zustand、Redis。
- **隐私与隔离**：完整私人数据只存浏览器 JS 内存，按 `userId`（及 `kind`）严格隔离，**绝不**持久化到 `localStorage`、`sessionStorage` 或 Service Worker Cache；登出或 `SESSION_EXPIRED_EVENT` 必须立即清空内存缓存。保留随记既有的 IndexedDB 待同步队列（`local-outbox.ts`）。
- **连接池与运行时**：全部页面、API Route、Server Actions 保持 Node runtime，严守 `pg` 连接池 `max: 5` 上限。
- **视觉与交互守恒**：不改动既有 CSS token、配色、图标、动画、圆角、布局与删除二次确认（`Confirm`）；失败提示统一走 `notifyFailure()`。

## 3. 各切片进度与锁定架构决策

### 切片①：网站与 Skills 本地筛选 + 5 个只读 GET 入口（已完成）
- 详见 [`docs/plans/plan-2026-12-13-2342.md`](./plan-2026-12-13-2342.md)（提交 `ddb0a67`）。
- 已确立标准范式：`GET /api/{collection,sites,skills,memos,settings}`（`src/lib/read-api.ts`、`expectedUserId`、`Cache-Control: private, no-store`）、2,000 条内存上限 + 超限回退分页、`use-collection-dataset.ts`（`snapshots` + `fetchedAt > initialFetchedAt` + 30 秒新鲜期 + 聚焦刷新）、`skillMd` 按需读取、禁用当前 Dock 项自预取。

### 切片②：随记（`/memos`）本地筛选、搜索与日历（计划书已就绪，待 Codex 执行）
- 正式施工计划书：[`docs/plans/plan-2026-12-14-1429.md`](./plan-2026-12-14-1429.md)。
- **核心决策**：
  - 上限与回退：`MEMO_MEMORY_LIMIT = 2000`，`GET /api/memos` 新增 `mode: "dataset"`；≤ 2,000 条时 `/memos` 首屏仅 2 条并行 DB 查询，超限自动回退原 `list / summary / days` 服务端模式。
  - 本地派生：抽离 `src/features/memos/filter.ts`（五视图、置顶优先排序 `pinnedAt DESC NULLS LAST, createdAt DESC, id DESC`、笔记/待办标签统计、设备时区月历与 `today`），同步消除 `today` / 指定日期首屏挂载后的二次请求。
  - 交互与边界：搜索框 0ms 即时过滤内存列表，300ms 防抖仅用于 `history.replaceState` 同步 URL；加载更多改为本地切片；`local-outbox` 待同步区块、去重与标签重命名拦截保持原样；本片不混入乐观写 patch 或 `revalidatePath` 改造。

### 切片③：写入交互体感优化与精准局部同步（待切片②验收后起草正式计划书）
- **核心决策（已对齐，起草计划书时直接落实）**：
  1. **补齐高频写 Action 的权威返回值**：
     - `setMemoStatusAction` 返回 `{ ok: true, memo }`（`src/server/db/memos.ts` 的 `setMemoStatus()` 原本已返回完整 `Memo`）。
     - `createBookmarkAction`、`updateBookmarkAction` 及 Skills 对应编辑 Action 返回列表投影 `bookmark`（不含 `skillMd`），供前端直接局部合入内存数据集，避免写后整表重拉。
  2. **原子局部 Patch + 版本戳防乱序 + 失败回滚**：
     - 在 `use-memo-dataset.ts` 与 `use-collection-dataset.ts` 暴露原子 patch 方法（`upsert` / `remove` / `patchMany` / `rollback`），用操作版本戳防止快速连点或迟到响应覆盖最新状态。
     - 高频写入（待办勾选/撤销、笔记置顶、随记编辑/删除/同步完成、收藏新增/编辑/移动/确认后删除）走即时局部更新，正常成功路径 **1 次写 Action、0 次后续整表读请求**；失败准确回滚并走 `notifyFailure()`。
     - **明确不做复杂级联预测**：删除文件夹级联、批量导入、标签批量重命名、外部抓取与 AI 生成继续保持真实处理态，成功后做单次静默数据集刷新，防止客户端状态漂移。
  3. **跨模块 Dock 待办角标共享与 `revalidatePath` 收敛**：
     - 新增极轻的 `memos-inbox-store.ts`（`useSyncExternalStore`，按 `userId` 隔离，登出/切换账号清空）。
     - `MemosView` 变更待办数时同步写入，`AppDock` 优先消费该内存值；由此**移除 `memos/actions.ts` 中 `setMemoStatusAction` 等写入对 `/sites` 和 `/skills` 的多余 `revalidatePath`**，避免勾选待办击穿其他模块的客户端路由缓存。
  4. **多标签页与 `/save` 一致性**：
     - 新增极简 `BroadcastChannel` 失效通知，只发送 `{ userId, domain }`（不传输任何私人正文），覆盖多标签页与 `/save` 快速保存；保留 `window.focus` 新鲜度兜底。

### 切片④：四模块切页与预算内预取打磨（待切片③验收并实测生产构建后起草）
- **核心决策（已对齐，起草计划书时结合生产构建实测校准）**：
  1. **先测后改**：切片③完成后先在本地生产构建（`npm run build && npm run start`）测量 `/sites` ↔ `/skills` ↔ `/memos` ↔ `/me` 真实 `_rsc` 耗时与缓存命中率，确认 `revalidatePath` 收敛后的实际基线。
  2. **严守 `max: 5` 连接池的分层预取（`app-dock.tsx`）**：
     - 取消 `/sites`、`/skills` 挂载即并行的硬编码 `prefetch={true}`，避免多个动态页面并发预取打满连接池。
     - 采用：**意图优先**（`onPointerDown` / `onMouseEnter` / `onFocus` 立即 `router.prefetch()`）+ **串行空闲预热**（主页面稳定后经 `requestIdleCallback` 单并发逐个预热其余模块，优先轻量 `/me` 与相邻高频入口）+ **30 秒新鲜期去重**（对齐 `staleTimes.dynamic`）。
     - 保持当前 Dock 项禁用自预取（切片①已完成）。
  3. **返回与滚动连续性**：复核浏览器前进/后退时筛选参数、已展开条数与滚动位置恢复；不提前引入共享持久布局重构，除非实测原生路由预取无法达标。
  4. **文档与收尾债统一清账**：
     - 同步更新 `docs/api.md`、`docs/optimization/README.md`。
     - 修正 `docs/architecture.md` §7 末尾过时表述“数据导出是唯一的 Route Handler”。

## 4. 推进节奏（AI 协同工作流）

1. **当前下一步**：将 [`plan-2026-12-14-1429.md`](./plan-2026-12-14-1429.md) 交给 Codex 执行切片②（不自动 commit）。
2. **切片②验收**：由 Gemini 桌面端做 `git status` / `git diff` 逐项审查与浏览器 6 组视觉/交互回归，通过后按文件暂存提交并勾选清单。
3. **接力切片③ → ④**：每完成一片，依据最新代码与本文件第 3 节决策现写下一片的 `docs/plans/plan-*.md`，逐片交付。
