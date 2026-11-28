"use client";

export function SettingsDataTab() {
  return (
    <div className="mt-5 space-y-2">
      <p className="text-[12.5px] leading-relaxed text-muted">
        下载当前账号的全部收藏与随记，作为离线备份。导出不包含 AI 账户与 API Key。
      </p>

      <a
        href="/api/export?format=json"
        className="flex items-center justify-between gap-3 rounded-[14px] border border-border bg-bg/30 px-4 py-3.5 transition-colors hover:border-ink/25 hover:bg-bg/60"
      >
        <span className="min-w-0">
          <span className="block text-[13px] font-medium">完整备份（JSON）</span>
          <span className="mt-0.5 block text-[11.5px] text-muted">
            网站与 Skills 的全部字段、文件夹、标签、备注，以及全部随记。
          </span>
        </span>
        <span className="btn btn-secondary btn-sm shrink-0">下载</span>
      </a>

      <a
        href="/api/export?format=html"
        className="flex items-center justify-between gap-3 rounded-[14px] border border-border bg-bg/30 px-4 py-3.5 transition-colors hover:border-ink/25 hover:bg-bg/60"
      >
        <span className="min-w-0">
          <span className="block text-[13px] font-medium">浏览器书签（HTML）</span>
          <span className="mt-0.5 block text-[11.5px] text-muted">
            保留文件夹层级，可导入 Chrome、Edge 或 Safari；只含网站收藏。
          </span>
        </span>
        <span className="btn btn-secondary btn-sm shrink-0">下载</span>
      </a>
    </div>
  );
}
