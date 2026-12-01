# 标签焦点与历史测试修复检查（2026-12-02）

关联：[原 PWA 计划的最终合并追加](../../plans/plan-2026-12-02-0258.md#历史失败修复与最终合并2026-12-02-再次追加)。正式截图为 `settled/` 的 18 张图，等待收起动画结束后采集；`verified/` 的 18 张是第一轮过程图，部分收起截图仍在过渡中，全部保留，不作为最终收起状态证据。

| 尺寸 / 主题 | 记录区内部键盘焦点 | 失焦收起、正文和已选标签保留 | Modal 内部键盘焦点 |
| --- | --- | --- | --- |
| 390×844 / 浅色 | [内部焦点](./settled/390-light-capture-focus.jpg) | [失焦收起](./settled/390-light-capture-blur.jpg) | [弹窗焦点](./settled/390-light-modal-focus.jpg) |
| 390×844 / 深色 | [内部焦点](./settled/390-dark-capture-focus.jpg) | [失焦收起](./settled/390-dark-capture-blur.jpg) | [弹窗焦点](./settled/390-dark-modal-focus.jpg) |
| 1024×900 / 浅色 | [内部焦点](./settled/1024-light-capture-focus.jpg) | [失焦收起](./settled/1024-light-capture-blur.jpg) | [弹窗焦点](./settled/1024-light-modal-focus.jpg) |
| 1024×900 / 深色 | [内部焦点](./settled/1024-dark-capture-focus.jpg) | [失焦收起](./settled/1024-dark-capture-blur.jpg) | [弹窗焦点](./settled/1024-dark-modal-focus.jpg) |
| 1440×900 / 浅色 | [内部焦点](./settled/1440-light-capture-focus.jpg) | [失焦收起](./settled/1440-light-capture-blur.jpg) | [弹窗焦点](./settled/1440-light-modal-focus.jpg) |
| 1440×900 / 深色 | [内部焦点](./settled/1440-dark-capture-focus.jpg) | [失焦收起](./settled/1440-dark-capture-blur.jpg) | [弹窗焦点](./settled/1440-dark-modal-focus.jpg) |

## 环境与实际检查

- 独立 Chrome 158.0.8127.37；3114 端口的无环境文件隔离生产构建。临时 `/focus-preview` 使用真实 `NoteCapture`、`MemoTagPicker`、`Modal` 与现有样式，虚构内容和独立浏览器配置；不是完整随记页面或真实编辑流程验收。
- 预览数据库入口直接抛错，保存函数明确返回“隔离预览不保存记录”。无真实账号、数据库访问、云端写入或本机上传队列操作。临时预览路由和数据库阻断代码未进入仓库。
- 六组均验证：Tab 进入建议按钮不收起，Enter 选择后回输入框；点击正文或失焦且 `relatedTarget=null` 后收起并丢弃未确认标签草稿，保留已选标签和正文；重新展开输入为空；“完成”归还触发按钮焦点。
- 六组 Modal 均验证内部 Tab / Enter、焦点离开选择器后收起、Escape 关闭并归还打开按钮焦点。没有页面异常、页面或组件横向溢出；390px 标签入口高度 44px。已查看三个最终合成检视图，覆盖全部 18 张正式图。
- 本轮浏览器禁用 Service Worker，仅验证焦点修复；PWA 的实际 worker、安装性、离线与恢复结果仍以[此前 PWA 检查](../memos-pwa-2026-12-02/README.md)为准，没有冒充再次验收。
- 3114 预览与独立浏览器均已关闭，原 3000 服务保留。iOS / Android 真机、Safari / Firefox、系统安装和真实账号仍未验收。
