"use client";

import { CloseIcon, CopyIcon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { formatRelativeTime } from "@/lib/format";
import { parseTermMeta } from "@/lib/term-meta";
import type { Bookmark } from "@/server/db/bookmarks";
import { copyInstruction, TermActions, TermTags, type TermControls } from "./term-controls";

export function TermReaderDialog({ term, domain, controls, onSearch, onClose }: {
  term: Bookmark;
  domain: string;
  controls: TermControls;
  onSearch: (value: string) => void;
  onClose: () => void;
}) {
  const meta = parseTermMeta(term.meta);
  return <Modal labelledBy="term-reader-title" className="modal-backdrop" onEscape={onClose}>
    <div className="modal-panel sheet-in prompt-dialog term-dialog">
      <header>
        <h2 className="modal-title line-clamp-2 wrap-anywhere" id="term-reader-title">{term.title}</h2>
        <button type="button" className="icon-button" aria-label="关闭" onClick={onClose}><CloseIcon size={18} /></button>
      </header>
      <div className="prompt-scroll space-y-4 wrap-anywhere" tabIndex={0} role="region" aria-label="术语详情">
        {meta.en && <p className="term-en">{meta.en}</p>}
        <div className="prompt-meta">
          <span>{domain}</span><time dateTime={term.updatedAt}>更新于 {formatRelativeTime(term.updatedAt)}</time>
        </div>
        <TermTags term={term} onTag={controls.onTag} />
        <div><h3 className="form-label">通俗解释</h3><p>{term.summary}</p></div>
        <div className="term-instruction">
          <div className="flex items-center justify-between">
            <h3 className="form-label">AI 指令</h3>
            <button className="icon-button" type="button" aria-label="复制指令原文" onClick={() => copyInstruction(term.note ?? "")}><CopyIcon /></button>
          </div>
          <p>{term.note}</p>
        </div>
        {Object.entries({
          适用场景: meta.whenToUse, 注意事项与代价: meta.caution,
          口语别名: meta.aliases?.join("、"), 我的实践案例: meta.example,
        }).map(([label, text]) => text && <div key={label}>
          <h3 className="form-label">{label}</h3><p className="whitespace-pre-wrap">{text}</p>
        </div>)}
        {!!meta.related?.length && <div>
          <h3 className="form-label">相关术语</h3>
          <div className="term-tags">{meta.related.map(name =>
            <button key={name} type="button" className="chip" onClick={() => onSearch(name)}>
              <span className="truncate">{name}</span>
            </button>)}</div>
        </div>}
      </div>
      <footer><TermActions term={term} controls={controls} mode="reader" /></footer>
    </div>
  </Modal>;
}
