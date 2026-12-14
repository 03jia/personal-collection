# 交互性能切片 ②–④ 路线图与架构决策备忘（2026-12-14）

> 长期路线图与跨会话决策记录。新会话接手时，先读根目录 [`AGENTS.md`](../../AGENTS.md) 与本文件，再按当前推进到的切片读对应 `docs/plans/plan-*.md` 与局部源码，无需全仓扫描。
> 原则：**架构决策与护栏集中沉淀在本文件；每个切片的正式施工计划书（`plan-*.md`）在上一片验收完成后按真实代码现写，避免提前写死导致漂移。**

## 1. 仓库与分支状态

- **项目路径**：`/Users/jia/Development/personal-projects/awesome-project/personal-collection`
- **当前分支**：`feat/opt-13-collection-memory`（基于 `feature/redesign-skills-memos` `13ae6da`，领先 `master` 34 个提交；采用直接在当前分支上按切片依次推进并提交的策略）
- **最新基线提交**：`2588128`（已完成切片① `ddb0a67`、多工具配置 `0602e7f`、切片② `28453cb` 与切片③ `2588128` 提交）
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

### 切片②：随记（`/memos`）本地筛选、搜索与日历（已完成代码审查并提交）
- 详见 [`docs/plans/plan-2026-12-14-1429.md`](./plan-2026-12-14-1429.md)（提交 `28453cb`）。
- 已完成 2,000 条内存上限 + 超限回退分页、`GET /api/memos` `mode: "dataset"`、`src/features/memos/filter.ts`、`use-memo-dataset.ts`、即时搜索、本地切片与本地月历。

### 切片③：写入交互体感优化与精准局部同步（已完成代码审查并提交）
- 详见 [`docs/plans/plan-2026-12-14-1527.md`](./plan-2026-12-14-1527.md)（提交 `2588128`）。
- 已完成高频写 Action 权威返回值与列表投影过滤、`use-memo-dataset.ts` / `use-collection-dataset.ts` 原子 patch + 记录级回滚 + 版本戳防乱序、`memos-inbox-store.ts` 跨模块 Dock 待办角标同步、`revalidateMemoPaths` 收敛与 `BroadcastChannel("pc-cache-sync")` 跨标签页失效广播。

### 切片④：四模块切页与预算内预取打磨（已完成代码审查、生产构建预取实测并提交）
- 正式施工计划书：[`docs/plans/plan-2026-12-14-1650.md`](./plan-2026-12-14-1650.md)。
- **核心成果**：
  1. **严守 `max: 5` 连接池的分层 FULL 预取（`app-dock.tsx` + `dock-prefetch.ts`）**：
     - 取消 `/sites`、`/skills` 挂载即并行的硬编码 `prefetch={true}`；非当前项首帧统一 `prefetch={false}`，当前项始终 `prefetch={false}`。
     - 采用受控 `<Link prefetch={true}>`（Next.js 15 公开 FULL 预取 API）：**意图优先**（`onMouseEnter` / `onPointerDown` / `onFocus` 立即触发）+ **串行空闲预热**（主页面稳定后经 `requestIdleCallback` 单并发逐个预热其余模块，优先轻量 `/me`）+ **30 秒按账号去重** + **省流量/后台可见性保护**。
  2. **收敛 `revalidatePath` 按 `kind` 精准失效**：`sites/actions.ts` 与 `collection/actions.ts` 明确携带 `kind` 的写操作只刷新对应路径（`/sites` 或 `/skills`）。
  3. **返回连续性与文档清账**：补齐三端浏览器前进/后退且零业务读取回归测试；同步修正 `docs/architecture.md` §7 过时表述、更新 `docs/api.md` 与 `docs/optimization/README.md`。

## 4. 推进节奏（AI 协同工作流）

1. **已完成**：切片①–④全部实现、代码审查并通过本地生产构建切页预取验证，准备提交并快进合并至 `feature/redesign-skills-memos`。
