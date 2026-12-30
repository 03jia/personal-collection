import { describe, expect, it } from "vitest";
import {
  isSafeGithubRepository,
  isSafeSkillId,
  isSafeSkillUrl,
  isSafeSource,
  skillInstallCommand,
} from "./skill-url";
import { parseSkillMeta } from "./skill-meta";

describe("skill installation text", () => {
  it("keeps plain commands for the selected repository and skill", () => {
    for (const target of ["owner/repo", "owner/repo@demo", "owner/repo --skill demo", "https://github.com/owner/repo.git --skill demo"]) {
      const command = "npx skills add " + target;
      expect(skillInstallCommand(command, "owner/repo", "demo")).toBe(command);
    }
  });

  it("omits ambiguous copies from a stored snapshot without changing the original", () => {
    for (const target of ["other/repo", "owner/repo --skill other", "owner/repo\nnext", "owner/repo;more", "owner/repo --extra"]) {
      const installCommand = "npx skills add " + target;
      const row = { source: "owner/repo", skillId: "demo", snapshotAt: "2026-12-30",
        detailUrl: "https://www.skills.sh/owner/repo/demo", installCommand, skillMd: "正文" };
      const result = parseSkillMeta(row);
      expect(result?.installCommand).toBeUndefined();
      expect(result?.skillMd).toBe("正文");
      expect(row.installCommand).toBe(installCommand);
    }
  });
});

describe("isSafeSkillUrl", () => {
  it("accepts canonical skills.sh detail pages and GitHub raw SKILL.md files", () => {
    expect(isSafeSkillUrl("https://www.skills.sh/mattpocock/skills/frontend-design")).toBe(true);
    expect(
      isSafeSkillUrl("https://raw.githubusercontent.com/mattpocock/skills/main/skills/tdd/SKILL.md"),
    ).toBe(true);
  });

  it("rejects other hosts, schemes, queries and path traversal", () => {
    for (const value of [
      "http://www.skills.sh/mattpocock/skills/frontend-design",
      "https://user@www.skills.sh/mattpocock/skills/frontend-design",
      "https://skills.sh/mattpocock/skills/frontend-design",
      "https://evil.example/mattpocock/skills/frontend-design",
      "https://www.skills.sh/mattpocock/skills",
      "https://www.skills.sh/mattpocock/../frontend-design",
      "https://www.skills.sh/mattpocock/skills/frontend-design?x=1",
      "https://raw.githubusercontent.com/mattpocock/skills/dev/skills/tdd/SKILL.md",
      "javascript:alert(1)",
    ]) {
      expect(isSafeSkillUrl(value), value).toBe(false);
    }
  });
});

describe("isSafeGithubRepository", () => {
  it("accepts owner/repo GitHub URLs only", () => {
    expect(isSafeGithubRepository("https://github.com/mattpocock/skills")).toBe(true);
    expect(isSafeGithubRepository("https://github.com/mattpocock/skills/")).toBe(true);
    for (const value of [
      "http://github.com/mattpocock/skills",
      "https://user@github.com/mattpocock/skills",
      "https://gitlab.com/mattpocock/skills",
      "https://github.com/mattpocock",
      "https://github.com/mattpocock/skills/tree/main",
      "https://github.com/../skills",
      "javascript:alert(1)",
    ]) {
      expect(isSafeGithubRepository(value), value).toBe(false);
    }
  });
});

describe("isSafeSource and isSafeSkillId", () => {
  it("rejects dot segments", () => {
    expect(isSafeSource("mattpocock/skills")).toBe(true);
    expect(isSafeSkillId("frontend-design")).toBe(true);
    expect(isSafeSource("../skills")).toBe(false);
    expect(isSafeSource("a/b/c")).toBe(false);
    expect(isSafeSkillId("..")).toBe(false);
    expect(isSafeSkillId(".")).toBe(false);
  });
});
