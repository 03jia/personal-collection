// 与数据库 ILIKE '%关键词%' 对齐。按 % 拆成顺序查找的片段，避免连续通配符回溯。
export function keywordMatcher(keyword: string) {
  // 常用汉字与数字没有大小写或通配符语义，直接按字面查找。
  if (/^[\u4e00-\u9fff0-9 ]+$/.test(keyword)) {
    return (value: unknown) => typeof value === "string" && value.includes(keyword);
  }
  const pattern = `%${keyword}%`;
  const parts: RegExp[] = [];
  let fragment = "";
  let escaped = false;
  for (const ch of pattern) {
    if (!escaped && ch === "\\") {
      escaped = true;
      continue;
    }
    if (!escaped && ch === "%") {
      if (fragment) parts.push(new RegExp(fragment, "isu"));
      fragment = "";
    } else {
      fragment += !escaped && ch === "_" ? "." : ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }
    escaped = false;
  }
  if (fragment) parts.push(new RegExp(fragment + "$", "isu"));
  if (parts.length === 1) {
    const part = parts[0];
    return (value: unknown) => typeof value === "string" && part.test(value);
  }
  return (value: unknown) => {
    if (typeof value !== "string") return false;
    let start = 0;
    for (const part of parts) {
      const match = part.exec(value.slice(start));
      if (!match) return false;
      start += match.index + match[0].length;
    }
    return true;
  };
}
