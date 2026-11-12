"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CheckIcon, CloseIcon, CopyIcon } from "@/components/icons";
import { Modal } from "@/components/modal";

export function BookmarkletDialog({ onClose }: { onClose: () => void }) {
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const base = `${window.location.origin}/save`;
    setCode(
      `javascript:(()=>{const u=encodeURIComponent(location.href),t=encodeURIComponent(document.title);window.open('${base}?url='+u+'&title='+t,'_blank')})()`,
    );
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      toast.success("一键保存代码已复制");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("复制失败，请手动选择代码");
    }
  }

  return (
    <Modal labelledBy="bookmarklet-dialog-title" className="modal-backdrop">
      <div
        className="flex h-full w-full items-end justify-center sm:items-center"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        <div className="modal-panel sheet-in max-w-[32rem]">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 id="bookmarklet-dialog-title" className="modal-title">
                一键保存
              </h2>
              <p className="modal-hint">
                把下面的代码保存成浏览器书签，在任何页面点击即可打开预填好的收藏页。
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭"
              className="icon-button -mr-1 -mt-1"
            >
              <CloseIcon size={16} />
            </button>
          </div>

          <ol className="mt-6 space-y-2.5 text-[13.5px] leading-relaxed text-muted">
            <li>1. 复制下面的代码。</li>
            <li>2. 新建一个书签，名称填「保存到收藏夹」，网址粘贴这段代码。</li>
            <li>3. 在任意网页点击该书签，保存页会预填当前标题与链接。</li>
          </ol>

          <div className="mt-5 rounded-xl border border-border bg-bg p-3">
            <code className="block max-h-36 overflow-auto break-all font-mono text-[11.5px] leading-relaxed text-muted">
              {code || "正在生成…"}
            </code>
          </div>

          <div className="modal-actions mt-6 flex justify-end gap-2 border-t border-border pt-5">
            <button type="button" onClick={onClose} className="btn btn-secondary">
              关闭
            </button>
            <button
              type="button"
              onClick={handleCopy}
              disabled={!code}
              className="btn btn-primary"
            >
              {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
              {copied ? "已复制" : "复制代码"}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
