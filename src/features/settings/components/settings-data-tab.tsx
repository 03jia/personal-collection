"use client";

export function SettingsDataTab({ userId }: { userId: string }) {
  return (
    <div className="space-y-3">
      <p className="text-[12.5px] leading-relaxed text-muted">
        仅导出已同步的数据，不含草稿、头像、AI 账户或 API Key。待上传的随记请在「随记」页同步或单独备份。下载文件含私人内容，请妥善保管。
      </p>

      <a
        href={`/api/export?format=json&expectedUserId=${encodeURIComponent(userId)}`}
        className="flex items-center justify-between gap-3 rounded-[14px] border border-border bg-bg/30 px-4 py-3.5 transition-colors hover:border-ink/25 hover:bg-bg/60"
      >
        <span className="min-w-0">
          <span className="block text-[13px] font-medium">完整备份（JSON）</span>
          <span className="mt-0.5 block text-[11.5px] text-muted">
            含网站、Skills、Prompts、术语、文件夹、标签、备注和已同步随记。暂不支持整库导回。
          </span>
        </span>
        <span className="btn btn-secondary btn-sm shrink-0">下载</span>
      </a>

      <a
        href={`/api/export?format=html&expectedUserId=${encodeURIComponent(userId)}`}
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
