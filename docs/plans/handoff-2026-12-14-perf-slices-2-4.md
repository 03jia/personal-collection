# 交接文档：交互性能切片 ②–④ 推进（2026-12-14）

> 供新会话快速接手，先读根目录 [`AGENTS.md`](../../AGENTS.md) 与本文件，再按需读对应模块源码，无需全仓扫描。

## 1. 仓库与当前 Git 状态

- **项目路径**：`/Users/jia/Development/personal-projects/awesome-project/personal-collection`
- **当前分支**：`feat/opt-13-collection-memory`
- **当前工作区未提交改动**（请勿随意 `git add .` 或还原无关文件）：
  - 本轮规则精简与多工具配置（待用户确认后决定是否单独提交）：
    - `M AGENTS.md`（已从 246 行 / 13.6 KB 精简至 91 行 / 7.1 KB，更新至最新架构与协同流程）
    - `?? GEMINI.md`（指向 `AGENTS.md` 的 Antigravity 入口）
    - `?? .antigravityignore`（屏蔽 `node_modules/`、`.next/`、`package-lock.json`、`docs/screenshots/`、图片与 `.env*`）
  - 既有历史未提交文件（**严禁改动、暂存或还原**）：
    - `M docs/plans/plan-2026-11-14-0016.md`
    - `M docs/security-audit.md`
    - `?? CLAUDE.md`

## 2. 已完成进展

### 2.1 交互性能切片① 已完成（模块 13）
详见 [`docs/plans/plan-2026-12-13-2342.md`](./plan-2026-12-13-2342.md)：
- 已新增 5 个只读站内接口 `GET /api/{collection,sites,skills,memos,settings}`（`src/lib/read-api.ts`，强制 `requireUser()`、`expectedUserId` 校验与 `Cache-Control: private, no-store`）。
- 网站与 Skills 在单用户单分类 ≤ 2,000 条时全部在浏览器内存完成筛选、排序、树/文件夹墙预览、加载更多与全选；超限自动回退服务端分页。
- 列表不再传输 `skillMd`，详情按需 `GET` 并缓存、写后失效；禁用当前 Dock 项自预取。
- `npm run check`、`npm test`（91 文件 / 734 项）、隔离 `npm run build` 及 6 组浏览器视觉/交互回归已通过。
- 注意：切片①中对**随记（memos）与设置（settings）只做了只读 GET 传输迁移和加载保留上一屏**，尚未做随记本地化。

### 2.2 AI 多工具协同模式已定型
- **分工**：Gemini 桌面端 / Antigravity 负责**读代码 + 写精准计划书 + `git diff` 审查验收**；Codex 负责**开新对话只读计划书与指定文件定点编码 + 跑测试（不自动 commit）**。
- **已知小文档债**：`docs/architecture.md` §7 末尾仍残留一句“数据导出是唯一的 Route Handler”，与 `docs/api.md` v2.0 冲突，后续同步文档时可顺手修正。

## 3. 下一阶段目标：交互性能切片 ②–④

采用**一次规划并落地一个切片**的节奏，避免 Codex 单次上下文过大消耗额度：

1. **切片②：随记（`/memos`）本地化筛选与交互提速**（下一会话优先启动）
   - 核对 `src/features/memos/`、`src/app/api/memos/` 与 `src/server/db/memos.ts` 现状（含本机草稿/同步、标签分类、置顶与待办/已完成切换）。
   - 设计合理上限与回退分页策略，在浏览器内存中实现即时搜索、标签筛选、视图切换（全部/笔记/待办/已完成）且不破坏已有本机保存与后台同步逻辑。
2. **切片③：写入交互体感优化**
   - 梳理收藏（增删改、移文件夹、打标签）与随记（置顶、完成、编辑、删除）的写后刷新路径。
   - 在守住 `userId`/`kind` 隔离、失败回滚与 `notifyFailure()` 护栏前提下，减少写后整表重拉或用精准局部更新缩短体感延迟。
3. **切片④：跨模块切页与预取打磨**
   - 在不触发当前页自预取、不击穿 Postgres `pg` 连接池 `max: 5` 上限的前提下，优化 `/sites` ↔ `/skills` ↔ `/memos` 切换与冷路由过渡体验。

## 4. 新会话启动后的建议动作

1. 先向用户确认：
   - 当前 `AGENTS.md` / `GEMINI.md` / `.antigravityignore` 是否要先单独提交，还是继续挂在当前工作区；
   - 是否确认直接开始**切片②（随记本地化）**的源码调研与计划书起草。
2. 按 `AGENTS.md` 渐进式披露原则，**只读** `docs/api.md`、`src/features/memos/`、`src/app/api/memos/` 和 `src/server/db/memos.ts` 相关文件，先分析真实代码边界（特别是已有的本机存储/同步队列与置顶排序逻辑），再产出可直接交给 Codex 执行的 `docs/plans/plan-*.md`。
