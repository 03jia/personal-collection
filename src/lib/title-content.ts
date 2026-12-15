export const MIN_TITLE_CONTENT_CHARS = 8;
export const MAX_TITLE_CONTENT = 6000;

export function titleContent(content: string) {
  return content.trim().replace(/\s+/g, " ").slice(0, MAX_TITLE_CONTENT);
}

export function titleContentError(content: string) {
  if (Array.from(titleContent(content).replace(/\s/g, "")).length < MIN_TITLE_CONTENT_CHARS) {
    return `正文内容太短，请补充到至少 ${MIN_TITLE_CONTENT_CHARS} 个非空白字符后再提取标题`;
  }
}
