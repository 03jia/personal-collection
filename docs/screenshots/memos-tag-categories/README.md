# 同排标签分类与卡片类型标识（2026-12-02）

关联：[原计划第 7 节](../../plans/plan-2026-12-02-0030.md)。

最终截图位于 `final/`，共 18 张：390 / 1024 / 1440 × light / dark × note-tags / todo-tags / cards。根目录同名图为过程截图，其中 cards 使用元素范围截图，长页捕获有裁剪，不作为最终布局依据；全部保留，不覆盖。

| 宽度 | 浅色 | 深色 |
| --- | --- | --- |
| 390 | [笔记分类](./final/390-light-note-tags.jpg) · [待办分类](./final/390-light-todo-tags.jpg) · [完整卡片页](./final/390-light-cards.jpg) | [笔记分类](./final/390-dark-note-tags.jpg) · [待办分类](./final/390-dark-todo-tags.jpg) · [完整卡片页](./final/390-dark-cards.jpg) |
| 1024 | [笔记分类](./final/1024-light-note-tags.jpg) · [待办分类](./final/1024-light-todo-tags.jpg) · [完整卡片页](./final/1024-light-cards.jpg) | [笔记分类](./final/1024-dark-note-tags.jpg) · [待办分类](./final/1024-dark-todo-tags.jpg) · [完整卡片页](./final/1024-dark-cards.jpg) |
| 1440 | [笔记分类](./final/1440-light-note-tags.jpg) · [待办分类](./final/1440-light-todo-tags.jpg) · [完整卡片页](./final/1440-light-cards.jpg) | [笔记分类](./final/1440-dark-note-tags.jpg) · [待办分类](./final/1440-dark-todo-tags.jpg) · [完整卡片页](./final/1440-dark-cards.jpg) |

使用独立 Chrome、无环境文件的临时源码、虚构数据与明确 mock Actions；数据库入口拒绝访问，不操作真实账号或数据。数据包含 24 个笔记标签、19 个待办标签、长名称、两类同名标签，以及笔记、待处理、已完成三种卡片。

六组均通过：

- 两个分类按钮同排且在可见区域，列表最多 8 项；折叠笔记仍可看到待办入口。手机分类按钮实测 44px，桌面 36px。
- 键盘 Enter 可切换且保留焦点；切换类别不改 URL、不关闭手机导航，点具体标签才筛选。管理入口跟随当前类别。
- 同名标签带 tagType 筛选，刷新后默认打开对应类别并保留选中；笔记类型视图只显示笔记标签。
- 卡片类型文字与图标位于时间、同步状态之上；完成记录同时显示「待办」和「已完成」。无页面异常、无横向溢出。

已查看六组分类/卡片拼图，并补看最终手机完整页。此为 Chrome 触屏模拟，未进行 iOS / Android 真机、Safari / Firefox 验收。真实云端同步先前授权验收与本次 mock 验收分开记录，详见计划。
