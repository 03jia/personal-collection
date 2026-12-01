# 滚动条主题验收（2026-12-02）

关联计划：[本机保存与云端同步](../../plans/plan-2026-12-02-0030.md)第 6 节。

18 张截图按 `<width>-<theme>-<surface>.jpg` 命名：宽度 390 / 1024 / 1440，主题 light / dark，surface 为 editor（长正文与页面）、sidebar（标签侧栏）、dialog（可滚动标签管理）。

使用独立 Chrome、临时隔离源码、虚构记录和明确 mock Actions，数据库入口拒绝访问；没有凭证或真实用户内容。六组检查标准 scrollbar 颜色/宽度、实际滚动、主题切换和强制高对比计算样式；桌面为 thin，触屏为 auto，轨道透明。横向滚动使用临时探针，只在预览创建后移除。已查看全部六组截图拼图。

- [390 浅色侧栏](./390-light-sidebar.jpg) / [390 深色侧栏](./390-dark-sidebar.jpg)
- [1024 浅色正文](./1024-light-editor.jpg) / [1024 深色正文](./1024-dark-editor.jpg)
- [1440 浅色弹窗](./1440-light-dialog.jpg) / [1440 深色弹窗](./1440-dark-dialog.jpg)

Chrome 的触屏/高对比模拟不能当作 iOS、Android、Safari 或 Firefox 验收；旧 WebKit 回退未在真实 Safari 运行。后续标签布局调整会使这些截图的标签部分成为历史，滚动条结果仍对应第 6 节。
