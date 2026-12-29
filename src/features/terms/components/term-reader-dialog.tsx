"use client";

import { CloseIcon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { formatRelativeTime } from "@/lib/format";
import { parseTermMeta } from "@/lib/term-meta";
import type { Bookmark } from "@/server/db/bookmarks";
import { TermActions, TermTags, type TermControls } from "./term-controls";

export function TermReaderDialog({ term, domain, controls, onSearch, onClose }: {
  term: Bookmark;
  domain: string;
  controls: TermControls;
  onSearch: (value: string) => void;
  onClose: () => void;
}) {
  const meta = parseTermMeta(term.meta);
  const notes = [
    ["适用场景", meta.whenToUse], ["注意事项", meta.caution],
    ["实践案例", meta.example], ["口语别名", meta.aliases?.join("、")],
  ].filter(([, text]) => text);

  return <Modal labelledBy="term-reader-title" className="modal-backdrop" onEscape={onClose}>
    <div className="modal-panel sheet-in prompt-dialog term-dialog term-reader">
      <header>
        <div className="min-w-0">
          <h2 className="term-name" id="term-reader-title">{term.title}</h2>
          {meta.en && <p className="term-en">{meta.en}</p>}
        </div>
        <button type="button" className="icon-button" aria-label="关闭" onClick={onClose}><CloseIcon size={18} /></button>
      </header>
      <div className="prompt-scroll wrap-anywhere" tabIndex={0} role="region" aria-label="术语详情">
        <div className="term-context">
          <span className="term-badge" title={domain}>{domain}</span>
          <TermTags term={term} onTag={controls.onTag} />
        </div>
        <p className="term-summary">{term.summary}</p>
        <section className="term-instruction">
          <h3 className="form-label">AI 指令</h3>
          <p>{term.note}</p>
        </section>
        {(notes.length > 0 || !!meta.related?.length) && <dl className="term-notes">
          {notes.map(([label, text]) => <div key={label}>
            <dt>{label}</dt>
            <dd className="whitespace-pre-wrap">{text}</dd>
          </div>)}
          {!!meta.related?.length && <div>
            <dt>相关术语</dt>
            <dd className="term-tags">{meta.related.map(name =>
              <button key={name} type="button" onClick={() => onSearch(name)}>{name}</button>)}</dd>
          </div>}
        </dl>}
        <time dateTime={term.updatedAt}>更新于 {formatRelativeTime(term.updatedAt)}</time>
      </div>
      <footer><TermActions term={term} controls={controls} mode="reader" /></footer>
    </div>
  </Modal>;
}
