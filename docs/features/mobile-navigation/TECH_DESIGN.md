# 手机四项导航与个人中心 · 技术设计

- 日期：2026-12-03
- 状态：已实施（2026-12-08）。实现为 `CollectionShell` + 桌面侧栏 / 手机四项底栏与目录面板。
- 需求权威：[REQUIREMENTS.md](./REQUIREMENTS.md)
- 实施清单：[原计划第二阶段](../../plans/plan-2026-12-03-1224.md#第二阶段手机四项导航与个人中心实施中)

## 1. 方案与边界

已比较：继续修饰左侧抽屉改动小，但仍是桌面信息结构；底部导航配账户面板不能提供真正第四页；采用用户选择的四项底部导航 + 独立个人中心，目录为当前功能底部面板。后端与业务共用，不拆项目。

以下 `/me` 路径、组件名、768px 断点和复用设置弹窗的实现是本次提出的工程方案，不是已落地事实。计划批准后实施。

## 2. 文件职责与接口

| 文件 | 责任 |
| --- | --- |
| `src/features/collection/components/mobile-bottom-nav.tsx`（新） | 真实链接与当前项；只接受 `active: "site" \| "skill" \| "memos" \| "me"`、`memosInbox?: number`，不查库、不持有业务数据 |
| `src/features/collection/components/mobile-directory-sheet.tsx`（新） | 目录底部面板、标题与关闭，使用 `Modal`，接受现有 `SidebarConfig` 与 `onClose: () => void` |
| `collection-sidebar.tsx` / `collection-directory.tsx`（后者新） | 只抽出当前功能目录：`config: SidebarConfig`、`onNavigate?: () => void`、`mobile?: boolean`；桌面与手机复用文件夹、标签和视图回调，账号与主导航不混进目录组件 |
| `collection-shell.tsx` | 接入手机底部栏与目录面板，桌面分支保持；手机顶栏单独控制主操作，替换旧 MobileMenu |
| `src/app/me/page.tsx`（新） | Node、force-dynamic、`requirePageUser("/me")` 后读 `getPublicSettings(user.id)` 和未完成待办数，传公开快照 |
| `src/features/settings/components/account-view.tsx`（新） | 完整个人中心页面，复用 `UserAvatar`、主题偏好、`PwaInstallSection`、`SettingsDialog(initialTab)` 与 `LogoutButton`，以及手机底部导航 |
| `src/features/collection/components/logout-button.tsx` | 仅增加可选文字显示模式用于个人中心；现有桌面图标按钮、检查与退出生命周期不变 |
| `src/app/styles/layout.css`、`memos.css` | 手机导航/面板/我的页样式及随记单列；复用现有 token，不修改全局色板或 Modal 基础 |

- 我的不是 collection kind，不加入 `collectionKinds`、不建立文件夹/标签/收藏表，也不向 `SidebarConfig` 填造假的空文件夹数据。
- 个人中心使用 `Topbar` + 共享底部导航组成轻量页面框架；桌面直接访问提供返回三个业务页的真实链接。现有桌面业务页布局不为 `/me` 重构。
- 设置主弹窗已支持 `initialTab: "profile" | "ai" | "security" | "data"`，个人中心入口直接复用，不抽出或复制 300 行表单控制器。
- 图标只从 `src/components/icons.tsx` 导出使用；若缺少个人图标，只增加该统一文件的导出。

## 3. 路由与状态

- 底部链接固定 `/sites`、`/skills`、`/memos`、`/me`；当前项由页面种类确定。当前业务链接包含现有 pathname/search，避免点击当前项清除筛选；跨功能链接不引入记忆规则。
- 面板开关为 shell 本地状态，不增加 URL 参数或浏览器历史；目录筛选继续调用原 `onFolder`、`onTag`、`onMemoView` 等回调，URL 构造规则不变。
- 目录与底部链接使用已有 props 的待办数；`/me` 单独按会话用户读取 count，无前端全局轮询或新状态库。
- 主操作复用 `sidebar.onCreate` / `actionLabel`。手机隐藏重复的 `actions` 主按钮，桌面保持传入区域；先核对 sites/skills/memos 的调用，不能为了统一而删掉非重复操作。Skill 搜索仍去发现入口而不是直接保存。
- 显式点击“写随记”只复用现有记录区定位，不清草稿；不新增页面挂载/切换后的自动聚焦。
- 布局切换时关闭手机面板并卸载其 Modal，释放 body 滚动锁；不让 `display:none` 隐藏着仍在层栈中的对话框。监听媒体查询时卸载清理。

## 4. 目录与弹窗层

- `Modal` 负责 portal、ARIA、焦点陷阱、Escape 与归还。目录面板使用自己的 className，不复制遮罩、keydown 或滚动锁实现。
- 面板包含标题、关闭按钮、单个主体滚动区与安全区；最大高度遵守动态视口，背景底部栏被遮罩拦截，不在模态层后继续切换页面。
- 文件夹/标签管理子弹窗仍 portal 到 body 并使用现有层级。打开管理不同时卸载父面板；关闭子层后焦点回父层原按钮。完成实际筛选才关闭目录。
- 导入、一键保存等属于页面级对话框：关闭目录后由已存在的页面 overlay 打开；用测试验证最终焦点停在新层内，而不是被父层 cleanup 拉回背景。
- 不要求首版拖拽关闭，不增加手势库；关闭按钮、遮罩与键盘足够，避免“看起来可拖拽却不能拖”的把手装饰。

## 5. 视觉与键盘约束

- 小于 768px 显示四列底部栏，768px 起隐藏。底部栏内容区目标 56px、额外加 `env(safe-area-inset-bottom)`；每项至少 44px，图标约 20px、文字约 12px。命名一个组件级高度变量供内容占位复用，不到处硬编码。
- 导航背景取 `--surface`、文字取 `--muted`、当前项取 `--ink`，细边框区分内容；不额外加渐变/大阴影/装饰胶囊。
- 顶栏/目录主要文字 15–16px，表单字号不小于 16px；长文本不撑破布局，目录标签手机单列。
- 手机 `.memo-list` 单列，仅在小于 768px 覆盖；768px 及以上仍三列，记录标签选择器规则不随列表列数改变。
- 内容底部占位包含导航实际高度与安全区；弹窗在导航上层。软键盘下先验证 Chromium 与可用真机视口；不靠禁止缩放或输入自动失焦“解决”遮挡，不将桌面模拟当作 iOS 键盘通过证据。
- 保留 reduced-motion、focus-visible 和深色 token。新增布局不改 `Modal`、认证、全局字体或色板。

## 6. 数据、安全与成本

无新 API、Action、表、字段、迁移或依赖。新 `/me` 页面复用现有鉴权与当前用户数据访问，公开设置不包含 Key 明文。未登录不能读取快照；不把用户信息写在静态页面、调试日志或测试截图中。

退出仅更换呈现，不更改认证实现；本机待上传检查、异常确认、草稿清理及队列保留不可省略。个人中心设置仍走原有 requireUser/guard/zod Action。移动底部栏不会让随记页在其他路由保持后台运行，原同步限制保持。

## 7. 验证与上线前回写

测试与截图清单见开发计划，不在此重复维护。先完成旧阶段未运行的 check/test/build，再实现新阶段，每个独立单元定向验证；最后全量、六组视口/主题、断点和键盘走查。

隔离虚构数据验证布局与交互；真实鉴权/跨账号、退出待同步记录与真机键盘分别记录覆盖。没有用户授权不访问生产库、不部署或推送。完成后将 PRD 待实施项移入已实现，并更新正式 design/architecture/README 的实际说明与截图链接。

## 变更记录

| 日期 | 修改与原因 | 影响 |
| --- | --- | --- |
| 2026-12-03 | 提出复用当前项目的手机四项导航、目录面板及 `/me` 方案，避免复制业务和设置表单 | 仅设计待确认；无产品代码、数据库或 API 变更 |
