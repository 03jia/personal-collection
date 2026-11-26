# 07 大文件拆分

- 优先级：P3 · 类型：重构 · 规模：大（按文件逐个领取，每个文件一个 PR）
- 依赖：01–06 全部合并后再开始（拆分会和所有 UI 模块冲突）；04 阶段 D 必须已完成
- 关联文档：`docs/architecture.md`、`AGENTS.md` §3、§4

## 1. 背景与现状

2026-11-26 超过 600 行的文件：

| 文件 | 行数 | 主要问题 |
| --- | --- | --- |
| `src/app/globals.css` | 2079 | token、基础样式、所有组件样式在一个文件，执行者找不到已有类名，容易重复写 |
| `src/features/sites/components/bookmark-import-dialog.tsx` | 908 | 解析、筛选、写入三个阶段的 UI 与状态机混在一起 |
| `src/server/db/bookmarks.ts` | 867 | 收藏、文件夹、标签、统计的数据访问全在一处 |
| `src/features/skills/components/skills-view.tsx` | 739 | 我的 Skills 与搜索 Skills 两个 Tab、筛选、批量刷新同在一个组件 |
| `src/features/settings/components/settings-dialog.tsx` | 624 | 四个 Tab 的表单全部内联 |

次一档（400–600 行）：`collection-view.tsx` 536、`bookmark-dialog.tsx` 469、`settings/actions.ts` 451、`skill-drawer.tsx` 435、`sites/actions.ts` 431。本模块**不处理**这一档，除非某个文件在 01–06 之后超过 600 行。

## 2. 目标

- 上表 5 个文件各自降到 400 行以内（CSS 单文件 ≤ 600 行）。
- 拆分后行为、样式、导出 API 完全不变。

## 3. 非目标

- 不改逻辑、不改类名、不改文案、不“顺手”优化写法。
- 不引入 CSS Modules、styled 方案或新目录约定之外的结构。

## 4. 通用规则

1. **纯移动**：每个 PR 只做剪切粘贴与 import 调整。需要的小改（如把内联子组件的闭包变量改成 props）在计划里逐条列出。
2. 先跑一遍相关测试记录基线，拆完再跑，结果必须一致。
3. 新文件与原文件同目录；子组件文件名用原组件名作前缀，例如 `settings-dialog.tsx` → `settings-profile-tab.tsx`。
4. 原文件保留对外导出的组件 / 函数名与路径，调用方不需要改 import。
5. 一次只拆一个文件；每拆完一个跑 `npm run check`、`npm test`、`npm run build`。

## 5. 各文件拆分方案

### 5.1 `globals.css`

Tailwind v4 支持在 CSS 中 `@import` 本地文件。拆为 `src/app/styles/` 下：

| 文件 | 内容 |
| --- | --- |
| `tokens.css` | `@theme`、`:root` 变量、深色 token（06 之后两段都在这里） |
| `base.css` | `*`、`html`、`body`、焦点环、`prefers-reduced-motion`、通用动画 keyframes |
| `layout.css` | `app-bg`、侧栏、顶栏、`page-content`、断点容器 |
| `controls.css` | `btn`、`icon-button`、`field`、`select`、`segmented`、`command-search` |
| `collection.css` | 卡片、列表行、文件夹带、空状态、选择栏 |
| `overlays.css` | `modal-*`、`drawer-*`、`sheet-in`、移动端菜单 |
| `skills.css`、`settings.css`、`auth.css` | 各自页面专属样式 |

- `globals.css` 只剩 `@import "tailwindcss";` 与按上表顺序的 `@import`。**顺序决定层叠优先级**，按原文件中各段出现的先后排列；如果原文件中某段被后面的同名选择器覆盖，拆分后必须保持先后关系。
- 原文件若用了 `@layer components { … }` 包裹，拆出的文件也保持同样的 `@layer` 包裹。
- 验证：拆分前后 `npm run build` 产物中的 CSS 体积差异 < 1%；1440 / 390 下五个主要页面（登录、网站、Skills、设置弹窗、导入弹窗）截图逐像素对比无差异（肉眼对比即可，记录在汇报）。

### 5.2 `bookmark-import-dialog.tsx`

先读代码确认阶段划分（`phase` 的取值），按阶段拆：

- `bookmark-import-parse.ts`：文件读取与解析调用（若已在 `src/features/sites/bookmark-import.ts`，不重复）。
- `bookmark-import-select-step.tsx`：选择 / 筛选列表 UI（已有 `import-filter.tsx` 则直接复用）。
- `bookmark-import-progress-step.tsx`：写入进度与结果。
- 状态机（`phase`、`cancelledRef`、`metaRunRef`）留在主文件，子组件只收 props。
- 现有 `bookmark-import-dialog.test.tsx` 必须原样通过，不改测试。

### 5.3 `src/server/db/bookmarks.ts`

拆为 `src/server/db/` 下：

- `bookmarks.ts`：收藏的增删改查、列表、计数（保留 `Bookmark`、`SortKey` 类型导出）。
- `folders.ts`：文件夹 CRUD、子树查询、重名检查（`Folder` 类型移到这里，`bookmarks.ts` 里 `export type { Folder } from "./folders"` 保持兼容）。
- `tags.ts`：标签列表、重命名、合并、删除。
- `stats.ts`：统计（本周新增等），若代码量很小就并入 `bookmarks.ts`。

所有函数签名不变，`userId` + `kind` 条件逐行原样保留。拆完运行 `rg -n 'from "@/server/db/bookmarks"' src`，对仍从旧路径导入文件夹 / 标签函数的调用方改为新路径（这是本 PR 允许的唯一调用方改动）。这是数据隔离相关文件，PR 描述里要写“未改动任何 where 条件”，并附 `git diff --color-moved` 截图证明是移动。

### 5.4 `skills-view.tsx`

- `skills-library-tab.tsx`：我的 Skills（筛选、列表、批量刷新）。
- `skill-discovery.tsx`：已存在，确认“搜索 Skills”Tab 的逻辑是否已经都在里面，残留部分移入。
- 主文件保留 Tab 切换、抽屉开关、与 `CollectionShell` 的组装。

### 5.5 `settings-dialog.tsx`

按 Tab 拆：`settings-profile-tab.tsx`、`settings-ai-tab.tsx`、`settings-security-tab.tsx`、`settings-data-tab.tsx`。主文件保留 `Modal`、标题、`tablist` 与 `deleteTarget` 确认。各 Tab 需要的状态尽量下沉到 Tab 内部；需要跨 Tab 共享的（如 AI 账户列表刷新）留在主文件以 props 传入。`settings-dialog.test.tsx` 原样通过。

## 6. 验收标准

- [ ] 每个 PR：`wc -l` 显示目标文件达标；`npm run check`、`npm test`、`npm run build` 通过；测试文件无改动（5.3 的 import 路径除外）。
- [ ] `git diff --color-moved=zebra` 中绝大部分为移动块。
- [ ] 5.1 附截图对比。

## 7. 文档同步

- `AGENTS.md` §4 代码地图：补 `src/app/styles/` 与 `src/server/db/` 的新文件职责。
- `docs/architecture.md`：数据访问层文件划分；`docs/design.md`：样式文件位置（“token 以 `src/app/styles/tokens.css` 为准”），同时更新 `AGENTS.md` §2 中“样式 token 以 `src/app/globals.css` 为准”的路径。
