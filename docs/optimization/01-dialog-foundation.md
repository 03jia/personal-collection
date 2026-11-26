# 01 弹窗基础：焦点、Esc 与滚动锁定

- 优先级：P0 · 类型：可访问性 · 规模：中
- 依赖：无硬依赖；建议在 04 阶段 A 之后做，避免和 guard 收敛同时改同一批文件
- 关联文档：`docs/design.md` §5.4、§8、§9；`AGENTS.md` §7

## 1. 背景与现状

`src/components/modal.tsx` 只做了 portal 和 `role="dialog"` / `aria-modal` / `aria-labelledby`，缺少：

- 打开时把焦点移进弹窗；
- Tab / Shift+Tab 限制在弹窗内；
- 关闭后把焦点还给打开前的元素；
- 背景滚动锁定（移动端在弹窗里滑动会带动页面）。

Escape 由各组件自己在 `window` 上监听，共 10 处，避让条件各写各的：

| 文件 | 当前写法 |
| --- | --- |
| `src/components/confirm.tsx` | `Escape` → `onCancel()` |
| `src/features/sites/components/bookmarklet-dialog.tsx` | `Escape` → `onClose()` |
| `src/features/sites/components/sidebar-tags-dialog.tsx` | `Escape` → `onClose()` |
| `src/features/sites/components/tag-manager-dialog.tsx` | `!busy` 时依次关闭 `deleting` → `editing` → 弹窗 |
| `src/features/sites/components/folder-dialog.tsx` | `!submittingRef.current` 时 `onCancel()` |
| `src/features/sites/components/bookmark-dialog.tsx` | `!saving && !aiConfirmOpen` 时 `onClose()` |
| `src/features/sites/components/folder-picker.tsx` | 捕获阶段 + `stopImmediatePropagation()` 抢先吞掉 Esc，只 `setOpen(false)`（没清空关键词，和点关闭按钮的 `close()` 不一致） |
| `src/features/sites/components/bookmark-import-dialog.tsx` | `phase !== "writing"` 时标记取消并 `onClose()` |
| `src/features/settings/components/settings-dialog.tsx` | `!deleteTarget` 时 `onClose()` |
| `src/features/skills/components/skill-drawer.tsx` | `!aiConfirmOpen` 时 `onClose()` |

问题：

1. 叠层（弹窗里再开 Confirm 或 FolderPicker）时靠 `!aiConfirmOpen`、`!deleteTarget` 手动避让，每加一层都要记得加条件，漏一个就是一次 Esc 关两层。
2. 所有监听都没判断 `event.isComposing`：中文输入法组字时按 Esc 取消候选，会顺带关掉弹窗，未保存的内容丢失。
3. `skill-drawer.tsx` 和 `src/features/sites/components/collection-shell.tsx` 里的移动端菜单不经过 `Modal`，是普通的 `fixed inset-0` 容器；移动端菜单没有 Esc 关闭，也没有 `role="dialog"`。
4. `bookmark-dialog.tsx` 约 332 行的“新建文件夹”内联输入框自己处理 Esc（只收起输入框，不关弹窗），这是需要保留的输入框级行为。

## 2. 目标

1. 所有弹窗、抽屉、移动端菜单进入同一个“层栈”，Esc 只作用于最上层。
2. 打开时焦点进入该层；Tab / Shift+Tab 在层内循环；关闭后焦点回到打开前的元素。
3. 任一层打开时 `body` 不滚动；最后一层关闭后恢复原样。
4. 输入法组字中的 Esc 不关闭任何层。
5. 业务组件里不再出现 `window.addEventListener("keydown", …)` 处理 Esc。

## 3. 非目标

- 不引入 focus-trap、Radix、Headless UI 等依赖。
- 不改弹窗视觉、尺寸、动画、z-index。
- 不给背景加 `inert`（保留 `aria-modal`，以后需要再单独评估）。
- 不改“点击遮罩关闭”的现有行为。

## 4. 设计

### 4.1 新文件 `src/components/dialog-layer.ts`

```ts
"use client";

export function useDialogLayer(
  ref: React.RefObject<HTMLElement | null>,
  options: { onEscape?: () => void; initialFocus?: React.RefObject<HTMLElement | null> },
): void;

export function hasOpenDialog(): boolean; // 05 的快捷键会用到
```

模块级维护 `const stack: { id: number; node: HTMLElement; onEscape: { current?: () => void } }[]`。

**挂载（`useEffect`，依赖只放 `ref`，保证每层只入栈一次）**

1. 记录 `previous = document.activeElement`。
2. 入栈。若栈从 0 变 1：保存 `document.body.style.overflow` 与 `paddingRight` 原值，设 `overflow: hidden`，并补上 `window.innerWidth - document.documentElement.clientWidth` 作为 `paddingRight`，避免桌面端滚动条消失时布局横跳。
3. 若层内已有元素获得焦点（组件自己 `autoFocus`），不动；否则按顺序聚焦：`options.initialFocus` → 层内第一个 `[data-autofocus]` → 第一个可聚焦元素 → 层容器自身（容器需 `tabIndex={-1}`）。
4. 栈从 0 变 1 时在 `document` 上注册**冒泡阶段**的 `keydown` 监听；栈变空时移除。只有一个监听。

**卸载**

1. 按 `id` 出栈（不要假设自己一定在栈顶）。
2. 栈变空时恢复 `body` 的两个样式原值。
3. 若 `previous` 仍在文档中，`previous.focus({ preventScroll: true })`。

**`onEscape` 用 ref 保存最新值**：每次渲染 `layer.onEscape.current = options.onEscape`，不要因为回调变化而重新出入栈，否则层的顺序会乱。

**全局 `keydown` 处理**

- `Escape`：
  1. `event.isComposing || event.keyCode === 229` → 直接返回（输入法组字）。
  2. `event.defaultPrevented` → 直接返回（输入框已自行处理，见 4.4）。
  3. 取栈顶：`preventDefault()`；有 `onEscape` 就调用，没有（如正在提交）就什么也不做。下层永远收不到。
- `Tab`：只处理栈顶。
  - 可聚焦元素 = `node.querySelectorAll(FOCUSABLE)`，过滤掉 `aria-hidden="true"` 的祖先内元素和 `el.getClientRects().length === 0` 的不可见元素。
  - 列表为空：`preventDefault()` 并聚焦容器。
  - 焦点不在层内（例如点了遮罩）：`preventDefault()` 并聚焦第一个。
  - 焦点在最后一个且非 Shift → 第一个；在第一个（或容器本身）且 Shift → 最后一个。

```ts
const FOCUSABLE = [
  "a[href]",
  "button:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
  '[contenteditable="true"]',
].join(",");
```

为什么用冒泡阶段：React 的事件挂在根容器上，先于 `document` 冒泡监听执行，这样输入框可以在自己的 `onKeyDown` 里先处理并 `preventDefault()`（4.4）。不要改回捕获阶段。

### 4.2 `Modal` 接入

`src/components/modal.tsx` 新增两个可选属性，其余不变：

```tsx
export function Modal(props: {
  labelledBy: string;
  className?: string;
  onEscape?: () => void;          // 不传 = Esc 无效（例如提交中）
  initialFocus?: React.RefObject<HTMLElement | null>;
  children: React.ReactNode;
});
```

实现注意：`Modal` 首次渲染返回 `null`（等 `mounted`），所以 `useDialogLayer` 不能直接写在 `Modal` 顶层——第一次 effect 执行时 ref 还是空。把 portal 里的 `div` 拆成内部组件 `ModalLayer`，在它里面调用 hook；`div` 加 `tabIndex={-1}`，并加 `outline-none` 避免容器聚焦时出现焦点框。

### 4.3 各组件迁移

统一做法：删掉组件里的 `useEffect` + `window.addEventListener("keydown")`，把原条件改写成 `onEscape`。

| 组件 | 新的 `onEscape` | 说明 |
| --- | --- | --- |
| `Confirm` | `onCancel` | “取消”按钮加 `data-autofocus`：危险确认默认聚焦取消，误按回车不会删数据 |
| `BookmarkletDialog` | `onClose` | |
| `SidebarTagsDialog` | `onClose` | |
| `TagManagerDialog` | `busy ? undefined : () => (deleting ? setDeleting(null) : editing ? setEditing(null) : onClose())` | 先确认 `deleting` / `editing` 是否渲染成独立 `Confirm`；如果是，它已在栈顶，这里只需 `busy ? undefined : onClose` |
| `FolderDialog` | `() => { if (!submittingRef.current) onCancel(); }` | 条件读 ref，必须在回调里判断 |
| `BookmarkDialog` | `saving ? undefined : onClose` | 删除 `!aiConfirmOpen`：AI 覆盖确认是上层，自然先关 |
| `FolderPicker` | `close` | 删除捕获监听和 `stopImmediatePropagation`；Esc 和关闭按钮一样清空关键词；原 `searchRef.current?.focus()` 改用 `initialFocus={searchRef}` |
| `BookmarkImportDialog` | `phase === "writing" ? undefined : () => { cancelledRef.current = true; metaRunRef.current += 1; onClose(); }` | 保留取消标记逻辑 |
| `SettingsDialog` | `onClose` | 删除 `!deleteTarget`（前提：删除确认是 `Confirm`；不是就保留条件） |
| `SkillDrawer` | 见 4.5 | |

迁移时逐个确认“原条件里引用的状态是否对应一个上层弹窗”。是 → 删除条件，交给层栈；否（如 `busy`、`saving`）→ 保留为 `undefined`。

### 4.4 输入框级 Esc

`bookmark-dialog.tsx` 新建文件夹输入框：保留 `onKeyDown` 里的 Esc 处理，加一句 `event.preventDefault()`。全局处理器看到 `defaultPrevented` 就不再关弹窗。以后任何“输入框内 Esc 只撤销输入”的场景都用这个写法，写进 `docs/design.md` §5.4。

### 4.5 不走 `Modal` 的两层

- `SkillDrawer`：抽屉面板（`drawer-backdrop` 内的面板元素）挂 `ref`，调用 `useDialogLayer(ref, { onEscape: onClose })`；面板补 `role="dialog"`、`aria-modal="true"`、`aria-labelledby` 指向标题、`tabIndex={-1}`。不要为了接入把它改成 portal，以免影响现有层级和动画。
- 移动端菜单（`collection-shell.tsx` 里 `menuOpen &&` 那段）：抽成同文件内的 `MobileMenu` 组件，使 hook 随菜单挂载；面板 `div` 加 `role="dialog"`、`aria-modal="true"`、`aria-label="导航菜单"`、`tabIndex={-1}`，`onEscape={() => setMenuOpen(false)}`。关闭后焦点会回到“打开菜单”按钮。

## 5. 实施步骤

1. 新建 `src/components/dialog-layer.ts`，按 4.1 实现，先写 `src/components/dialog-layer.test.tsx`（见 §6）再实现。
2. 改 `src/components/modal.tsx`（4.2），跑 `src/components/confirm.test.tsx` 确认未破坏。
3. 按 4.3 表格逐个迁移组件，每迁移一个跑一次该组件同目录的测试。
4. 改 `bookmark-dialog.tsx` 的内联输入框（4.4）。
5. 接入 `SkillDrawer` 与移动端菜单（4.5）。
6. 改写 `src/features/sites/components/folder-picker.test.tsx` 里 “closes on Escape without reaching a parent dialog”：原断言依赖 `window` 监听，迁移后改为“在一个外层 `Modal` 里打开 FolderPicker，按 Esc 只关 picker、外层 `onEscape` 未被调用”。
7. 运行 `rg -n 'addEventListener\("keydown"' src --glob '!*.test.tsx'`，结果只能剩 `src/components/dialog-layer.ts`。
8. 手工验证（§6.2），同步文档（§8）。

## 6. 测试

### 6.1 自动化（`src/components/dialog-layer.test.tsx`，用 `Modal` 驱动）

- 打开后焦点落在 `[data-autofocus]`；没有时落在第一个可聚焦元素。
- 最后一个元素上按 Tab 回到第一个；第一个上 Shift+Tab 到最后一个。
- 关闭后焦点回到触发按钮。
- 两层叠开，按 Esc 只调用上层 `onEscape`；再按一次才调用下层。
- `onEscape` 为 `undefined` 时按 Esc 不关闭，也不传给下层。
- `fireEvent.keyDown(document.activeElement, { key: "Escape", isComposing: true })` 不触发 `onEscape`（jsdom 下用 `fireEvent` 构造 `isComposing`）。
- 输入框 `onKeyDown` 里 `preventDefault()` 后，层的 `onEscape` 不被调用。
- 打开两层后 `document.body.style.overflow === "hidden"`；关掉上层仍为 `hidden`；全关后恢复原值。

另外：`confirm.test.tsx` 补“打开时焦点在取消按钮”。

### 6.2 手工

1. 编辑收藏 → 点 AI 生成触发覆盖确认 → Esc：只关确认；再 Esc：关编辑弹窗。
2. 编辑收藏 → 打开文件夹选择 → Esc：只关选择器，关键词已清空。
3. 新建收藏，标题框里用中文输入法打几个拼音，按 Esc 取消候选：弹窗不关。
4. 键盘 Tab 走一圈设置弹窗四个 Tab 页，焦点不跑到背景。
5. 390px：打开菜单 → Esc 关闭（外接键盘或 DevTools 模拟）→ 焦点回到菜单按钮；弹窗打开时背景无法滚动。
6. 桌面 1440px 打开弹窗，页面不因滚动条消失横向跳动。
7. 导入书签写入阶段按 Esc 不关闭。

## 7. 验收标准

- [ ] §6.1 测试全部存在且通过，`npm run check` 与 `npm test` 通过。
- [ ] §5 第 7 步的 `rg` 只返回 `dialog-layer.ts`。
- [ ] `folder-picker.tsx` 中不再出现 `stopImmediatePropagation`。
- [ ] §6.2 的 7 项手工验证在汇报中逐条写明结果。

## 8. 文档同步

- `docs/design.md` §5.4：写明层栈规则（Esc 只关最上层、组字不关、提交中不关、输入框内 Esc 用 `preventDefault()` 自行处理）、焦点规则、`Confirm` 默认聚焦取消。
- `docs/design.md` §8：删掉“当前尚未实现完整焦点陷阱”，改为实际行为。
- `docs/design.md` §9：删除“弹窗没有焦点陷阱”一行。
- `docs/design.md` §10：完成键盘验证后勾选对应项（没验证就不勾）。
- `AGENTS.md` §7：“弹窗支持 Escape 关闭”改为“弹窗、抽屉、菜单必须用 `Modal` 或 `useDialogLayer`，不得在组件内自行监听 Escape”。

## 9. 风险与待确认

- `SkillDrawer` 内是否还有 `Confirm` 之外的浮层（如下拉）依赖 Esc，迁移时逐一确认。
- iOS Safari 上 `overflow: hidden` 对 `body` 有时锁不住滚动；如果 390px 真机验证仍能滚动，记录现象再讨论，不要直接引入 `position: fixed` 方案（会丢失滚动位置）。
