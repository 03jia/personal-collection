# 05 交互与视觉打磨

- 优先级：P2 · 类型：UI · 规模：中（5 个小节可分别领取，每节一个 PR）
- 依赖：5.4 依赖 01（需要 `hasOpenDialog()`）；其余无依赖
- 关联文档：`docs/design.md` §1、§5、§6、§7、§8；`AGENTS.md` §7

本模块只做“收尾级”改动：不换配色、不换字体、不改信息架构。每节都要在 390 / 1024 / 1440、浅色 / 深色下截图对比改动前后，附在 PR 描述中。

## 5.1 动效数值统一

### 现状

`src/app/globals.css` 中 hover 上移有 5 种数值（以 2026-11-26 行号为参考，实施时用 `rg -n 'translateY\(-' src/app/globals.css` 重新定位）：

| 约行号 | 数值 | 所属（实施时确认选择器） |
| --- | --- | --- |
| 541 | -2px | 按钮 `.btn` hover |
| 716 | -1px | 待确认 |
| 881 | -2px + rotate(-5deg) | 图标装饰类 |
| 992 | -5px | 收藏卡片 hover |
| 1107 | -4px | 待确认（疑似 Skills 卡片或文件夹卡） |
| 1272 | -2px | 待确认 |
| 1527 | -3px | 待确认 |

`docs/design.md` §6 只写了“卡片 5px、按钮 2px”，其余数值无据可查。

### 设计

1. 在 `:root` 新增三个 token，并写进 `docs/design.md` §6：

   ```css
   --lift-sm: -1px;   /* 行、标签、文件夹条目等密集元素 */
   --lift-md: -2px;   /* 按钮、图标按钮、小卡片 */
   --lift-lg: -4px;   /* 收藏卡片、Skills 卡片等大卡片 */
   ```

2. 每处 `translateY(-Npx)` 按“元素大小”归入三档之一，改用 `translateY(var(--lift-*))`。卡片从 -5px 改为 -4px（同时减轻大网格下的“跳动感”）。带 `rotate` 的装饰保留旋转，只替换位移。
3. `translateY(-50%)`（约 783 行，垂直居中用）、入场动画的正向位移（14px、26px）、按下回落（`translateY(0) scale(...)`）**不在本节范围**，不要改。
4. 先写出“选择器 → 原值 → 新档位”的映射表放进计划，再动 CSS。

### 验收

- [ ] `rg -n 'translateY\(-[0-9]' src/app/globals.css` 只剩 `-50%` 一类居中用法。
- [ ] `docs/design.md` §6 写明三档 token 及适用元素，删除旧的单独数值描述。
- [ ] `prefers-reduced-motion` 下仍无位移（现有全局规则应已覆盖，验证即可）。

## 5.2 标题区收紧（已定：方案 A）

### 现状

`src/features/sites/components/collection-parts.tsx` 的 `CollectionMasthead` 在列表上方渲染英文小标签（`Library` / `Collection`）、大号衬线标题、描述句、计数与“本周 +N”。对收藏工具来说，它在 1024px 下把第一张卡片推到首屏中下部，每次进入页面都要先滚动。

### 方案（2026-11-26 已定为 A，B 仅作记录）

- **A（建议）**：保留标题与计数，去掉英文小标签与描述句；标题字号在 `<900px` 下降一档；`command-deck` 上移，与标题间距从区块间距（30–36px）缩到 16–20px。目标：1024×768 下首屏能看到第一行卡片的完整封面。
- **B**：只在“全部收藏”根视图显示完整标题区；进入文件夹后标题区收为一行（文件夹名 + 计数），因为面包屑已经说明了位置。

### 实施要点

- 只改 `CollectionMasthead` 及其 CSS（`.page-title` 等，`rg -n 'page-title|masthead' src/app/globals.css` 定位），两个分类页同时生效。
- 不删 props；不用的 props 在组件内不再渲染即可，避免牵动调用方。若方案 A 让 `label`、`description` 完全无用，再在同一 PR 删除 props 及调用处传参。
- 截图对比：1024×768、1440×900、390×844 改动前后各一张。

## 5.3 首次使用的空状态

### 现状

网站页无收藏时空状态为“还没有收藏 / 粘贴一个网址，自动读取标题、摘要与封面。”（`docs/design.md` §7），只有文字。新用户最需要的“从浏览器导入书签”“设置一键保存”都藏在顶栏或菜单里。

### 设计

仅针对“**该分类下没有任何收藏且没有筛选条件**”（`stats.total === 0`，以实际字段为准）的空状态：

- 保留现有标题与说明。
- 下方加三个并列操作（`<640px` 时纵向排列、全宽）：
  1. 主按钮“新增收藏”→ 打开现有新增弹窗（与顶栏按钮同一个 `setDialog({ mode: "create" })`）。
  2. 次按钮“导入浏览器书签”→ `setImportOpen(true)`。
  3. 次按钮“设置一键保存”→ `setBookmarkletOpen(true)`。
- `EmptyState` 若已有 `action` 之类的插槽就用它；没有则新增可选 `actions?: React.ReactNode` 属性，在说明文字下方渲染，容器 `mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center`。
- 筛选无结果的空状态加一个文字按钮“清除筛选”，一次清空文件夹、标签、关键词（02 完成后即 `update({ folder: null, tag: null, q: "" }, "push")`；02 未完成则调用现有 setter）。
- Skills 页“我的 Skills 为空”：加一个主按钮“去搜索 Skills”，切到 `discover` Tab。

### 验收

- [ ] 新账号进入 `/sites` 能直接点到三个入口；有收藏后这三个按钮不出现。
- [ ] 筛选无结果时“清除筛选”可用，键盘可达。
- [ ] `docs/design.md` §7 空状态文案同步。

## 5.4 键盘快捷键与跳转链接

依赖 01。

### 设计

| 按键 | 作用 | 条件 |
| --- | --- | --- |
| `/` | 聚焦列表搜索框并全选已有文本 | 无弹窗打开（`!hasOpenDialog()`），且焦点不在 `input`、`textarea`、`select`、`[contenteditable]` 内 |
| `n` | 打开“新增收藏”（网站页）；Skills 页不绑定 | 同上，且没有按住 Ctrl / Meta / Alt |

- 实现：新建 `src/components/use-hotkey.ts`，`useHotkey(key, handler, enabled = true)`，在 `document` 上监听 `keydown`；内部统一做上述条件判断与 `event.isComposing` 判断，命中时 `preventDefault()`。不要再做通用快捷键系统。
- `CommandSearch` 给 `input` 加 `ref` 转发（React 19 可直接把 `ref` 作为 prop），并在输入框右侧提示区（`.command-hint`，现仅 `sm:` 显示）未输入时显示 `<kbd>/</kbd>`。`kbd` 样式：`font-mono text-[11px] rounded border border-border px-1.5 text-muted`。
- 搜索框内按 `Escape`：清空草稿并失焦（`event.preventDefault()`，见 01 §4.4），不改已提交的关键词。

**跳到主要内容**：在 `collection-shell.tsx` 最前面加 `<a href="#main" className="skip-link">跳到主要内容</a>`，`<main>` 加 `id="main" tabIndex={-1}`。`.skip-link` 默认移出视口，`:focus-visible` 时固定在左上角显示（`bg-surface`、`shadow-float`、`rounded-[12px]`、`px-3 py-2`、`z-[100]`）。

### 验收

- [ ] `src/components/use-hotkey.test.tsx`：焦点在输入框时 `/` 不触发；组字中不触发；打开 `Modal` 后不触发；带 Ctrl 不触发。
- [ ] 首次 Tab 先到“跳到主要内容”，回车后下一次 Tab 落在主区域内。
- [ ] `docs/design.md` §8 写明快捷键与跳转链接。

## 5.5 卡片操作在触屏上的可达性（先核实再做）

### 现状（需核实）

`src/features/sites/components/bookmark-card.tsx` 的编辑 / 删除等操作如果只在 `:hover` 时显示，触屏设备上将无法发现。实施前在 390px（DevTools 触屏模拟）检查：

- 若操作按钮在触屏上可见且命中区 ≥ 40×40px：本节不做，在计划里写“已满足”并结束。
- 若不可见或命中区偏小：
  - 把“hover 才显示”改为 `@media (hover: hover)` 下才隐藏，触屏下常显。
  - 图标按钮在 `@media (pointer: coarse)` 下最小 40×40px（只放大命中区，视觉图标尺寸不变，用 padding 或伪元素扩展）。

### 验收

- [ ] 390px 触屏模拟下，每张卡片的操作可直接点到；桌面 hover 行为不变。

## 文档同步（汇总）

- `docs/design.md` §5.2（卡片）、§6（动效 token）、§7（空状态）、§8（快捷键、跳转链接）。
- `docs/PRD.md` F-06：若加了快捷键，补一句。

## 风险与待确认

- 5.2 已定方案 A；实施后若 1024×768 首屏仍看不到第一行卡片完整封面，在汇报中说明并附截图，不自行改用 B。
- 5.1 改卡片位移会让现有截图对比测试（若有）失效；目前仓库没有视觉回归测试，以人工截图为准。
