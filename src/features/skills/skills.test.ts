// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchSkillDetail, parseSkillDetail, searchSkills, SkillsError } from "./skills";

afterEach(() => vi.unstubAllGlobals());

describe("skills.sh 上游响应", () => {
  it("从相邻字段、内嵌链接及代码块提取具体技能，忽略无关命令", () => {
    const detail = parseSkillDetail(`
      <span class="extra font-mono">Repository</span><!-- label -->
      <div><a href="https://github.com/owner/repo">Repo</a></div>
      <code>npx skills add other/repo --skill demo</code>
      <code>$ npx skills add https://github.com/owner/repo --skill demo</code>
      <p class="font-mono">Summary</p><p>一段 <b>介绍</b> &amp; 说明</p>
      <p class="font-mono">SKILL.md</p><pre># 使用说明\n第二行</pre>
      <p class="font-mono">First Seen</p><span>2026-10-10</span>
      <p class="font-mono">GitHub Stars</p><span>1.2k</span>
    `, "owner/repo", "demo");
    expect(detail).toMatchObject({
      repository: "https://github.com/owner/repo",
      installCommand: "npx skills add https://github.com/owner/repo --skill demo",
      summary: "一段 介绍 & 说明", stars: "1.2k", firstSeen: "2026-10-10", skillMd: "# 使用说明\n第二行",
    });
  });

  it("不从脚本或混合多行的代码块中截取安装命令", () => {
    const html = "<script>npx skills add owner/repo</script><code>npx skills add owner/repo\nother text</code>";
    expect(parseSkillDetail(html, "owner/repo", "demo").installCommand).toBeNull();
  });

  it("收到维护页时仍可显示原文，不把空白详情缓存为完整快照", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response("# Usage"))
      .mockResolvedValueOnce(new Response("<h1>Maintenance</h1>"))
      .mockResolvedValueOnce(new Response("# Updated"))
      .mockResolvedValueOnce(new Response('<script type="application/ld+json">{"@type":"SoftwareApplication","name":"Example"}</script>'));
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchSkillDetail("owner/repo", "demo")).resolves.toMatchObject({
      partial: true,
      skillMd: "# Usage",
    });
    await expect(fetchSkillDetail("owner/repo", "demo")).resolves.toMatchObject({
      partial: false,
      name: "Example",
      skillMd: "# Updated",
    });
  });

  it("千分位下载量完整解析，过长的名称与摘要不会导致快照保存失败", () => {
    const app = { "@type": "SoftwareApplication", name: "x".repeat(210), description: "字".repeat(6000) };
    const detail = parseSkillDetail(
      `<script type="application/ld+json">${JSON.stringify(app)}</script>
       <span class="font-mono">Installs</span><span>12,345</span>`,
      "owner/repo",
      "demo",
    );
    expect(detail.installs).toBe(12345);
    expect(detail.name).toHaveLength(200);
    expect(detail.summary).toHaveLength(5000);
  });

  it("异常搜索响应提示上游失败，正常空数组仍表示无结果", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(Response.json({ error: "busy" }))
      .mockResolvedValueOnce(Response.json({ skills: [] })));
    await expect(searchSkills("demo")).rejects.toBeInstanceOf(SkillsError);
    await expect(searchSkills("demo")).resolves.toEqual([]);
  });

  it("异常条目不影响同一批次中的有效搜索结果", async () => {
    const valid = { id: "example", source: "owner/repo", skillId: "demo", name: "Example", installs: 7 };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ skills: [null, valid] })));
    await expect(searchSkills("demo")).resolves.toEqual([valid]);
  });
});
