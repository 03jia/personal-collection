import { normalizeUrl } from "@/lib/validation";

export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_IMPORT_ENTRIES = 5000;
export const MAX_IMPORT_FOLDERS = 1000;
export const MAX_IMPORT_DEPTH = 8;
export const IMPORT_CHUNK_SIZE = 200;
const IMPORT_CHUNK_BYTES = 768 * 1024;

export type ImportEntry = {
  folderPath: string[];
  title: string;
  url: string;
};

export type ImportPreview = {
  entries: ImportEntry[];
  total: number;
  valid: number;
  duplicates: number;
  invalid: number;
  folders: number;
};

export class BookmarkImportError extends Error {}

type TreeNode =
  | { type: "folder"; name: string; children: TreeNode[] }
  | { type: "url"; title: string; url: string };

function cleanText(value: string): string {
  return value.replaceAll("\0", "").replace(/\s+/g, " ").trim();
}

/** 给 Server Action 的参数封装留出空间。标题和抓取的元信息按实际 UTF-8 长度计算。 */
export function* importChunks<T extends ImportEntry>(entries: T[]) {
  const encoder = new TextEncoder();
  let chunk: T[] = [];
  let bytes = 2;
  for (const entry of entries) {
    const size = encoder.encode(JSON.stringify(entry)).byteLength + 1;
    if (chunk.length && (chunk.length >= IMPORT_CHUNK_SIZE || bytes + size > IMPORT_CHUNK_BYTES)) {
      yield chunk;
      chunk = [];
      bytes = 2;
    }
    chunk.push(entry);
    bytes += size;
  }
  if (chunk.length) yield chunk;
}

function cleanFolderName(value: string): string {
  return cleanText(value).slice(0, 24) || "未命名文件夹";
}

const BROWSER_ROOT_FOLDERS = new Set([
  "书签栏",
  "收藏夹栏",
  "书签工具栏",
  "其他书签",
  "其他收藏夹",
  "书签菜单",
  "移动设备书签",
  "bookmarks bar",
  "favorites bar",
  "bookmarks toolbar",
  "other bookmarks",
  "other favorites",
  "bookmarks menu",
  "mobile bookmarks",
]);

function isBrowserRootFolder(heading: Element, name: string): boolean {
  if ((heading.getAttribute("personal_toolbar_folder") ?? "").toLowerCase() === "true") {
    return true;
  }
  return BROWSER_ROOT_FOLDERS.has(name.toLowerCase());
}

function walkHtml(
  list: Element,
  depth: number,
  counter: { nodes: number; folders: number },
): TreeNode[] {
  const nodes: TreeNode[] = [];
  for (const child of Array.from(list.children)) {
    if (child.tagName !== "DT") continue;
    if (++counter.nodes > MAX_IMPORT_ENTRIES + MAX_IMPORT_FOLDERS) {
      throw new BookmarkImportError(`书签超过 ${MAX_IMPORT_ENTRIES} 条，请分批导入`);
    }

    const heading = Array.from(child.children).find((item) => item.tagName === "H3");
    if (heading) {
      const folderName = cleanText(heading.textContent ?? "");
      const nested =
        Array.from(child.children).find((item) => item.tagName === "DL") ??
        (child.nextElementSibling?.tagName === "DL" ? child.nextElementSibling : null);
      if (depth === 0 && isBrowserRootFolder(heading, folderName)) {
        if (nested) nodes.push(...walkHtml(nested, 0, counter));
        continue;
      }
      if (depth >= MAX_IMPORT_DEPTH) {
        throw new BookmarkImportError(`文件夹层级超过 ${MAX_IMPORT_DEPTH} 层，请精简后再导入`);
      }
      if (++counter.folders > MAX_IMPORT_FOLDERS) {
        throw new BookmarkImportError(`文件夹超过 ${MAX_IMPORT_FOLDERS} 个，请精简后再导入`);
      }
      nodes.push({
        type: "folder",
        name: folderName,
        children: nested ? walkHtml(nested, depth + 1, counter) : [],
      });
      continue;
    }

    const anchor = Array.from(child.children).find((item) => item.tagName === "A");
    if (anchor) {
      nodes.push({
        type: "url",
        title: cleanText(anchor.textContent ?? ""),
        url: (anchor.getAttribute("href") ?? "").trim(),
      });
    }
  }
  return nodes;
}

function parseHtml(text: string): TreeNode[] {
  const doc = new DOMParser().parseFromString(text, "text/html");
  const root = doc.querySelector("dl");
  if (!root) {
    throw new BookmarkImportError("没有找到书签列表，请上传浏览器导出的 bookmarks.html");
  }
  return walkHtml(root, 0, { nodes: 0, folders: 0 });
}

type ChromiumNode = {
  type?: string;
  name?: string;
  url?: string;
  children?: ChromiumNode[];
};

function convertChromium(
  nodes: ChromiumNode[] | undefined,
  depth: number,
  counter: { nodes: number; folders: number },
): TreeNode[] {
  const result: TreeNode[] = [];
  if (nodes != null && !Array.isArray(nodes)) throw new BookmarkImportError("书签文件夹格式不正确，请重新导出文件");
  for (const node of nodes ?? []) {
    if (!node || typeof node !== "object" || (node.name !== undefined && typeof node.name !== "string")) {
      throw new BookmarkImportError("书签条目格式不正确，请重新导出文件");
    }
    if (++counter.nodes > MAX_IMPORT_ENTRIES + MAX_IMPORT_FOLDERS) {
      throw new BookmarkImportError(`书签超过 ${MAX_IMPORT_ENTRIES} 条，请分批导入`);
    }
    if (node.type === "folder") {
      if (depth >= MAX_IMPORT_DEPTH) {
        throw new BookmarkImportError(`文件夹层级超过 ${MAX_IMPORT_DEPTH} 层，请精简后再导入`);
      }
      if (++counter.folders > MAX_IMPORT_FOLDERS) {
        throw new BookmarkImportError(`文件夹超过 ${MAX_IMPORT_FOLDERS} 个，请精简后再导入`);
      }
      result.push({
        type: "folder",
        name: cleanText(node.name ?? ""),
        children: convertChromium(node.children, depth + 1, counter),
      });
    } else if (node.type === "url" && typeof node.url === "string") {
      result.push({
        type: "url",
        title: cleanText(node.name ?? ""),
        url: node.url.trim(),
      });
    }
  }
  return result;
}

function parseChromium(text: string): TreeNode[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new BookmarkImportError("文件不是有效的 JSON，请确认选择的是浏览器书签文件");
  }
  if (!parsed || typeof parsed !== "object" || !("roots" in parsed)) {
    if (parsed && typeof parsed === "object" && "bookmarks" in parsed && "version" in parsed) {
      throw new BookmarkImportError("这是完整备份。此处只导入浏览器书签，请选择 HTML 书签文件");
    }
    throw new BookmarkImportError("没有找到书签根节点，请确认选择的是浏览器书签文件");
  }

  const roots = (parsed as { roots?: Record<string, ChromiumNode> }).roots ?? {};
  const counter = { nodes: 0, folders: 0 };
  const nodes: TreeNode[] = [];
  for (const key of ["bookmark_bar", "other", "synced"]) {
    if (roots[key]) nodes.push(...convertChromium(roots[key].children, 0, counter));
  }
  return nodes;
}

function flatten(nodes: TreeNode[], path: string[] = []): ImportEntry[] {
  const result: ImportEntry[] = [];
  for (const node of nodes) {
    if (node.type === "folder") {
      result.push(...flatten(node.children, [...path, node.name]));
    } else {
      result.push({ folderPath: path, title: node.title, url: node.url });
    }
  }
  return result;
}

export function parseBookmarkFile(fileName: string, text: string): ImportPreview {
  const tree =
    /\.json$/i.test(fileName) || text.trimStart().startsWith("{")
      ? parseChromium(text)
      : parseHtml(text);
  const flat = flatten(tree);

  if (flat.length === 0) throw new BookmarkImportError("文件里没有可导入的书签");
  if (flat.length > MAX_IMPORT_ENTRIES) {
    throw new BookmarkImportError(`书签超过 ${MAX_IMPORT_ENTRIES} 条，请分批导入`);
  }

  const seen = new Set<string>();
  const entries: ImportEntry[] = [];
  const folderNames = new Set<string>();
  let duplicates = 0;
  let invalid = 0;

  for (const item of flat) {
    const normalized = normalizeUrl(item.url);
    if (!normalized || normalized.length > 2000) {
      invalid += 1;
      continue;
    }
    if (seen.has(normalized)) {
      duplicates += 1;
      continue;
    }
    seen.add(normalized);

    const folderPath = item.folderPath
      .slice(0, MAX_IMPORT_DEPTH)
      .map(cleanFolderName);
    const title = (cleanText(item.title) || new URL(normalized).hostname).slice(0, 200);
    for (let index = 1; index <= folderPath.length; index += 1) {
      folderNames.add(folderPath.slice(0, index).join("/"));
    }
    entries.push({ folderPath, title, url: normalized });
  }

  return {
    entries,
    total: flat.length,
    valid: entries.length,
    duplicates,
    invalid,
    folders: folderNames.size,
  };
}
