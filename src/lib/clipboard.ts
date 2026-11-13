/**
 * 复制文本：优先用 Clipboard API；非 HTTPS、没有权限或旧浏览器时退回临时文本框。
 * 返回是否真的复制成功，调用方据此给提示，而不是直接抛错。
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    try {
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      area.remove();
    }
  }
}
