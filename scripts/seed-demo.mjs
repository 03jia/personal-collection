import { randomBytes, scryptSync } from "node:crypto";
import { Pool } from "pg";

const rawDatabaseUrl =
  process.env.DATABASE_URL ?? process.env.POSTGRES_URL_NON_POOLING ?? process.env.POSTGRES_URL;
if (!rawDatabaseUrl) {
  console.error("缺少 DATABASE_URL（或 POSTGRES_URL）环境变量");
  process.exit(1);
}

function parseArgs(argv) {
  let email = process.env.DEMO_USER_EMAIL ?? "";
  let reset = false;

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--reset") {
      reset = true;
    } else if (arg === "--email") {
      email = argv[index + 1] ?? "";
      index += 1;
    } else if (arg.startsWith("--email=")) {
      email = arg.slice("--email=".length);
    } else if (arg === "-h" || arg === "--help") {
      printUsage();
      process.exit(0);
    } else {
      console.error(`未知参数: ${arg}`);
      printUsage();
      process.exit(1);
    }
  }

  return { email: email.trim().toLowerCase(), reset };
}

function printUsage() {
  console.error("用法:");
  console.error("  npm run demo:seed [-- --email demo@example.com] [--reset]");
  console.error("说明:");
  console.error("  优先读取 --email，未提供时读取环境变量 DEMO_USER_EMAIL。");
  console.error("  传入 --reset 会先清空该演示账号下的收藏、文件夹与随记再重新写入。");
}

function hashPassword(value) {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(value.normalize("NFKC"), salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$${salt}$${derived.toString("hex")}`;
}

const { email, reset } = parseArgs(process.argv.slice(2));
if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error("请通过环境变量 DEMO_USER_EMAIL 或 --email <email> 提供有效的演示账号邮箱");
  printUsage();
  process.exit(1);
}

const SNAPSHOT_AT = "2026-12-01T08:00:00.000Z";

const FOLDERS = [
  { key: "site:reading", kind: "site", name: "阅读与灵感", parentKey: null, position: 0 },
  { key: "site:longreads", kind: "site", name: "长文精选", parentKey: "site:reading", position: 0 },
  { key: "site:design", kind: "site", name: "设计与排版", parentKey: null, position: 1 },
  { key: "site:typography", kind: "site", name: "字体与配色", parentKey: "site:design", position: 0 },
  { key: "site:tools", kind: "site", name: "效率工具", parentKey: null, position: 2 },
  { key: "skill:workflow", kind: "skill", name: "日常工作流", parentKey: null, position: 0 },
  { key: "prompt:writing", kind: "prompt", name: "写作与提炼", parentKey: null, position: 0 },
];

const SITE_BOOKMARKS = [
  {
    url: "https://fs.blog/",
    title: "Farnam Street · 思维模型与长期阅读",
    summary: "围绕心智模型、决策框架与深度阅读的长文专栏，适合定期回看与摘录。",
    note: "每周挑一篇慢读，把能复用的心智模型整理进随记。",
    tags: ["阅读", "思维模型"],
    siteName: "Farnam Street",
    folderKey: "site:longreads",
    daysAgo: 12,
  },
  {
    url: "https://aeon.co/",
    title: "Aeon · 思想、科学与文化深度长文",
    summary: "汇聚哲学、历史、心理学与科学领域的高质量独立长文，排版克制清爽。",
    note: "周末离线阅读清单常驻站点。",
    tags: ["阅读", "长文", "人文"],
    siteName: "Aeon",
    folderKey: "site:longreads",
    daysAgo: 10,
  },
  {
    url: "https://practicaltypography.com/",
    title: "Butterick's Practical Typography",
    summary: "面向所有写作者与设计师的实用排版指南，讲清行距、字号、页边距与层级。",
    note: "做方案和整理长文档前常翻的一本线上排版参考书。",
    tags: ["排版", "设计"],
    siteName: "Practical Typography",
    folderKey: "site:typography",
    daysAgo: 9,
  },
  {
    url: "https://www.typewolf.com/",
    title: "Typewolf · 真实网页字体搭配参考",
    summary: "持续收集现实网站中的字体组合案例，按风格分类展示衬线与无衬线搭配。",
    note: "挑选标题与正文配对时的灵感库。",
    tags: ["字体", "设计", "灵感"],
    siteName: "Typewolf",
    folderKey: "site:typography",
    daysAgo: 8,
  },
  {
    url: "https://lawsofux.com/",
    title: "Laws of UX · 交互设计心理学原则",
    summary: "用简洁图解整理希克定律、菲茨定律、米勒定律等经典交互原则与实战建议。",
    note: "评审页面信息密度和导航结构时随时对照。",
    tags: ["交互", "设计", "参考"],
    siteName: "Laws of UX",
    folderKey: "site:design",
    daysAgo: 7,
  },
  {
    url: "https://colorhunt.co/",
    title: "Color Hunt · 精选主题色板灵感库",
    summary: "按温暖、复古、自然、纸感等情绪整理的配色方案，支持一键复制色值。",
    note: "做演示文稿和海报配色的快速起点。",
    tags: ["配色", "灵感"],
    siteName: "Color Hunt",
    folderKey: "site:typography",
    daysAgo: 6,
  },
  {
    url: "https://excalidraw.com/",
    title: "Excalidraw · 手绘风白板与流程图",
    summary: "打开浏览器即可画结构图、流程草图与思维导图，支持本地导出和轻量协作。",
    note: "讨论复杂问题前先画一张草图，比长段文字更省时间。",
    tags: ["效率", "白板", "工具"],
    siteName: "Excalidraw",
    folderKey: "site:tools",
    daysAgo: 5,
  },
  {
    url: "https://readwise.io/reader",
    title: "Readwise Reader · 跨平台稍后阅读与高亮",
    summary: "把网页文章、邮件通讯与 PDF 汇集到统一收件箱阅读，并自动归档划线笔记。",
    note: "长文先在 Reader 读完划线，再把常查链接收入本收藏夹。",
    tags: ["阅读", "效率", "知识管理"],
    siteName: "Readwise",
    folderKey: "site:reading",
    daysAgo: 3,
  },
  {
    url: "https://plato.stanford.edu/",
    title: "Stanford Encyclopedia of Philosophy",
    summary: "同行评审的权威哲学与逻辑学在线百科，词条结构严谨、参考文献完整。",
    note: "查证概念源头时的首选参考资料。",
    tags: ["参考资料", "阅读"],
    siteName: "Stanford",
    folderKey: "site:reading",
    daysAgo: 1,
  },
];

const SKILL_BOOKMARKS = [
  {
    source: "demo-desk/workflow-skills",
    skillId: "doc-distiller",
    title: "长文提炼助手 (doc-distiller)",
    summary: "将冗长文章、调研报告或网页正文提炼为核心结论、论据脉络与可复用行动清单。",
    note: "读完长文想快速存档摘要时非常顺手。",
    tags: ["阅读", "提炼", "效率"],
    installs: 18400,
    stars: "3.6k",
    firstSeen: "2025-10",
    folderKey: "skill:workflow",
    daysAgo: 9,
    skillMd: [
      "# doc-distiller",
      "",
      "将长篇资料压缩为结构清晰、忠于原文的中文阅读卡片。",
      "",
      "## 适用场景",
      "- 快速梳理 3000 字以上的深度长文与行业报告",
      "- 从多段网页摘录中抽出结论、数据与反例",
      "",
      "## 输出结构",
      "1. **一句话主旨**：不超过 40 字概括作者核心观点",
      "2. **三点关键论据**：每点附原文事实或案例依据",
      "3. **值得追问的空白**：指出原文未覆盖的前提或局限",
      "4. **可复用行动项**：最多 3 条具体做法",
    ].join("\n"),
  },
  {
    source: "demo-desk/workflow-skills",
    skillId: "meeting-brief",
    title: "会议纪要整理 (meeting-brief)",
    summary: "把杂乱的语音转写或讨论记录整理为决策结论、责任人、截止时间与待跟进事项。",
    note: "周会结束后 2 分钟出可读纪要。",
    tags: ["会议", "协作", "工作流"],
    installs: 14200,
    stars: "2.8k",
    firstSeen: "2025-11",
    folderKey: "skill:workflow",
    daysAgo: 6,
    skillMd: [
      "# meeting-brief",
      "",
      "将原始会议记录整理成可直接发给团队的简洁纪要。",
      "",
      "## 规则",
      "- 区分「已拍板决策」与「仍待确认问题」，不混写",
      "- 每条行动项必须标注负责人与时间节点；原文未提及时标为待定",
      "- 删去寒暄与重复争论，保留最终对齐口径",
      "",
      "## 模板",
      "- **会议主题与日期**",
      "- **核心结论**",
      "- **行动清单（负责人 / 截止日 / 交付物）**",
      "- **风险与待决策项**",
    ].join("\n"),
  },
  {
    source: "demo-desk/workflow-skills",
    skillId: "reading-notes",
    title: "读书笔记卡片 (reading-notes)",
    summary: "根据章节摘录与个人批注生成标准化常青笔记卡片，自动提取关键词与联想问题。",
    note: "整理纸质书划线和播客笔记时常用。",
    tags: ["读书", "笔记", "知识管理"],
    installs: 9600,
    stars: "1.9k",
    firstSeen: "2026-01",
    folderKey: "skill:workflow",
    daysAgo: 4,
    skillMd: [
      "# reading-notes",
      "",
      "把零散的摘录和批注沉淀为可长期回看的知识卡片。",
      "",
      "## 处理步骤",
      "1. 保留原始引文并注明出处",
      "2. 用自己的话改写核心命题（避免照抄原句）",
      "3. 补充一个现实生活或工作中的对应例子",
      "4. 给出 2–3 个适合检索的中文标签",
    ].join("\n"),
  },
  {
    source: "demo-desk/workflow-skills",
    skillId: "editorial-polish",
    title: "中文文案润色 (editorial-polish)",
    summary: "在不改变原意的前提下优化中文段落节奏、消除冗余套话并统一标点与术语。",
    note: "发邮件、周报与对外公告前的最后一遍把关。",
    tags: ["写作", "润色", "排版"],
    installs: 12100,
    stars: "2.4k",
    firstSeen: "2026-02",
    folderKey: "skill:workflow",
    daysAgo: 2,
    skillMd: [
      "# editorial-polish",
      "",
      "让中文表达更克制、清楚、有节奏。",
      "",
      "## 润色清单",
      "- 合并重复修饰语，拆开过长的嵌套定语",
      "- 保持中英文与数字之间的清爽间距",
      "- 输出「修改版」与「关键改动说明」两部分，方便人工核对",
    ].join("\n"),
  },
];

const PROMPT_BOOKMARKS = [
  {
    slug: "article-distill",
    title: "长文提炼与结构化总结",
    tags: ["阅读", "提炼", "写作"],
    folderKey: "prompt:writing",
    daysAgo: 8,
    body: [
      "请阅读我提供的文章内容，并用克制、准确的中文完成结构化整理：",
      "",
      "## 输出要求",
      "1. **核心结论**（1–2 句话，直接给出作者最关键的判断）",
      "2. **论证结构**（用 3–5 条要点还原推导链条，保留关键事实或数据）",
      "3. **值得保留的金句或定义**（最多 2 句，忠于原文）",
      "4. **可落地的启发**（结合日常工作/学习场景给出 2 条具体建议）",
      "",
      "## 约束",
      "- 仅依据我提供的正文总结，不补充未提及的数据或观点。",
      "- 信息不足时直接指出缺少什么，不要臆测。",
      "",
      "正文如下：",
      "{{在此粘贴文章内容}}",
    ].join("\n"),
  },
  {
    slug: "email-polish",
    title: "邮件润色与语气调整",
    tags: ["沟通", "邮件", "润色"],
    folderKey: "prompt:writing",
    daysAgo: 6,
    body: [
      "请帮我润色下面这封工作邮件，使表达更清楚、礼貌且不啰嗦。",
      "",
      "- **目标读者**：{{同事 / 客户 / 合作伙伴}}",
      "- **期望语气**：{{专业克制 / 友好自然 / 简洁直接}}",
      "- **核心诉求**：{{希望对方确认或回复的具体事项}}",
      "",
      "请输出：",
      "1. 建议的邮件主题（简洁明确）",
      "2. 润色后的完整正文（首段亮明来意，末段写清下一步与时间点）",
      "3. 简短说明你删减或调整了哪些容易产生歧义的表达",
      "",
      "草稿内容：",
      "{{在此粘贴邮件草稿}}",
    ].join("\n"),
  },
  {
    slug: "meeting-action-items",
    title: "会议纪要转行动清单",
    tags: ["会议", "效率", "清单"],
    folderKey: "prompt:writing",
    daysAgo: 4,
    body: [
      "下面是一段原始会议记录（可能包含口语和穿插讨论）。请帮我整理为可直接同步给参会人的会议纪要：",
      "",
      "### 1. 已达成共识",
      "- 按主题列出明确拍板的结论。",
      "",
      "### 2. 行动清单",
      "| 事项 | 负责人 | 截止时间 | 交付标准 |",
      "| --- | --- | --- | --- |",
      "| ... | ... | 未明确则写「待定」 | ... |",
      "",
      "### 3. 待决问题与下一步",
      "- 列出尚未拍板的分歧点，以及下次同步前需要准备的材料。",
      "",
      "原始记录：",
      "{{在此粘贴会议笔记}}",
    ].join("\n"),
  },
  {
    slug: "book-note-card",
    title: "读书笔记卡片生成",
    tags: ["读书", "笔记", "知识管理"],
    folderKey: "prompt:writing",
    daysAgo: 2,
    body: [
      "请根据我提供的书籍章节摘录与随手批注，生成一张便于长期复盘的读书卡片：",
      "",
      "- **卡片标题**：用一句完整观点命名（而非泛泛的章节名）",
      "- **核心洞察**：用 150 字以内重新阐述，不直接照搬原文",
      "- **现实联结**：给出 1 个工作或生活中的具体应用场景",
      "- **反例与边界**：这个观点在什么条件下可能不成立？",
      "- **推荐标签**：3 个以内的简洁中文标签",
      "",
      "书名与章节：{{书名 · 章节}}",
      "我的摘录与想法：",
      "{{在此粘贴摘录与批注}}",
    ].join("\n"),
  },
];

const MEMOS = [
  {
    title: "如何建立轻量的个人知识整理习惯",
    status: "note",
    pinned: true,
    tags: ["知识管理", "阅读"],
    daysAgo: 5,
    sourceUrl: "https://fs.blog/",
    body: [
      "## 三条长期原则",
      "",
      "1. **先收集，再少量整理**：不要在保存当下纠结复杂分类，优先记下为什么值得留存。",
      "2. **文件夹控制层级**：两层目录足够覆盖日常检索，跨主题关联交给标签。",
      "3. **每周 15 分钟回看**：清理已经失效的链接，把反复用到的段落沉淀为 Prompt。",
      "",
      "> 好用的收藏夹不是「存得越多越好」，而是「需要时三秒找得到」。",
    ].join("\n"),
  },
  {
    title: "《实用排版指南》随手摘录",
    status: "note",
    pinned: false,
    tags: ["排版", "设计"],
    daysAgo: 3,
    sourceUrl: "https://practicaltypography.com/",
    body: [
      "读完正文排版章节记下几个立即可用的小细节：",
      "",
      "- 正文每行字数控制在舒适阅读宽度，过宽会让眼睛换行迷路。",
      "- 行距略大于字号的 1.4–1.6 倍，长段之间留出呼吸感。",
      "- 重点强调只选一种方式（加粗或换色），不要同时堆叠下划线与斜体。",
      "",
      "> 好的排版本身保持隐形，让读者只专注于内容。",
    ].join("\n"),
  },
  {
    title: "整理季度阅读清单并归档长文",
    status: "inbox",
    pinned: false,
    tags: ["阅读", "待办"],
    daysAgo: 2,
    sourceUrl: null,
    body: "把最近两周收藏的 6 篇长文过一遍，挑出值得细读的放进「长文精选」，顺手补上一句话备注。",
  },
  {
    title: "补充一套周报与复盘 Prompt 模板",
    status: "inbox",
    pinned: false,
    tags: ["写作", "效率"],
    daysAgo: 1,
    sourceUrl: null,
    body: "把每月复盘常用的结构（成果 / 偏差 / 根因 / 下月调整）整理成固定 Prompt，方便月底直接套用。",
  },
  {
    title: "核对书桌导航分类与常用标签",
    status: "done",
    pinned: false,
    tags: ["整理", "已完成"],
    daysAgo: 4,
    doneDaysAgo: 1,
    sourceUrl: null,
    body: "合并了重复的「设计灵感」与「灵感」标签，网站、Skills、Prompts 与随记四个区域已经全部归位。",
  },
];

function daysAgoDate(days) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

const url = new URL(rawDatabaseUrl);
url.searchParams.delete("sslmode");
url.searchParams.delete("uselibpqcompat");
const isLocalHost = url.hostname === "localhost" || url.hostname === "127.0.0.1";
const pool = new Pool({
  connectionString: url.toString(),
  ssl: isLocalHost ? false : { rejectUnauthorized: false },
});

const client = await pool.connect();
try {
  await client.query("begin");

  let userId;
  let userCreated = false;
  const existingUser = await client.query("select id from users where email = $1 limit 1", [email]);
  if (existingUser.rows[0]) {
    userId = existingUser.rows[0].id;
    await client.query(
      "update users set email_verified_at = coalesce(email_verified_at, now()) where id = $1",
      [userId],
    );
  } else {
    const randomPassword = randomBytes(32).toString("base64url");
    const inserted = await client.query(
      "insert into users (email, password_hash, email_verified_at) values ($1, $2, now()) returning id",
      [email, hashPassword(randomPassword)],
    );
    userId = inserted.rows[0].id;
    userCreated = true;
  }

  await client.query(
    `insert into user_settings (user_id, display_name)
     values ($1, $2)
     on conflict (user_id) do update set display_name = excluded.display_name, updated_at = now()`,
    [userId, "演示书桌"],
  );

  if (reset) {
    await client.query("delete from bookmarks where user_id = $1", [userId]);
    await client.query("delete from folders where user_id = $1", [userId]);
    await client.query("delete from memos where user_id = $1", [userId]);
  }

  const folderIds = new Map();
  let foldersCreated = 0;

  for (const folder of FOLDERS) {
    const parentId = folder.parentKey ? folderIds.get(folder.parentKey) ?? null : null;
    const found = parentId
      ? await client.query(
          "select id from folders where user_id = $1 and kind = $2 and parent_id = $3 and name = $4 limit 1",
          [userId, folder.kind, parentId, folder.name],
        )
      : await client.query(
          "select id from folders where user_id = $1 and kind = $2 and parent_id is null and name = $3 limit 1",
          [userId, folder.kind, folder.name],
        );

    if (found.rows[0]) {
      folderIds.set(folder.key, found.rows[0].id);
    } else {
      const inserted = await client.query(
        `insert into folders (user_id, kind, name, parent_id, position)
         values ($1, $2, $3, $4, $5)
         returning id`,
        [userId, folder.kind, folder.name, parentId, folder.position],
      );
      folderIds.set(folder.key, inserted.rows[0].id);
      foldersCreated += 1;
    }
  }

  let bookmarksInserted = 0;

  for (const site of SITE_BOOKMARKS) {
    const createdAt = daysAgoDate(site.daysAgo);
    const result = await client.query(
      `insert into bookmarks (
         user_id, kind, external_id, folder_id, url, title, summary, note, tags, site_name, meta, created_at, updated_at
       ) values ($1, 'site', null, $2, $3, $4, $5, $6, $7, $8, '{}'::jsonb, $9, $9)
       on conflict (user_id, kind, url) do nothing`,
      [
        userId,
        folderIds.get(site.folderKey) ?? null,
        site.url,
        site.title,
        site.summary,
        site.note,
        site.tags,
        site.siteName,
        createdAt,
      ],
    );
    bookmarksInserted += result.rowCount ?? 0;
  }

  for (const skill of SKILL_BOOKMARKS) {
    const createdAt = daysAgoDate(skill.daysAgo);
    const externalId = `${skill.source}/${skill.skillId}`;
    const detailUrl = `https://www.skills.sh/${skill.source}/${skill.skillId}`;
    const repository = `https://github.com/${skill.source}`;
    const installCommand = `npx skills add ${skill.source} --skill ${skill.skillId}`;
    const meta = {
      source: skill.source,
      skillId: skill.skillId,
      repository,
      installCommand,
      installs: skill.installs,
      stars: skill.stars,
      firstSeen: skill.firstSeen,
      summary: skill.summary,
      skillMd: skill.skillMd,
      detailUrl,
      snapshotAt: SNAPSHOT_AT,
    };

    const result = await client.query(
      `insert into bookmarks (
         user_id, kind, external_id, folder_id, url, title, summary, note, tags, site_name, meta, created_at, updated_at
       ) values ($1, 'skill', $2, $3, $4, $5, $6, $7, $8, 'skills.sh', $9::jsonb, $10, $10)
       on conflict (user_id, kind, url) do nothing`,
      [
        userId,
        externalId,
        folderIds.get(skill.folderKey) ?? null,
        detailUrl,
        skill.title,
        skill.summary,
        skill.note,
        skill.tags,
        JSON.stringify(meta),
        createdAt,
      ],
    );
    bookmarksInserted += result.rowCount ?? 0;
  }

  for (const prompt of PROMPT_BOOKMARKS) {
    const createdAt = daysAgoDate(prompt.daysAgo);
    const result = await client.query(
      `insert into bookmarks (
         user_id, kind, external_id, folder_id, url, title, summary, note, tags, site_name, meta, created_at, updated_at
       ) values ($1, 'prompt', null, $2, $3, $4, null, $5, $6, null, '{}'::jsonb, $7, $7)
       on conflict (user_id, kind, url) do nothing`,
      [
        userId,
        folderIds.get(prompt.folderKey) ?? null,
        `prompt://demo-${prompt.slug}`,
        prompt.title,
        prompt.body,
        prompt.tags,
        createdAt,
      ],
    );
    bookmarksInserted += result.rowCount ?? 0;
  }

  let memosInserted = 0;
  for (const memo of MEMOS) {
    const existing = await client.query(
      "select id from memos where user_id = $1 and title = $2 limit 1",
      [userId, memo.title],
    );
    if (existing.rows[0]) continue;

    const createdAt = daysAgoDate(memo.daysAgo);
    const doneAt = memo.status === "done" ? daysAgoDate(memo.doneDaysAgo ?? 1) : null;
    const pinnedAt = memo.pinned ? createdAt : null;

    await client.query(
      `insert into memos (user_id, title, body, source_url, tags, status, done_at, pinned_at, created_at, updated_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)`,
      [
        userId,
        memo.title,
        memo.body,
        memo.sourceUrl,
        memo.tags,
        memo.status,
        doneAt,
        pinnedAt,
        createdAt,
      ],
    );
    memosInserted += 1;
  }

  await client.query("commit");
  console.log(
    `演示账号已就绪 (${email})：${userCreated ? "已新建账号" : "复用已有账号"}` +
      `${reset ? "（已重置旧数据）" : ""}，新增文件夹 ${foldersCreated} 个、收藏 ${bookmarksInserted} 条、随记 ${memosInserted} 条。`,
  );
} catch (error) {
  await client.query("rollback");
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
