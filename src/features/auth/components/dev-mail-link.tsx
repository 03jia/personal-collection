import { safeHttpUrl } from "@/lib/validation";

/** 开发模式下没有接真实发信，页面直接把邮件里的链接回显出来方便自测。 */
export function DevMailLink({ link, label = "打开链接" }: { link?: string | null; label?: string }) {
  const href = safeHttpUrl(link);
  if (!href) return null;
  return (
    <p className="mt-4 rounded-control border border-dashed border-border px-3.5 py-2.5 text-[12px] leading-relaxed text-muted">
      开发模式：邮件未真实发送，
      <a
        href={href}
        className="text-ink underline decoration-border underline-offset-4 hover:decoration-ink"
      >
        {label}
      </a>
      。
    </p>
  );
}
