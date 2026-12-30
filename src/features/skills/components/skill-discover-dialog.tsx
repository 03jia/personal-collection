"use client";

import { useId, useRef, useState } from "react";
import { CloseIcon, SearchIcon } from "@/components/icons";
import { Modal } from "@/components/modal";
import type { Bookmark } from "@/server/db/bookmarks";
import { SkillDiscovery } from "./skill-discovery";
import { validSkillQuery } from "../search";
import type { SkillDrawerState } from "./skill-drawer";

/**
 * 「发现 Skills」搜索模态框（布局重构步骤 5）。搜索、历史、结果与查看详情沿用 SkillDiscovery；
 * 关键词只在框内输入，回车或点放大镜才请求；每次打开输入框为空。按需加载，只在打开时挂载。
 */
export function SkillDiscoverDialog({
  userId,
  library,
  savedExternalIds,
  onOpenDetail,
  onClose,
}: {
  userId: string;
  library?: Bookmark[];
  savedExternalIds: string[];
  onOpenDetail: (drawer: SkillDrawerState) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState("");
  const [request, setRequest] = useState<{ keyword: string; id: number } | null>(null);

  function submit(keyword: string) {
    const next = keyword.trim();
    if (!validSkillQuery(next)) return;
    setDraft(next);
    setRequest({ keyword: next, id: Date.now() });
  }

  return (
    <Modal labelledBy={titleId} className="modal-backdrop" onEscape={onClose} initialFocus={inputRef}>
      <button
        type="button"
        aria-label="关闭发现遮罩"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 cursor-default"
      />
      <div className="modal-panel sheet-in discover-dialog relative">
        <div className="discover-dialog-head">
          <div className="min-w-0">
            <h2 id={titleId} className="modal-title">发现 Skills</h2>
            <p className="modal-hint">搜索 skills.sh，保存安装命令、仓库与 SKILL.md 快照。</p>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭发现" className="icon-button -mr-1 -mt-1 shrink-0">
            <CloseIcon size={16} />
          </button>
        </div>

        <form
          role="search"
          className="discovery-search"
          onSubmit={(event) => {
            event.preventDefault();
            submit(draft);
          }}
        >
          <div className="relative min-w-0 flex-1">
            <button
              type="submit"
              aria-label="搜索"
              disabled={!validSkillQuery(draft)}
              className="absolute left-4 top-1/2 -translate-y-1/2 text-muted transition-colors hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
            >
              <SearchIcon size={18} />
            </button>
            <input
              ref={inputRef}
              type="search"
              enterKeyHint="search"
              value={draft}
              maxLength={120}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if ((event.nativeEvent.isComposing || event.keyCode === 229) && event.key === "Enter") {
                  event.preventDefault();
                  return;
                }
                // 有内容时 Esc 只清空输入，不关闭弹窗（层栈跳过已处理的事件）。
                if (event.key !== "Escape" || !draft) return;
                event.preventDefault();
                setDraft("");
              }}
              placeholder="输入技能关键词，例如 brainstorming"
              aria-label="搜索 skills.sh"
              className="discovery-input"
            />
          </div>
        </form>

        <SkillDiscovery
          userId={userId}
          library={library}
          savedExternalIds={savedExternalIds}
          request={request}
          draft={draft}
          onPickKeyword={submit}
          onOpenDetail={onOpenDetail}
        />
      </div>
    </Modal>
  );
}
