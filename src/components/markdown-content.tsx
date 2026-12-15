import { createElement, type ReactNode } from "react";
import { safeHttpUrl } from "@/lib/validation";

const emphasis = { "**": "strong", "__": "strong", "*": "em", "~~": "del" } as const;

// 代码和链接一次消费完整内容，避免把内部标记当成外层强调符号。
function inline(text: string) {
  const tokens = /`([^`]+)`|\[([^\[\]]+)\]\(((?:[^()\s]|\([^()\s]*\))*)\)|\*\*|__|~~|\*/g;
  const nodes: ReactNode[] = [];
  const open: { marker: keyof typeof emphasis; index: number }[] = [];
  let offset = 0;
  for (const match of text.matchAll(tokens)) {
    const [raw, code, label, url] = match;
    const key = match.index;
    if (key > offset) nodes.push(text.slice(offset, key));
    offset = key + raw.length;

    if (code !== undefined) {
      nodes.push(<code key={key}>{code}</code>);
    } else if (label !== undefined) {
      const safe = safeHttpUrl(url);
      nodes.push(safe ? (
        <a key={key} href={safe} target="_blank" rel="noopener noreferrer">{label}</a>
      ) : raw);
    } else {
      const last = open.at(-1);
      if (last && last.marker === raw) {
        open.pop();
        const children = nodes.splice(last.index + 1);
        if (children.length) {
          nodes[last.index] = createElement(emphasis[last.marker], { key }, children);
        } else {
          nodes.push(raw);
        }
      } else {
        open.push({ marker: raw as keyof typeof emphasis, index: nodes.length });
        nodes.push(raw);
      }
    }
  }
  nodes.push(text.slice(offset));
  return nodes;
}

const fence = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const heading = /^ {0,3}(#{1,6})\s+(.+)$/;
const divider = /^ {0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/;
const quote = /^ {0,3}> ?/;
const item = /^ {0,3}(?:([-*+])|(\d{1,9})\.)\s+(.*)$/;

function listItem(text: string, key: number) {
  const task = /^\[([ xX])\](?:\s+|$)/.exec(text);
  if (!task) return <li key={key}>{inline(text)}</li>;
  return (
    <li key={key} className="md-task">
      <label>
        <input type="checkbox" disabled checked={task[1] !== " "} />{" "}
        {inline(text.slice(task[0].length))}
      </label>
    </li>
  );
}

function blocks(content: string) {
  const lines = content.replace(/\r\n?/g, "\n").split("\n");
  const result: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const key = i;
    const line = lines[i++];
    if (!line.trim()) continue;

    const start = fence.exec(line);
    const title = heading.exec(line);
    const first = item.exec(line);
    if (start) {
      const marker = start[1];
      const language = start[2].trim().split(/\s+/)[0];
      const end = new RegExp(`^ {0,3}${marker[0]}{${marker.length},}\\s*$`);
      const from = i;
      while (i < lines.length && !end.test(lines[i])) i++;
      const code = lines.slice(from, i).join("\n");
      if (i < lines.length) i++;
      result.push(
        <pre key={key}>
          <code className={language ? `language-${language}` : undefined}>{code}</code>
        </pre>,
      );
    } else if (title) {
      result.push(createElement(`h${title[1].length}`, { key }, inline(title[2])));
    } else if (divider.test(line)) {
      result.push(<hr key={key} />);
    } else if (first) {
      const List = first[1] ? "ul" : "ol";
      const items = [listItem(first[3], key)];
      while (i < lines.length) {
        const next = item.exec(lines[i]);
        if (!next || Boolean(next[1]) !== Boolean(first[1])) break;
        items.push(listItem(next[3], i++));
      }
      result.push(
        <List key={key} start={first[2] ? Number(first[2]) : undefined}>{items}</List>,
      );
    } else {
      const quoted = quote.test(line);
      const Block = quoted ? "blockquote" : "p";
      const children = inline(line.replace(quote, ""));
      while (i < lines.length) {
        const next = lines[i];
        if (quoted !== quote.test(next)) break;
        if (!quoted && (!next.trim() || fence.test(next) || heading.test(next) ||
          divider.test(next) || item.test(next))) break;
        children.push(<br key={`break-${i}`} />, inline(next.replace(quote, "")));
        i++;
      }
      result.push(<Block key={key}>{children}</Block>);
    }
  }
  return result;
}

export function MarkdownContent({ content, className }: { content: string; className?: string }) {
  return <div className={className ? `md-content ${className}` : "md-content"}>{blocks(content)}</div>;
}
