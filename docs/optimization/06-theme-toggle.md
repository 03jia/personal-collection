# 06 深色模式手动切换

- 优先级：P2 · 类型：UI · 规模：小
- 依赖：无（与 02 共用 `src/lib/preferences.ts`；02 未完成时由本模块先建该文件，接口按 02 §4.6）
- 关联文档：`docs/design.md` §3.1、§9；`docs/architecture.md`

## 1. 背景与现状

- `src/app/globals.css` 约 42 行：`@media (prefers-color-scheme: dark) { :root { --bg … --accent-ink } }`，`html { color-scheme: light dark; }`。
- `src/app/layout.tsx` 的 `<html lang="zh-CN">` 没有任何主题属性；`<Toaster position="bottom-right" />` 未设置主题。
- 用户只能跟随系统，无法单独为本站选择浅色或深色。

## 2. 目标

1. 三个选项：跟随系统（默认）/ 浅色 / 深色，保存在本机。
2. 首次绘制就是正确主题，不出现浅色闪一下再变深色。
3. 选“跟随系统”时，系统切换主题页面实时跟随（现状行为不变）。

## 3. 非目标

- 不存数据库、不跨设备同步。
- 不新增第三套配色，不改现有 token 数值。
- 不引入 `next-themes`。

## 4. 设计

### 4.1 CSS

把深色 token 从媒体查询里抽成一份，供两个选择器共用（Tailwind v4 原生 CSS，直接写即可）：

```css
:root[data-theme="dark"] {
  color-scheme: dark;
  --bg: #16130f; /* …其余 7 个值照搬现有媒体查询，不改数值 */
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    color-scheme: dark;
    --bg: #16130f; /* 同上 */
  }
}

:root[data-theme="light"] { color-scheme: light; }
```

- 两处深色值必须完全一致；在两段之间加一行注释“修改深色 token 时两处同步”。
- 全仓搜索 `rg -n 'dark:' src` 与 `rg -n 'prefers-color-scheme' src`：若组件里用了 Tailwind 的 `dark:` 变体或其他深色媒体查询，它们不会响应手动切换，必须一并处理——Tailwind 变体在 `globals.css` 中加
  `@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *), @media (prefers-color-scheme: dark) { &:where(:not([data-theme="light"]), :not([data-theme="light"]) *) });`
  这种写法实施前在 Tailwind v4 官方文档 “Dark mode → Toggling dark mode manually” 核对；若搜索结果为空则不加。

### 4.2 无闪烁启动脚本

`src/app/layout.tsx`：

```tsx
<html lang="zh-CN" suppressHydrationWarning>
  <head>
    <script dangerouslySetInnerHTML={{ __html: themeScript }} />
  </head>
```

```ts
const themeScript = `try{var t=localStorage.getItem("pc.theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;
```

- 脚本只做白名单判断，不读取其他输入，没有注入风险。
- `suppressHydrationWarning` 只作用于 `<html>` 自身属性，不会掩盖子树问题。
- “跟随系统”= 不设置 `data-theme`，交给媒体查询。

### 4.3 切换入口

放在设置弹窗 `src/features/settings/components/settings-dialog.tsx` 的“个人资料”Tab（`tab === "profile"` 分支）底部，新增小节“外观”：

- 一个 `segmented` 组件（与网格/列表切换同一样式类），三个按钮：`跟随系统` / `浅色` / `深色`，选中项 `data-active`，并加 `aria-pressed`。
- 不另开 Tab（四个 Tab 已够），也不放顶栏（避免顶栏再加图标）。若用户希望顶栏有快捷切换，作为后续单独需求。

逻辑放在新文件 `src/lib/theme.ts`（`"use client"`）：

```ts
export type ThemePreference = "system" | "light" | "dark";
export function getThemePreference(): ThemePreference; // 读 pc.theme，非法值 = system
export function setThemePreference(value: ThemePreference): void;
```

`setThemePreference`：`system` 时 `removeItem` 并 `delete document.documentElement.dataset.theme`；否则写入并设置 `dataset.theme`。读写走 `src/lib/preferences.ts` 的 try/catch 封装。

### 4.4 Toast

`sonner` 的 `Toaster` 支持 `theme` 属性（实施前核对 `node_modules/sonner` 类型）。新建 `src/components/themed-toaster.tsx`（`"use client"`），用 `MutationObserver` 监听 `<html data-theme>` 变化，传 `theme={dataTheme ?? "system"}`；`layout.tsx` 改用它。若核对发现 sonner 的 `system` 已根据 `prefers-color-scheme` 正确显示且样式已由 CSS 变量覆盖，则只需在手动模式下传值，保持实现最小。

## 5. 实施步骤

1. 搜索 `dark:` 与 `prefers-color-scheme` 的使用情况，写进计划。
2. 改 `globals.css`（4.1）。
3. 改 `layout.tsx`（4.2、4.4）。
4. 新建 `theme.ts`、设置弹窗加“外观”小节。
5. `src/lib/theme.test.ts`：三个值的读写、非法值回落 `system`、`localStorage` 抛错时不崩。
6. `npm run check`、`npm test`、`npm run build`。

## 6. 手工验证

1. 系统为浅色，选“深色”→ 立即变深；刷新无浅色闪烁（DevTools Performance 或慢速 3G 下观察）。
2. 选“跟随系统”→ 在系统设置里切换深浅，页面实时跟随。
3. 系统为深色，选“浅色”→ 页面、弹窗、toast、输入框原生控件（`color-scheme`）均为浅色。
4. 登录页、`/save`、`/verify` 等非收藏页也遵循选择。
5. 390 / 1440 宽度下深浅各截一张。

## 7. 验收标准

- [ ] §6 五项结果写入汇报。
- [ ] 深色 token 两处数值完全一致（`diff` 两段）。
- [ ] `npm run check`、`npm test`、`npm run build` 通过。

## 8. 文档同步

- `docs/design.md` §3.1：写明三种主题模式、`data-theme` 与 `pc.theme`；§9 删除“深色模式无手动开关”；§5.9 设置弹窗补“外观”小节。
- `docs/architecture.md`：补启动脚本与本机偏好存储的说明。
