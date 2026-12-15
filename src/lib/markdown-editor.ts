export type MarkdownFormatAction =
  | "bold"
  | "italic"
  | "heading"
  | "bullet"
  | "todo"
  | "quote"
  | "code"
  | "link";

export type MarkdownEditResult = {
  value: string;
  selectionStart: number;
  selectionEnd: number;
};

const LINE_PREFIX: Partial<Record<MarkdownFormatAction, string>> = {
  heading: "## ",
  bullet: "- ",
  todo: "- [ ] ",
  quote: "> ",
};

function clampResult(
  original: string,
  from: number,
  to: number,
  next: MarkdownEditResult,
  maxLength?: number,
): MarkdownEditResult {
  if (typeof maxLength === "number" && next.value.length > maxLength) {
    return { value: original, selectionStart: from, selectionEnd: to };
  }
  return next;
}

function toggleInlineWrap(
  value: string,
  from: number,
  to: number,
  marker: string,
  placeholder: string,
): MarkdownEditResult {
  const before = value.slice(0, from);
  const selected = value.slice(from, to);
  const after = value.slice(to);
  const mLen = marker.length;

  if (from === to) {
    const inserted = `${marker}${placeholder}${marker}`;
    return {
      value: `${before}${inserted}${after}`,
      selectionStart: from + mLen,
      selectionEnd: from + mLen + placeholder.length,
    };
  }

  // 选区本身包含首尾标记时取消包裹
  const singleStarConflict =
    marker === "*" && selected.startsWith("**") && selected.endsWith("**");
  if (
    !singleStarConflict &&
    selected.length >= mLen * 2 &&
    selected.startsWith(marker) &&
    selected.endsWith(marker)
  ) {
    const inner = selected.slice(mLen, selected.length - mLen);
    return {
      value: `${before}${inner}${after}`,
      selectionStart: from,
      selectionEnd: from + inner.length,
    };
  }

  // 选区紧邻外部已有标记时取消包裹
  const outerConflict =
    marker === "*" && before.endsWith("**") && after.startsWith("**");
  if (!outerConflict && before.endsWith(marker) && after.startsWith(marker)) {
    return {
      value: `${before.slice(0, -mLen)}${selected}${after.slice(mLen)}`,
      selectionStart: from - mLen,
      selectionEnd: to - mLen,
    };
  }

  return {
    value: `${before}${marker}${selected}${marker}${after}`,
    selectionStart: from + mLen,
    selectionEnd: to + mLen,
  };
}

function toggleLinePrefix(
  value: string,
  from: number,
  to: number,
  prefix: string,
): MarkdownEditResult {
  const lineStart = from === 0 ? 0 : value.lastIndexOf("\n", from - 1) + 1;
  const effectiveEnd = to > from && value[to - 1] === "\n" ? to - 1 : to;
  const nextBreak = value.indexOf("\n", effectiveEnd);
  const lineEnd = nextBreak === -1 ? value.length : nextBreak;

  const block = value.slice(lineStart, lineEnd);
  const lines = block.split("\n");
  const targetLines = lines.length > 1 ? lines.filter((line) => line.length > 0) : lines;
  const allPrefixed =
    targetLines.length > 0 && targetLines.every((line) => line.startsWith(prefix));

  const updatedLines = lines.map((line) => {
    if (allPrefixed) {
      return line.startsWith(prefix) ? line.slice(prefix.length) : line;
    }
    if (lines.length > 1 && line.length === 0) return line;
    return `${prefix}${line}`;
  });

  const replaced = updatedLines.join("\n");
  const nextValue = `${value.slice(0, lineStart)}${replaced}${value.slice(lineEnd)}`;

  if (lines.length === 1) {
    const delta = replaced.length - block.length;
    return {
      value: nextValue,
      selectionStart: Math.max(lineStart, from + delta),
      selectionEnd: Math.max(lineStart, to + delta),
    };
  }

  return {
    value: nextValue,
    selectionStart: lineStart,
    selectionEnd: lineStart + replaced.length,
  };
}

function applyCodeFormat(value: string, from: number, to: number): MarkdownEditResult {
  const selected = value.slice(from, to);
  if (selected.includes("\n")) {
    const before = value.slice(0, from);
    const after = value.slice(to);
    if (selected.startsWith("```\n") && selected.endsWith("\n```") && selected.length >= 8) {
      const inner = selected.slice(4, -4);
      return {
        value: `${before}${inner}${after}`,
        selectionStart: from,
        selectionEnd: from + inner.length,
      };
    }
    const wrapped = `\`\`\`\n${selected}\n\`\`\``;
    return {
      value: `${before}${wrapped}${after}`,
      selectionStart: from + 4,
      selectionEnd: from + 4 + selected.length,
    };
  }
  return toggleInlineWrap(value, from, to, "`", "代码");
}

function applyLinkFormat(value: string, from: number, to: number): MarkdownEditResult {
  const before = value.slice(0, from);
  const selected = value.slice(from, to);
  const after = value.slice(to);

  if (from === to) {
    const label = "链接文字";
    const inserted = `[${label}](https://)`;
    return {
      value: `${before}${inserted}${after}`,
      selectionStart: from + 1,
      selectionEnd: from + 1 + label.length,
    };
  }

  const trimmed = selected.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    const label = "链接说明";
    const inserted = `[${label}](${trimmed})`;
    return {
      value: `${before}${inserted}${after}`,
      selectionStart: from + 1,
      selectionEnd: from + 1 + label.length,
    };
  }

  const urlPlaceholder = "https://";
  const inserted = `[${selected}](${urlPlaceholder})`;
  const urlStart = from + selected.length + 3;
  return {
    value: `${before}${inserted}${after}`,
    selectionStart: urlStart,
    selectionEnd: urlStart + urlPlaceholder.length,
  };
}

export function applyMarkdownFormat(
  value: string,
  start: number,
  end: number,
  action: MarkdownFormatAction,
  maxLength?: number,
): MarkdownEditResult {
  const from = Math.max(0, Math.min(start, end, value.length));
  const to = Math.max(from, Math.min(Math.max(start, end), value.length));

  const prefix = LINE_PREFIX[action];
  if (prefix) {
    return clampResult(value, from, to, toggleLinePrefix(value, from, to, prefix), maxLength);
  }

  let next: MarkdownEditResult;
  switch (action) {
    case "bold":
      next = toggleInlineWrap(value, from, to, "**", "加粗文字");
      break;
    case "italic":
      next = toggleInlineWrap(value, from, to, "*", "斜体文字");
      break;
    case "code":
      next = applyCodeFormat(value, from, to);
      break;
    case "link":
      next = applyLinkFormat(value, from, to);
      break;
    default:
      next = { value, selectionStart: from, selectionEnd: to };
  }

  return clampResult(value, from, to, next, maxLength);
}
