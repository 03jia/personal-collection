"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ChevronIcon, FolderIcon } from "@/components/icons";
import { cn } from "@/lib/utils";
import type { ImportEntry } from "../bookmark-import";

type FolderNode = {
  kind: "folder";
  key: string;
  name: string;
  children: FilterNode[];
  /** 子树下所有条目的 URL，勾选父级时一次性使用。 */
  urls: string[];
};

type EntryNode = {
  kind: "entry";
  key: string;
  title: string;
  url: string;
  host: string;
};

export type FilterNode = FolderNode | EntryNode;

type Count = { selected: number; total: number };

const UNCATEGORIZED_KEY = "f:__root";

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** 把扁平的导入条目还原成文件夹树；直接挂在根层的条目收进「未分类」。 */
export function buildImportTree(entries: ImportEntry[]): FilterNode[] {
  const folders = new Map<string, FolderNode>();
  const roots: FilterNode[] = [];
  const loose: EntryNode[] = [];

  for (const entry of entries) {
    const node: EntryNode = {
      kind: "entry",
      key: `u:${entry.url}`,
      title: entry.title,
      url: entry.url,
      host: hostOf(entry.url),
    };
    if (entry.folderPath.length === 0) {
      loose.push(node);
      continue;
    }

    let siblings = roots;
    let path = "";
    for (const name of entry.folderPath) {
      path += `/${name}`;
      let folder = folders.get(path);
      if (!folder) {
        folder = { kind: "folder", key: `f:${path}`, name, children: [], urls: [] };
        folders.set(path, folder);
        siblings.push(folder);
      }
      siblings = folder.children;
    }
    siblings.push(node);
  }

  if (loose.length > 0) {
    roots.push({ kind: "folder", key: UNCATEGORIZED_KEY, name: "未分类", children: loose, urls: [] });
  }

  function fill(node: FilterNode): string[] {
    if (node.kind === "entry") return [node.url];
    const urls: string[] = [];
    for (const child of node.children) urls.push(...fill(child));
    node.urls = urls;
    return urls;
  }
  roots.forEach(fill);

  return roots;
}

function Checkbox({
  state,
  label,
  onChange,
}: {
  state: "on" | "off" | "mixed";
  label: string;
  onChange: () => void;
}) {
  return (
    <input
      type="checkbox"
      aria-label={label}
      checked={state === "on"}
      ref={(element) => {
        if (element) element.indeterminate = state === "mixed";
      }}
      onChange={onChange}
      className="size-3.5 shrink-0 accent-[var(--ink)]"
    />
  );
}

/**
 * 导入预览里的选择器：按文件夹或单条网址勾选要导入的条目。
 * 选中集合只保存 URL，父级状态由子树实时推导，避免多处状态不同步。
 */
export function ImportFilter({
  entries,
  selected,
  onChange,
}: {
  entries: ImportEntry[];
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
}) {
  const tree = useMemo(() => buildImportTree(entries), [entries]);
  const allUrls = useMemo(() => entries.map((entry) => entry.url), [entries]);

  const [expanded, setExpanded] = useState<Set<string>>(
    () =>
      new Set(
        tree
          .filter((node): node is FolderNode => node.kind === "folder")
          .map((node) => node.key),
      ),
  );

  const counts = useMemo(() => {
    const map = new Map<string, Count>();
    function walk(node: FilterNode): Count {
      if (node.kind === "entry") {
        const value = { selected: selected.has(node.url) ? 1 : 0, total: 1 };
        map.set(node.key, value);
        return value;
      }
      let picked = 0;
      let total = 0;
      for (const child of node.children) {
        const childCount = walk(child);
        picked += childCount.selected;
        total += childCount.total;
      }
      const value = { selected: picked, total };
      map.set(node.key, value);
      return value;
    }
    tree.forEach(walk);
    return map;
  }, [tree, selected]);

  function toggleUrls(urls: string[], on: boolean) {
    const next = new Set(selected);
    for (const url of urls) {
      if (on) next.add(url);
      else next.delete(url);
    }
    onChange(next);
  }

  function toggleExpanded(key: string) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function renderNodes(nodes: FilterNode[], depth: number): ReactNode {
    return nodes.map((node) => {
      const count = counts.get(node.key) ?? { selected: 0, total: 0 };
      const state = count.selected === 0 ? "off" : count.selected === count.total ? "on" : "mixed";
      const indent = { paddingLeft: 8 + depth * 14 };

      if (node.kind === "entry") {
        return (
          <label
            key={node.key}
            className="flex cursor-pointer items-center gap-2 py-1.5 pr-3 transition-colors hover:bg-subtle/45"
            // 文件夹行前面有 24px 的展开箭头位，条目行补上同样的偏移，同一层级的勾选框才能对齐
            style={{ paddingLeft: indent.paddingLeft + 24 }}
          >
            <Checkbox
              state={state}
              label={`选择 ${node.title}`}
              onChange={() => toggleUrls([node.url], state !== "on")}
            />
            <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink/85">{node.title}</span>
            <span className="max-w-[8.5rem] shrink-0 truncate font-mono text-[10px] text-muted/70">
              {node.host}
            </span>
          </label>
        );
      }

      const open = expanded.has(node.key);
      const hasChildren = node.children.length > 0;
      return (
        <div key={node.key}>
          <div
            className="flex items-center gap-2 py-1.5 pr-3 transition-colors hover:bg-subtle/45"
            style={indent}
          >
            <button
              type="button"
              aria-label={open ? `收起 ${node.name}` : `展开 ${node.name}`}
              aria-expanded={open}
              onClick={() => toggleExpanded(node.key)}
              className={cn(
                "grid size-4 shrink-0 place-items-center text-muted transition-transform",
                !hasChildren && "invisible",
                open && "rotate-90",
              )}
            >
              <ChevronIcon size={10} />
            </button>
            <Checkbox
              state={state}
              label={`选择文件夹 ${node.name}`}
              onChange={() => toggleUrls(node.urls, state !== "on")}
            />
            <FolderIcon size={13} className="shrink-0 opacity-70" />
            <button
              type="button"
              onClick={() => toggleExpanded(node.key)}
              aria-expanded={open}
              className="min-w-0 flex-1 truncate text-left text-[12.5px] font-medium"
            >
              {node.name}
            </button>
            <span className="shrink-0 font-mono text-[10px] tabular-nums text-muted/70">
              {state === "on" ? count.total : `${count.selected}/${count.total}`}
            </span>
          </div>
          {open && hasChildren && <div>{renderNodes(node.children, depth + 1)}</div>}
        </div>
      );
    });
  }

  return (
    <div className="mt-3 overflow-hidden rounded-[12px] border border-border">
      <div className="flex items-center justify-between gap-3 border-b border-border bg-bg/45 px-3.5 py-2.5">
        <span className="text-[12.5px] font-medium">选择要导入的内容</span>
        <div className="flex items-center gap-3 text-[11.5px] text-muted">
          <button
            type="button"
            onClick={() => onChange(new Set(allUrls))}
            className="transition-colors hover:text-ink"
          >
            全选
          </button>
          <button
            type="button"
            onClick={() => onChange(new Set())}
            className="transition-colors hover:text-ink"
          >
            清空
          </button>
        </div>
      </div>

      <div className="max-h-64 overflow-y-auto py-1">{renderNodes(tree, 0)}</div>

      <div className="flex items-center justify-between gap-3 border-t border-border bg-bg/45 px-3.5 py-2 font-mono text-[11px] tabular-nums text-muted">
        <span>
          将导入 {selected.size} / {entries.length} 条
        </span>
        {selected.size === 0 && <span>没有选中任何条目</span>}
      </div>
    </div>
  );
}
