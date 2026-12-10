# 页面框架加载骨架截图（2026-12-10）

关联：[页面框架与加载反馈优化计划](../../plans/plan-2026-12-10-0241.md)。9 张图均为静态加载骨架，不是真实页面，也不是切页过程的录像。

| 截图 | 内容 | 宽度 | 主题 | 侧栏 |
| --- | --- | --- | --- | --- |
| [memos-390-light](./memos-390-light.png) | 随记骨架 | 390 | 浅色 | 手机端隐藏 |
| [memos-390-dark](./memos-390-dark.png) | 随记骨架 | 390 | 深色 | 手机端隐藏 |
| [memos-1024-light](./memos-1024-light.png) | 随记骨架 | 1024 | 浅色 | 展开 280px |
| [memos-1024-dark](./memos-1024-dark.png) | 随记骨架 | 1024 | 深色 | 展开 280px |
| [memos-1440-light](./memos-1440-light.png) | 随记骨架 | 1440 | 浅色 | 展开 280px |
| [memos-1440-dark](./memos-1440-dark.png) | 随记骨架 | 1440 | 深色 | 展开 280px |
| [memos-1024-light-collapsed](./memos-1024-light-collapsed.png) | 随记骨架 | 1024 | 浅色 | 收起 76px |
| [memos-1440-dark-collapsed](./memos-1440-dark-collapsed.png) | 随记骨架 | 1440 | 深色 | 收起 76px |
| [collection-1440-light-collapsed](./collection-1440-light-collapsed.png) | 收藏骨架 | 1440 | 浅色 | 收起 76px |

## 环境与实际检查

- 独立 headless Chrome 158.0.8127.108，访问 127.0.0.1:3115 上无环境文件的隔离预览副本。临时路由 `/shell-preview`（随记骨架）和 `/shell-preview/collection`（收藏骨架）只渲染 `CollectionSkeleton`，不连数据库、不使用账号、没有真实数据；临时路由未进入仓库。
- 脚本量测 9 张全部：横向溢出 0，无页面异常；`data-theme` 与背景色符合对应主题；随记骨架均为 6 张占位卡片、有记录入口占位、无文件夹带；收藏骨架有文件夹带；可访问名称分别为“正在加载随记”“正在加载收藏”。
- 人工查看 4 张：memos-390-light、memos-1024-dark、memos-1440-dark-collapsed、collection-1440-light-collapsed，布局正常，收起侧栏无溢出。其余 5 张只有脚本量测。
- 预览服务与独立浏览器已关闭；未操作用户原 3000 服务。

## 未验收

- 真实切页时侧栏不闪烁的观感：只有单元测试（客户端首次渲染即为收起）覆盖，未在真实登录页面中录制。
- Safari / Firefox、iOS / Android 真机、真实账号数据。
