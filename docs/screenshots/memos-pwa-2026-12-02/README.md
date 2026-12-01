# PWA 安装与公开离线提示（2026-12-02）

关联：[实施计划](../../plans/plan-2026-12-02-0258.md)。最终截图为 `final-verified/` 的 19 张图；`accepted/` 保留此前过程，不能把其中安装界面当作最终键盘检查结果。未覆盖或删除任何历史截图。

## 最终截图

| 视口 / 主题 | 设置中的安装入口 | 展开的安装说明与键盘焦点 | 实际 Service Worker 离线回退 |
| --- | --- | --- | --- |
| 390×844 / 浅色 | [安装](./final-verified/390-light-install.jpg) | [说明](./final-verified/390-light-instructions.jpg) | [离线](./final-verified/390-light-offline.jpg) |
| 390×844 / 深色 | [安装](./final-verified/390-dark-install.jpg) | [说明](./final-verified/390-dark-instructions.jpg) | [离线](./final-verified/390-dark-offline.jpg) |
| 1024×900 / 浅色 | [安装](./final-verified/1024-light-install.jpg) | [说明](./final-verified/1024-light-instructions.jpg) | [离线](./final-verified/1024-light-offline.jpg) |
| 1024×900 / 深色 | [安装](./final-verified/1024-dark-install.jpg) | [说明](./final-verified/1024-dark-instructions.jpg) | [离线](./final-verified/1024-dark-offline.jpg) |
| 1440×900 / 浅色 | [安装](./final-verified/1440-light-install.jpg) | [说明](./final-verified/1440-light-instructions.jpg) | [离线](./final-verified/1440-light-offline.jpg) |
| 1440×900 / 深色 | [安装](./final-verified/1440-dark-install.jpg) | [说明](./final-verified/1440-dark-instructions.jpg) | [离线](./final-verified/1440-dark-offline.jpg) |

另有 [1440 深色：已安装事件状态](./final-verified/1440-dark-installed-event.jpg)，验证隐藏重复安装按钮和说明，不表示已经安装到操作系统。

设置截图已滚动到个人资料 Tab 底部的安装区，上方资料内容会随原有模态框滚动；安装区、说明和底部边界均可到达。离线六张图来自同一轮已通过的真实 worker 检查，后续键盘修正只为安装说明添加 `tabIndex`，没有修改离线页或 worker；最终目录保留同图副本。

## 数据与环境

- 独立 Chrome 158.0.8127.37，本机 3112 原样生产构建与 3113 虚构资料预览；两份均无环境文件，不使用用户原 3000 服务的 `.next`。
- 设置预览只增加临时 `/pwa-preview` 路由及虚构资料，数据库入口直接拒绝调用；这些代码只在系统临时目录，未进入仓库。没有登录真实账号、注册、迁移或线上数据写入。
- 安装按钮截图使用明确模拟的 `beforeinstallprompt`，点击只计数并返回取消；已安装状态由模拟 `appinstalled` 触发，没有弹系统安装框或写入系统应用。真实浏览器另以 CDP 检查 manifest 解析、`kStandalone`、启动页与安装性，结果无安装错误。
- 离线检查使用真实生产 Service Worker 和浏览器断网模式，未拦截伪造页面响应；缓存仅为公开离线页和四个专用图标。API 导出、RSC 与 Action 的断网请求均失败，没有返回离线 HTML。

## 实际检查

- 六组均无页面或弹窗横向溢出；安装按钮最小 44px，离线按钮 44px；已查看全部最终图的三组合成检视图及已安装原图。
- 键盘 Tab 从安装按钮进入原生说明，Enter 展开，焦点可见；Tab 保持在设置层，取消安装后可继续操作，Escape 关闭并归还打开按钮焦点。现有 Modal 焦点筛选不识别无属性的 summary，因此局部添加 `tabIndex={0}`，未修改共享弹窗实现。
- 实际断网重新打开 `/skills` 得到通用离线页，联网点击「重新连接」返回正常登录鉴权；浅深色、图标离线加载和两操作的键盘顺序通过。
- 激活只移除自有旧公开缓存，保留其他缓存与虚构的 IndexedDB / 草稿哨兵；没有以此声称真实账号队列或跨设备已验收。
- 生产浏览器最初发现流式 metadata 将 manifest 放入 body；按 Next.js 15 官方配置修复后，链接位于初始 head，Chrome 正确解析图标、scope、`/memos` 启动页和独立模式。

## 未验收

iPhone / Android 真机安装、Safari / Firefox、真实系统安装后的独立窗口及 Cookie 行为、真实账号重登录和跨设备未验收。独立模式/iOS standalone 检测由单测覆盖，模拟事件与 CDP 安装性检查不能替代系统级安装。离线冷启动录入、关页后台上传、离线编辑/删除和推送未实现。
