import { readFileSync, readdirSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";

export const MAX_LOCAL_BOOKMARKS_BYTES = 5 * 1024 * 1024;

export class LocalBookmarkError extends Error {}

export type LocalBookmarkSource = {
  id: string;
  browser: string;
  profile: string;
};

type BrowserDefinition = { browser: string; userDataDir: string };

function browserDefinitions(): BrowserDefinition[] {
  const home = os.homedir();

  if (process.platform === "darwin") {
    const support = path.join(home, "Library", "Application Support");
    return [
      { browser: "Chrome", userDataDir: path.join(support, "Google", "Chrome") },
      { browser: "Edge", userDataDir: path.join(support, "Microsoft Edge") },
      { browser: "Brave", userDataDir: path.join(support, "BraveSoftware", "Brave-Browser") },
      { browser: "Arc", userDataDir: path.join(support, "Arc", "User Data") },
    ];
  }

  if (process.platform === "win32") {
    const local = process.env.LOCALAPPDATA;
    if (!local) return [];
    const chromeLike = (segments: string[]) => path.join(local, ...segments, "User Data");
    return [
      { browser: "Chrome", userDataDir: chromeLike(["Google", "Chrome"]) },
      { browser: "Edge", userDataDir: chromeLike(["Microsoft", "Edge"]) },
      { browser: "Brave", userDataDir: chromeLike(["BraveSoftware", "Brave-Browser"]) },
    ];
  }

  return [];
}

function profilesOf(userDataDir: string): string[] {
  try {
    return readdirSync(userDataDir, { withFileTypes: true })
      .filter(
        (entry) =>
          entry.isDirectory() && (entry.name === "Default" || entry.name.startsWith("Profile ")),
      )
      .map((entry) => entry.name)
      .sort();
  } catch {
    return [];
  }
}

function candidates(): (LocalBookmarkSource & { file: string })[] {
  const result: (LocalBookmarkSource & { file: string })[] = [];

  for (const definition of browserDefinitions()) {
    for (const profile of profilesOf(definition.userDataDir)) {
      const file = path.join(definition.userDataDir, profile, "Bookmarks");
      try {
        if (!statSync(file).isFile()) continue;
      } catch {
        continue;
      }
      result.push({
        id: `${definition.browser}|${profile}`,
        browser: definition.browser,
        profile,
        file,
      });
    }
  }

  return result;
}

/** 只列出本机真实存在、路径由服务端白名单算出的书签文件。 */
export function listLocalBookmarkSources(): LocalBookmarkSource[] {
  return candidates().map(({ id, browser, profile }) => ({ id, browser, profile }));
}

export function readLocalBookmarks(id: string): string {
  const source = candidates().find((entry) => entry.id === id);
  if (!source) throw new LocalBookmarkError("没有找到这个浏览器的书签文件");

  if (statSync(source.file).size > MAX_LOCAL_BOOKMARKS_BYTES) {
    throw new LocalBookmarkError("书签文件超过 5MB，请改用导出 HTML 的方式");
  }
  return readFileSync(source.file, "utf8");
}
