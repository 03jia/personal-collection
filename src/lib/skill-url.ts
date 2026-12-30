const SKILLS_ORIGIN = "https://www.skills.sh";
const GITHUB_RAW_ORIGIN = "https://raw.githubusercontent.com";
const GITHUB_ORIGIN = "https://github.com";

const SAFE_SEGMENT = /^(?!\.{1,2}$)[\w.-]+$/;

function segmentsOf(url: URL): string[] {
  return url.pathname.split("/").filter(Boolean);
}

/** 只接受 skills.sh 的详情页或 raw.githubusercontent.com 的 SKILL.md 固定路径。 */
export function isSafeSkillUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return false;

    const segments = segmentsOf(url);
    if (!segments.every((segment) => SAFE_SEGMENT.test(segment))) return false;

    if (url.origin === SKILLS_ORIGIN) {
      // /<owner>/<repo>/<skillId>
      return segments.length === 3;
    }
    if (url.origin === GITHUB_RAW_ORIGIN) {
      return (
        segments.length === 6 &&
        segments[2] === "main" &&
        segments[3] === "skills" &&
        segments[5] === "SKILL.md"
      );
    }
    return false;
  } catch {
    return false;
  }
}

export function isSafeGithubRepository(value: string): boolean {
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.origin !== GITHUB_ORIGIN || url.username || url.password ||
      url.search ||
      url.hash
    ) {
      return false;
    }
    const segments = segmentsOf(url);
    return segments.length === 2 && segments.every((segment) => SAFE_SEGMENT.test(segment));
  } catch {
    return false;
  }
}

export function isSafeSource(source: string): boolean {
  const segments = source.split("/");
  return segments.length === 2 && segments.every((segment) => SAFE_SEGMENT.test(segment));
}

export function isSafeSkillId(skillId: string): boolean {
  return SAFE_SEGMENT.test(skillId);
}

/** 仅展示上游给出的单行安装命令，不拼接参数，不执行。 */
export function skillInstallCommand(
  command: string | null | undefined, source: string, skillId: string,
): string | null {
  if (!command || command.length > 500 || !isSafeSource(source) || !isSafeSkillId(skillId)) return null;
  const match = /^npx skills add (?:https:\/\/github\.com\/)?([\w.][\w.-]*\/[\w.-]+)\/?(?:@([\w.][\w.-]*)| --skill ([\w.][\w.-]*))?$/.exec(command);
  if (!match) return null;
  const repo = match[1].toLowerCase();
  if (repo !== source.toLowerCase() && repo !== source.toLowerCase() + ".git") return null;
  const selected = match[2] ?? match[3];
  return selected && selected !== skillId ? null : command;
}
