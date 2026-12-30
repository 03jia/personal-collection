# 安全检查记录

> 2026-12-30 的[交付验收](./prelaunch-2026-12-30.md)更新了账号切换、数据库证书验证和依赖复查的结果。下文各轮的范围、未解决项和发布授权均为当时记录。

本文件记录检查覆盖、证据、遗留与验证边界，不代表线上环境已通过渗透测试。后续检查先比较源码与这里记录的基线，只重查变动路径和未覆盖项；历史结论不能替代新版本、新环境或最新依赖公告的验证。

## 1. 历史基线

| 日期 | 记录 | 已有覆盖与边界 |
| --- | --- | --- |
| 2026-11-14 | [安全审计与加固计划](./plans/plan-2026-11-14-0016.md)，对应提交 `5c5a11b` | URL 协议、SSRF 连接绑定、Skills 固定上游、Action 输入、AI 配额/模型、导出与响应头；当时 110 项测试通过。未执行线上探测或实库跨账号验证；F7/F8 见本文 §5。 |
| 2026-11-27 | [zod / Drizzle 升级](./plans/plan-2026-11-27-1705.md) | 依赖升级及对应回归；记录 zod / Drizzle 原告警已消失。不要将当时的适用性描述视为未来版本的公告结论。 |
| 2026-11-27 | [Vitest 升级](./plans/plan-2026-11-27-1737.md)，本轮依赖比较基线 `d466c79` | Vitest 工具链修复后，历史 `npm audit` 记录剩余 12 项（11 moderate、1 high）；本轮未刷新公告，不能称为当前漏洞数量。 |

## 2. 2026-12-01 增量检查范围

本节及 §3–6 保留最初检查阶段的范围和证据；用户后续授权的 A01–A03 修复及本地验证见 §9。以下原始证据行号对应审查提交 `f121235`，不作为修复后文件的行号。

- 时区：Asia/Shanghai。审查提交：`f121235a7cba3e6b38b8f71f5e112bdfe98b5f54`；分支：`feat/opt-12b-memos-review`；开工工作区干净。
- 用户授权本地安全检查和 docs 留档。本轮只做源码、锁文件和官方资料的静态分析，以及文档改动后的 lint / 类型检查；未执行利用、探测、账号或数据库操作。
- 本轮未修复产品代码、升级依赖、修改认证或部署配置，也未提交或推送。实施过程续写在原安全计划末尾，不另建重复任务计划。

### 2.1 跳过的历史覆盖

已执行 Git 差异核对，下列实现相对 `5c5a11b` 没有变化，复用历史覆盖，不重复完整审计或测试：

| 路径/边界 | 本轮处理 |
| --- | --- |
| `src/server/auth/`、`src/features/auth/` | 跳过密码、Session、一次性 token、限流算法的完整复查；仅阅读登录/退出跳转与新增浏览器缓存之间的衔接，见 A01。 |
| `src/features/sites/preview.ts`、`src/lib/validation.ts` | 跳过 HTTP 协议、私有地址、重定向和 DNS 连接绑定的重复验证；新增随记对既有 URL 函数的调用单独检查。 |
| `src/features/skills/skills.ts`、`src/lib/skill-url.ts` | 跳过固定上游、请求超时、响应体限制与缓存的重复复查。 |
| `src/server/ai/deepseek.ts`、`key-crypto.ts`、`src/server/mail/mailer.ts` | 跳过固定服务端端点、Key 加密与发信实现的重复复查；未调用外部服务。 |
| `next.config.ts` | 跳过已有 CSP、安全头和下载沙箱的重复测试；新增主题脚本的数据来源单独核对。 |
| `src/server/db/client.ts` | 连接策略未变；沿用 F8，不重新连接数据库验证。 |
| `package.json`、`package-lock.json` | 相对 `d466c79` 均无变化，跳过已做的依赖升级检查；未运行在线或离线 `npm audit`，也未据此判断不存在新公告。 |

### 2.2 本轮新增/变化路径

检查了随记页面、8 个受保护 Action、schema、解析/URL 状态、`src/server/db/memos.ts`、随记卡片、草稿和缓存；JSON 导出扩展；收藏缓存/分页/文件夹预览与退出清理；共用 Action guard、网站/Skills/设置 Action 的改动；拆分后的 folders / tags / stats / bookmark-import / bookmarks 数据访问；主题脚本、CI 和 0009 / 0010 的本地迁移定义。

迁移定义的阅读只确认本地结构及归属字段，没有执行迁移或验证任何环境的实际 schema。UI 样式和布局差异不做重复视觉验收。

## 3. 本轮发现

本轮首次记录 **2 项中风险、1 项低风险加固项**。没有动态复现或线上影响证据；不能把静态分析推断写成已发生的数据泄露、已复现的跨账号攻击或拒绝服务。

| 编号 | 等级 | 问题 | 证据状态 | 状态 |
| --- | --- | --- | --- | --- |
| A01 | 中 | 收藏浏览器缓存未按账号隔离，会优先于新 SSR 数据使用 | 原始路径源码确认；修复有本地 mock 回归，真实跨标签页换账号仍待验收 | 已修复于工作区，见 §9 |
| A02 | 中 | 原始数据库异常可能把随记正文等参数写入服务端日志 | 原始参数传播源码确认；修复有日志脱敏回归，未读取生产日志 | 已修复于工作区，见 §9 |
| A03 | 低 | 随记列表 Action 未落实搜索长度和 offset 的业务上限 | 原始 schema 缺口确认；修复有合法上下界与超限拒绝回归 | 已加固于工作区，见 §9 |

### A01：收藏缓存缺少账号维度

**证据**：

- `src/app/sites/page.tsx:61`、`src/app/skills/page.tsx:74` 用 `JSON.stringify(query)` 构造 `initialKey`，其中没有会话用户 id。
- `src/features/collection/components/collection-cache.ts:16-18,25-40` 的模块级 Map 和在途请求共用调用方给出的字符串键，没有额外的账号检查。
- `src/features/collection/components/use-paged-bookmarks.ts:30-34` 在挂载时优先显示缓存，覆盖新的 `initialItems`；`:118-122,154-159` 在后台刷新失败时保留旧缓存内容。
- `src/features/collection/components/collection-folder-tree.tsx:112-131` 也使用没有账号维度的键读取同一个缓存。
- `src/features/collection/components/logout-button.tsx:11-17` 只清理执行该表单的标签页内存；collection cache 没有跨页会话失效监听。随记的 `memoCacheKey(userId, query)` 已有用户维度，不能将其视为收藏缓存也已隔离的证据。

**触发条件与影响推断**：同一浏览器的标签页 A 已缓存账号甲的收藏，另一标签页完成退出/切换到账号乙；A 保留原 JavaScript 上下文，再经客户端导航访问相同查询。即使服务端已按乙正确鉴权并传回乙的数据，分页 hook 仍可能先显示甲的缓存；成功后台刷新才替换，失败则保留。这是同一浏览器会话切换时的本地信息展示风险，不是已证明的远程数据库越权。

Next 客户端导航不保证重载整个文档。除官方导航文档外，已核对本地 Next `15.5.29` 的 `server-action-reducer.js:155-225,233-277`：收到 RSC 时可更新树和路由缓存，不必重新创建 JavaScript 环境。`revalidatePath` 清理 Next 路由缓存不能作为清理应用自定义 Map 的保证。

**建议**：将服务端会话用户 id 纳入收藏列表、文件夹预览和在途去重的全部键；在账号变化或鉴权失效时清理旧状态，补“旧账号缓存存在、新账号 SSR 到达、后台刷新失败仍不显示旧账号数据”的隔离测试。跨标签页失效可另行补齐；不要只给入口页的 `initialKey` 加前缀而漏掉 hook 内重新计算的键。

**验证边界**：本轮没有登录真实账号，也没有进行双账号浏览器复现。风险成立依赖上述同一标签页上下文保留的条件，不能据此声称任意用户可以访问他人数据库记录。

### A02：异常日志携带业务查询参数

**证据**：

- `src/features/collection/action-guard.ts:20-39` 将未知异常对象原样交给 `console.error`。
- `src/features/memos/actions.ts:61-77` 把正文、来源、标签提交给数据库，并使用该 guard；`src/server/db/memos.ts:128-153` 的 insert/update 参数包含这些内容。
- 本地锁定/安装的 Drizzle 为 `0.45.4`。`node_modules/drizzle-orm/pg-core/session.js:36-41` 将查询失败包装为 `DrizzleQueryError(queryString, params, cause)`；`node_modules/drizzle-orm/errors.js:10-18` 将 SQL 和 params 同时放入异常 message 与属性。
- `src/features/collection/action-guard.test.ts:68-81` 当前明确断言未知异常对象被原样记录，没有日志脱敏断言。这里只阅读测试，没有运行注入或数据库失败实验。

**影响**：随记写入或搜索遇到数据库错误时，业务正文、标签、来源或查询条件可能进入应用日志，扩大私人数据的存储与可访问范围。客户端得到的是通用错误文案，未发现这一错误路径将 SQL 原文返回客户端。本结论也不等于已发现明文 API Key 或生产日志泄露。

这是本轮首次记录的问题；旧网站 Action 已存在原始错误日志，本轮共用 guard 和新增随记扩展了覆盖面，不将整个根因误归为最近一次提交引入。

**建议**：未知错误只记录经过白名单筛选的 scope、错误分类/允许的错误码和关联编号；不要记录原始 message、query、params 或递归 cause。保留必要的故障事件，补包含虚构私人正文的 Drizzle 异常回归，断言客户端和日志均不出现正文或查询参数。现有“记录同一个原始错误对象”的测试需要同步调整。

**验证边界**：通过源码确认传播路径，没有故意触发生产数据库错误，没有读取或下载日志；未知既有日志中是否存在此类数据。

### A03：随记列表查询缺少业务预算

**证据**：`src/features/memos/url-state.ts:22-25` 将页面搜索裁为 120 字符，但 `src/features/memos/schema.ts:57-64` 的 `q` 只有字符串与 trim 校验，`offset` 只有非负整数校验，没有对应最大值。`src/features/memos/actions.ts:159-166` 使用服务端 schema 后同时查询列表与总数，`src/server/db/memos.ts:53-57,69-81` 将查询条件用于 ILIKE 和分页。

**影响边界**：直接调用已鉴权 Action 的输入不必经过页面 URL 解析，因此可以超出界面的业务预算。这是服务端输入约束和资源使用的加固项，不是 SQL 注入：查询仍参数化且带用户条件。也不是无限请求体：本地 Next `15.5.29` 的 `action-handler.js:478-480` 有默认 1 MB Action 请求体限制，项目未覆盖该设置。本轮未进行压力测试，未证明可以耗尽服务或影响其他账号。

**建议**：在服务端 schema 对齐 `q` 的 120 字符上限，为 offset 设定明确业务上限，并增加边界回归；若真实规模测量仍显示查询资源风险，再单独讨论速率或查询超时限制，不在本次审计中擅自新增配额。

## 4. 本轮检查到的有效控制

以下为对当前源码的静态判断，不等于实库或线上验收：

| 检查面 | 证据与结论 |
| --- | --- |
| 随记鉴权 | `src/app/memos/page.tsx` 先 `requirePageUser`；8 个 Action 均在访问数据前 `requireUser()` 并经 guard 处理。 |
| 随记归属 | `src/server/db/memos.ts` 的列表/统计/标签/日历/最早时间/导出均带用户条件，更新/删除/状态/置顶带 `(id, userId)`；用户 id 来自 Session。 |
| 越权字段写入 | 创建 Action 显式构造允许字段；编辑 schema 和 repository 白名单不接受客户端覆盖 userId、状态或置顶时间。置顶还限定 note，状态变更限定既有待办。 |
| SQL | 新增标签、ILIKE、日期及时区查询均使用 Drizzle 参数，未见将用户内容拼入 `sql.raw`；没有确认新的 SQL 注入路径。 |
| URL 与 XSS | 新增来源链接复用 `normalizeUrl` / `safeHttpUrl`；正文和标签通过 React 文本节点显示，外链带 `noopener noreferrer`，没有把随记内容作为 HTML 执行。 |
| 导出扩展 | `/api/export` 先读 Session，JSON 的 `exportMemos(user.id)` 按用户过滤并显式枚举字段；HTML 不加入随记，下载与 no-store / CSP 仍在。 |
| 随记缓存 | 键包含 userId；LRU 上限 50，失效 epoch 阻止旧请求回填。收藏缓存的差异另列 A01。 |
| 草稿 | 键含 userId 和 note/todo；恢复经 schema 校验，退出时清理并向其他标签页发 reset 存储事件。草稿为不加密 localStorage，属于 README 已说明的设备侧限制；账号 id 前缀不是磁盘加密或 OS 用户隔离。 |
| 新增主题脚本 | `src/app/layout.tsx:13-19` 的 `dangerouslySetInnerHTML` 仅承载固定脚本；存储值只经 light/dark 精确匹配后赋给 dataset，没有插入用户正文或任意存储字符串。没有仅凭 API 名称判定 XSS。 |
| 共用 Action / 数据层拆分 | 重点复核的 folders / tags / stats / bookmark-import 仍显式带 userId，分类路径带 kind；网站/Skills/设置 Action 的增量未移除入口鉴权、URL 校验或原有配额。 |
| CI / 迁移定义 | 新 CI 使用 PR / master push，没有在工作流中加入密钥或线上部署步骤；0009 为 memos 用户外键和索引，0010 仅增加 pinned_at。没有执行工作流、迁移或部署。 |

## 5. 历史遗留与未覆盖

| 项目 | 本轮状态 |
| --- | --- |
| 历史 F8：数据库 TLS 证书校验关闭（高） | `src/server/db/client.ts:24` 的 `rejectUnauthorized: false` 未变。沿用原审计风险，修复涉及连接/CA 与环境验证，需要单独授权；本轮未重连或改配置。 |
| 历史 F7：非 Vercel 主机书签读取边界（中） | 原审计已覆盖的主机数据风险仍需留意。Action 按 `process.env.VERCEL` 阻断，不等同于所有非本地部署都被阻断；相关实现未变，未读取主机浏览器文件，也未重新复现。 |
| 历史依赖残留 | 锁文件未变化，保留 11-27 记录供后续定期公告复查；不重新扫描，也不重复标记 zod / Drizzle / Vitest 的已修复历史项为当前漏洞。 |
| 实际权限与会话 | 没有真实注册、登录、跨账号读取/写入或 Session 吊销测试；未操作用户账号、Cookie、数据库和生产记录。 |
| 实际部署与外部服务 | 未探测线上站点、安全头、Vercel 配置或数据库；未调用 DeepSeek、发信、抓取目标站点元信息或 Skills 上游内容，也未进行扫描/压力测试。外部 HTTP 读取仅用于查阅公开的 OWASP 与 Next 官方资料。 |
| 现有质量失败 | 同一审查提交的前一轮实测为 427 项通过 / 15 项 UI 测试失败、5 个 lint warning，见主计划末尾；本轮未重复运行这些 UI 测试或修复它们，不能称为全量测试通过。 |

## 6. 本轮验证与产物

- 已执行：Git 状态和基线差异核对、定向源码/已有测试阅读、锁定依赖实现阅读、官方资料核对。未发现需要扩大到主动测试才能记录上述静态问题的必要。
- 本轮仅改文档：本文件、原安全计划的增量章节，以及 README 文档入口。未改变产品行为，因此不重新运行 build、UI 全量测试或六组界面检查。
- 本轮实际执行 `npm run check`：退出码 0，TypeScript 通过；ESLint 为 0 error / 5 warning（原有未使用导入/参数），未修复这些 warning。已检查文档差异与证据路径，产品代码、依赖、迁移和配置相对审查 HEAD 无差异。
- `npm test` 本轮未运行：同一审查 HEAD 已在前一轮提交前运行，442 项中 427 通过 / 15 失败，本轮只改文档，引用既有结果并明确区分。`npm audit`、build、真实账号/数据库/浏览器攻击验证均未执行。

## 7. 后续检查如何复用

1. 先读取本记录和关联计划，记录新 HEAD 与工作区状态；与 `f121235` 比较产品代码，不能只比较审计文档的提交。
2. 未变更且已覆盖的路径可跳过；A01 / A02 / A03 的状态以 §9 的源码和验证为依据，§5 的历史风险与未覆盖项继续保留，不因文档提交或 mock 回归就宣称线上验收通过。
3. 修复后另记修复提交、测试命令、实际结果和仍未覆盖的环境；旧发现与证据保留为历史，不覆盖成“从未存在”。
4. 若要动态验证，只使用明确授权的测试目标和虚构数据；执行前按 `security-audit` 的确认门明确目标、命令、次数/并发/数据限制与停止条件。

## 8. 公开参考

以下资料仅用于解释机制与建议，具体版本行为以本轮本地源码为依据，没有据此宣称完成部署验证：

- [Next.js：客户端导航](https://nextjs.org/docs/app/getting-started/linking-and-navigating)
- [OWASP：日志中应排除或脱敏的数据](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html#data-to-exclude)
- [OWASP：服务端输入校验与长度/范围限制](https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html)

## 10. 2026-12-10 增量静态检查

### 授权、基线与范围

- 用户明确要求使用 `security-audit` 检查当前仓库；本轮只做本地源码、锁定依赖和公开安全公告的静态审查，不执行漏洞利用、线上探测、账号操作、数据库操作、压力测试或部署。
- 当前基线为 `c81b4258368f1f1156a1bff13d5ce5a3a1913797`（`master`，2026-12-08 手机导航合并）。未读取 `.env*`、凭证、Cookie、生产日志或用户数据。
- 重点覆盖相对 2026-12-01 记录新增的手机导航、个人中心、随记本机队列、PWA、文件夹预览与相关调用方；未变更且已有充分证据的认证、SSRF、AI Key 加密和导出边界只做差异核对。

### 新发现

| 编号 | 等级 | 问题 | 证据状态 | 状态 |
| --- | --- | --- | --- | --- |
| S01 | 高 | 锁定的 `undici 7.30.2` 低于 `7.30.4`，命中 HTTP/1.1 响应解析器可触发进程崩溃的公告 | 版本和调用路径源码确认；未向项目或外部站点发送恶意响应 | 待用户批准升级 |
| S02 | 中 | 随记列表、汇总和日历 Action 未验证页面所属账号，Cookie 在其他标签页切换后旧页面可能展示新账号响应 | 代码路径确认；未做真实双账号/跨标签页复现 | 待修复与端到端验证 |

### S01：undici HTTP/1.1 解析器 DoS

- `package.json` / `package-lock.json` 及 `npm ls` 显示直接依赖与实际安装版本均为 `undici 7.30.2`；`cheerio`、`jsdom` 也复用该版本。
- `src/features/sites/preview.ts` 通过 `Agent` 和 `fetch` 读取用户提交的站点；`src/features/skills/skills.ts`、`src/server/ai/deepseek.ts` 与邮件发送也使用外部 HTTP。项目没有使用 Undici cache interceptor，但站点预览会读取不受信任站点的响应体。
- 2026-12-04 发布的 [GHSA-h5rf-4xrf-76mc](https://github.com/nodejs/undici/security/advisories/GHSA-h5rf-4xrf-76mc) 将 `>= 7.26.0, < 7.30.4` 标为受影响：恶意响应在连接关闭时可触发未处理 `AssertionError`，导致 Node 进程退出；修复版本为 `7.30.4`。同日的 TLS redirect 公告 [GHSA-fgj4-8x8v-fqhm](https://github.com/nodejs/undici/security/advisories/GHSA-fgj4-8x8v-fqhm) 说明 `fetch()` 不受该特定问题影响，项目手动跟随重定向也不构成该公告的直接复现条件。
- **建议**：用户批准后将 `undici` 直接依赖和锁文件升级到至少 `7.30.4`，运行抓取、Skills、邮件/AI HTTP 错误映射及全量测试；不要用关闭响应读取或忽略异常来替代升级。
- **边界**：没有构造恶意 HTTP 响应、没有对线上站点发请求，也没有证明生产进程已经崩溃。该结论来自锁定版本与官方公告的版本范围匹配。

### S02：随记 Action 缺少页面账号绑定

- `src/features/memos/components/memos-view.tsx:196` 调用 `listMemosAction({ ...query, offset })`，请求中没有页面的 `userId`；`src/features/memos/actions.ts:188-212` 只从当前 Cookie 的 `requireUser()` 取得账号并查询。
- 同文件的 `refreshSummary()` 调用 `getMemoSummaryAction`（`:137-144`），日期组件调用 `listMemoDaysAction`；这两个 Action 也没有 `expectedUserId` 校验。`MemosView key={user.id}` 只能保护一次服务端路由树更新，不能保证一个保留 JavaScript 上下文的标签页在另一标签页切换 Cookie 后仍绑定原账号。
- 触发条件是：页面 A 以账号甲打开，另一标签页退出并登录账号乙，页面 A 随后因筛选、焦点/网络恢复或日期刷新发起 Server Action。服务端会按乙查询，旧组件仍按甲的 `userId` 和缓存键接收并渲染响应。数据库查询本身仍带当前 Session 的 `userId`，因此这是旧页面的跨账号展示/缓存绑定问题，不是已证明的数据库 IDOR。
- **建议**：为列表、汇总和日历 schema 增加 UUID `expectedUserId`，在任何数据库查询前与 `requireUser().id` 比较；客户端收到 `UNAUTHENTICATED` 时清空随记列表、标签、统计、日历请求和缓存并暂停本机同步，补充旧页面/新 Cookie 的回归测试与真实双账号跨标签页验证。上传 Action 已有同类 `expectedUserId` 检查，可复用其错误语义。
- **边界**：本轮没有真实注册、登录、切换 Cookie、跨账号读取或数据库写入；风险成立依赖浏览器保留旧页面上下文，不能据此声称任意匿名用户能读取数据库。

### 依赖公告复核与已有遗留

- 当前 `next` 为 `15.5.29`。本轮读取的 Next 官方公告中，相关 `15.x` 受影响范围最高到 `15.5.28`，因此未发现当前锁定版本命中的 Next 公告；项目不直接依赖 `react-server-dom-*` 包，React 19.1.0 本身不在本轮 React RSC 公告的受影响包名中。Vite 为 `7.3.8`，已高于本轮读取的 `7.3.7` 修复版本，且仅用于开发测试。
- `npm audit --offline --json` 返回 0 个漏洞；该结果只代表本机公告缓存，不能替代上述 2026-12-10 读取的公开 GitHub Advisory 数据。Undici S01 仍应按公告单独处理。
- 历史 F7（非 Vercel 自托管主机书签读取边界）和 F8（`src/server/db/client.ts:24` 的 `rejectUnauthorized: false`）仍未改变，未在本轮擅自修复；它们需要部署/连接配置决定和单独授权。

### 本轮验证与未覆盖

- `npm run check`：通过，0 errors、2 个既有未使用导入/参数 warning。
- `npm test -- --reporter=dot`：71 个测试文件、579 项测试全部通过。
- `npm audit --offline --json`：本机缓存报告 0 vulnerabilities；未把它当作当前公告的完整证明。
- 未运行 `npm run build`、真实浏览器、双账号跨标签页、线上 URL/端口探测、恶意响应、生产日志、数据库、迁移或压力测试。未修改产品源码、依赖、配置或数据库；本节和关联计划的记录尚未提交。

## 9. 2026-12-01 A01–A03 修复

### 授权与基线

- 用户明确要求修复本轮整理出的风险；沿用原安全计划，在 `feat/opt-12b-memos-review` 上串行实施。修复基线 HEAD 仍为 `f121235a7cba3e6b38b8f71f5e112bdfe98b5f54`；修复代码与文档尚未提交，没有新的修复提交号。
- 开工已有 README、原安全计划和本记录的未提交文档；保留并续写。未改依赖、认证核心、数据库结构、连接或部署配置，没有真实账号、数据库、外部服务操作或线上探测。

### 实际修复

| 编号 | 实现与回归 |
| --- | --- |
| A01 | `collection/url-state.ts` 的 `collectionCacheKey(userId, query)` 统一生成列表、文件夹预览与在途请求的账号键；sites/skills 页面传入会话 userId，React key 使用同一用户 id，使账号变化时重建视图。列表与 ID Action 必填 UUID `expectedUserId`，与服务端会话不一致则在数据查询前返回 `UNAUTHENTICATED`，实际归属只取会话。分页在该失败下清空缓存和当前条目，预览失败清空预览；多页刷新优先处理鉴权失效，卸载视图的迟到响应不再回填。回归覆盖旧账号缓存存在、新 SSR 到达且刷新失败、账号间在途去重、预览隔离、失效清理、会话切换时不访问 DB，以及两种页面 key/props 的账号绑定。 |
| A02 | `collection/action-guard.ts` 未知错误只记录代码内 scope 与固定 `{ code: "UNKNOWN" }`，不再把异常对象交给 console；已知错误转换保持。回归分别用含虚构正文、SQL、params、来源和 cause 的 Error 及普通抛出对象，断言日志参数和客户端返回均无私人数据。没有读取生产日志，也没有清理历史日志的授权或操作。 |
| A03 | `memos/schema.ts` 将搜索限制为 trim 后 120 字符、offset 限定 0–100000 的整数；URL 解析共享搜索常量。超限在列表与计数前拒绝，并返回缩短搜索/缩小筛选范围的提示。测试覆盖 120/121 字符、offset 0/100000/100001、非整数及极值，确认被拒绝输入不访问 DB。每页仍为 20 条，total 与完整导出不截断，没有新增限流或配额。 |

offset 上限是本轮明确记录的服务端浏览预算（约 5000 页，参考既有收藏列表最多 5000 页），不是压测所得的安全容量保证，也不是记录存储上限。达到上限后须缩小筛选；若以后调整需同步常量、测试与文档。

### 实际验证

- 先运行 4 个相关测试文件，原实现出现 18 失败 / 43 通过，确认新账号契约、日志及上限断言在修复前不能通过。
- 初轮定向回归：11 个文件 / 116 项全部通过；随后补充多页鉴权失败优先级、翻页/全选 ID 失效及超限提示测试，均在最终全量运行中通过。相关测试位于 `app/collection-pages.test.tsx`、collection 的 Action / guard / URL / cache / folder-tree / paged-hook，以及 memos Action 和相关视图/URL 测试。
- `npm run check`：通过，TypeScript 通过，ESLint 0 error / 5 个原有 warning。
- `npm test -- --reporter=dot`：57 文件中 54 通过、3 失败；468 项中 453 通过、15 失败。本轮新增 26 项均通过。15 个失败的名称和原因与先前记录一致：memo-item 2、memo-tag-picker 1、memos-view 12，涉及完成按钮文案、标签查找/失焦预期；本轮未修改这些失败用例或对应交互，不宣称全量通过。
- 隔离 `npm run build`：通过；副本 `/private/tmp/pc-security-build-70z939tt`，204 个 src 文件在构建前后逐字节核对一致；未复制环境文件，未继承数据库/服务凭证环境变量，未共用原工作区 `.next` 或操作用户开发服务。
- `git diff --check`：通过。正式文档同步 `docs/architecture.md`、`docs/api.md`、`docs/PRD.md`，原计划续写实施与结果；README 保留审计入口。

### 未覆盖与遗留

本地验证只使用 mock 会话、虚构记录和被替换的数据库函数；没有真实注册/登录/退出、跨标签页端到端、真实写入、生产日志或压力测试，不替代上线验收。视觉布局与样式没有改变，未重复六组截图。未运行 npm audit、刷新远端/PR/CI、提交、推送、部署或迁移。

跨标签页即时登出/清空仍未新增；静止页面不会因另一页退出就立即消除现有 DOM，本次保证新账号页面不读取旧账号缓存、后续列表请求绑定实际会话。历史 F7、F8 和依赖公告复查仍按 §5 保留，尤其 F8 需确认 CA 与部署连接策略后另行处理；不能据本轮修复宣布整站所有安全风险已关闭。

### 后续提交与发布授权

用户随后已明确授权提交、合并 `master`、推送 GitHub 并创建下一个版本标签。已刷新远端并确认最新标签为 `v1.2`，本次使用 `v1.3`；原有“尚未提交/未推送”描述保留为修复完成时的历史快照，最终结果以远端 `v1.3^{}`、master 引用与 Git 历史为准。复用上述验证结果，保留 15 个既有测试失败及真实环境未验收的边界；发布不会自动关闭历史安全风险，也不代表 CI 或 Vercel 已通过。操作安排续写在原安全计划末尾。

## 11. 2026-12-30 上线前复验

- 在用户授权的范围内补齐页面账号一致性校验。两个窗口切换虚构账号后，旧窗口收到退出通知即停止操作。屏蔽通知时，旧页面仍可能保留可见内容，服务端会拒绝与会话账号不符的受保护请求。已在本机生产构建和隔离库复测。
- 历史 F8 的代码修复已落在 `src/server/db/connection.mjs` 及调用方。本机临时证书测试中，可信连接查询成功，未受信任和主机名不符的证书均被拒绝。上线前仍需在预发布环境核对实际证书链和连接域名。
- 12 月 10 日记录的 S01 已处理。根据 [Undici 公告](https://github.com/nodejs/undici/security/advisories/GHSA-h5rf-4xrf-76mc)和 [7.30.5 发布记录](https://github.com/nodejs/undici/releases/tag/v7.30.5)，直接依赖和锁文件从 7.30.2 升级至 7.30.5。确认工作区和空目录安装版本相同。此结果覆盖项目安装的包，Node 内置客户端随运行时单独维护。未构造异常攻击流量，未完成全量联网依赖审计。
- 网站预览的连接回调现兼容 Node 要求返回地址数组的情况。返回值仅含此前校验过的单个地址。对照原版与当前版的实际连接代码，用本机 IPv4、IPv6 测试页复测两种地址选择模式。单元测试复查了地址绑定及逐跳校验。未访问真实外部站点。
- 未改动历史 F7 涉及的自托管本机书签功能。若改变既定的 Vercel 部署方式，应先确认文件访问范围。框架更新、依赖审计限制及线上未验证项见[本轮报告](./prelaunch-2026-12-30.md)。

### 依赖复核范围

自动审批拒绝 `npm audit --omit=dev` 联网重试，因为未获向公共 npm 发送生产依赖名称和版本的授权。改为下载 [OSV 公开 npm 公告快照](https://google.github.io/osv-scanner/usage/offline-mode/)，在本机按锁文件中的包名和版本对照受影响版本与区间。12 月 30 日快照共 235,055 条记录，排除 782 条已撤回记录。相同包、版本及公告只计一次，包含其他平台可选包。这是本地脚本的版本比对，不评估具体调用路径，也无法覆盖快照尚未收录的公告。

| 版本 | 去重后的包名和版本组合 | 其中生产依赖 | 生产依赖命中 | 开发依赖命中 |
| --- | ---: | ---: | ---: | ---: |
| `3f7cb71` | 647 | 105 | 14 | 6 |
| 本次工作树 | 602 | 85 | 0 | 0 |

- 生产依赖涉及 [parse5](https://github.com/advisories/GHSA-wp8c-jm64-5g84)、[domutils](https://github.com/advisories/GHSA-42h4-gpjh-8xhf)、css-what 与 [PostCSS](https://github.com/advisories/GHSA-6g55-p6wh-862q)。移除 Cheerio 的旧依赖链，直接复用锁文件已有的 parse5 8.1.1。仅对 Next.js 15.5.31 固定 PostCSS 8.5.34。网页和 Skills 解析只读取节点和文本，不运行页面代码。
- 开发依赖更新了 [cross-spawn](https://github.com/advisories/GHSA-w3gc-668g-rf8f)，对指定版本的 `@typescript-eslint/typescript-estree` 和 `@esbuild-kit/core-utils` 分别固定 minimatch 和 esbuild。上游升级后复核这三处局部覆盖能否移除。全新安装、完整依赖树、类型检查、测试与构建通过。
- 版本命中不能直接解释为网站有同等数量的可触发问题。零命中也不代表没有风险。框架与网络组件另查维护方公告，发布时须再用获准的渠道审查交付版本。
- Skills 的安装命令只接受与本条来源一致的单行格式，保存时再次核对。保留历史记录，无法核对的命令不提供一键复制。此检查不验证第三方仓库内容，本站不执行命令。
