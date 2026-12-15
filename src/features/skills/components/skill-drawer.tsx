"use client";

import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowUpRightIcon, CloseIcon, CopyIcon } from "@/components/icons";
import { Confirm } from "@/components/confirm";
import { useDialogLayer } from "@/components/dialog-layer";
import { notifyFailure } from "@/lib/action-feedback";
import { copyText } from "@/lib/clipboard";
import { formatCount } from "@/lib/format";
import { isSafeGithubRepository, isSafeSkillUrl } from "@/lib/skill-url";
import { cn } from "@/lib/utils";
import type { Bookmark, Folder } from "@/server/db/bookmarks";
import { generateSkillIntroAction } from "@/features/settings/actions";
import { NoteField } from "@/features/settings/components/note-field";
import { saveSkillAction, updateSavedSkillAction } from "../actions";
import { createFolderAction } from "@/features/sites/actions";
import { clearCollectionCache } from "@/features/collection/components/collection-cache";
import { FolderDialog } from "@/features/collection/components/folder-dialog";
import { FolderPicker } from "@/features/collection/components/folder-picker";
import { useSavedSkillMarkdown, type SavedSkillDetail } from "./use-saved-skill-markdown";

export type SkillDetailData = {
  source: string;
  skillId: string;
  name: string;
  summary: string | null;
  installCommand: string | null;
  installs: number | null;
  stars: string | null;
  firstSeen: string | null;
  repository: string | null;
  skillMd: string | null;
  detailUrl: string;
  partial: boolean;
};

export type SkillDrawerState = {
  detail: SkillDetailData;
  existing: { id: string; folderId: string | null; tags: string[]; note: string | null } | null;
  library?: SavedSkillDetail;
};

type Props = {
  detail: SkillDetailData;
  folders: Folder[];
  suggestions: string[];
  existing: { id: string; folderId: string | null; tags: string[]; note: string | null } | null;
  library?: SavedSkillDetail;
  onClose: () => void;
  onSaved?: (bookmark: Bookmark) => void;
  onFolderChanged?: () => void;
};

export function SkillDrawer({ detail, folders, suggestions, existing, library, onClose, onSaved, onFolderChanged }: Props) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const backdropDownRef = useRef(false);
  const detailHref = isSafeSkillUrl(detail.detailUrl) ? detail.detailUrl : undefined;
  const repositoryHref =
    detail.repository && isSafeGithubRepository(detail.repository) ? detail.repository : undefined;
  const initialFolderId = existing?.folderId ?? "";
  const initialTags = existing?.tags ?? [];
  const initialNote = existing?.note ?? "";
  const [folderId, setFolderId] = useState(initialFolderId);
  const [tags, setTags] = useState<string[]>(initialTags);
  const [tagDraft, setTagDraft] = useState("");
  const [note, setNote] = useState(initialNote);
  const [saving, setSaving] = useState(false);
  const [generatingNote, setGeneratingNote] = useState(false);
  const [aiConfirmOpen, setAiConfirmOpen] = useState(false);
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderParent, setNewFolderParent] = useState("");
  const markdown = useSavedSkillMarkdown(library);
  const skillMd = library ? markdown.skillMd : detail.skillMd;

  const isDirty =
    folderId !== initialFolderId ||
    note !== initialNote ||
    tagDraft.trim() !== "" ||
    tags.length !== initialTags.length ||
    tags.some((item, index) => item !== initialTags[index]);

  function requestClose() {
    if (saving) return;
    if (isDirty) {
      setDiscardConfirmOpen(true);
      return;
    }
    onClose();
  }

  useDialogLayer(panelRef, { onEscape: saving ? undefined : requestClose });

  function addTag(raw: string) {
    const value = raw.trim().slice(0, 20);
    if (!value || tags.includes(value) || tags.length >= 8) return;
    setTags([...tags, value]);
    setTagDraft("");
  }

  async function copyCommand() {
    if (!detail.installCommand) return toast.error("这个技能没有提供安装命令");
    const copied = await copyText(detail.installCommand);
    if (copied) toast.success("安装命令已复制");
    else toast.error("复制失败，请手动选择命令文本复制");
  }

  async function copySkillMd() {
    if (!skillMd) return toast.error("没有可复制的 SKILL.md");
    const copied = await copyText(skillMd);
    if (copied) toast.success("SKILL.md 已复制");
    else toast.error("复制失败，请手动选择文本复制");
  }

  async function createFolder(rawName: string) {
    const result = await createFolderAction("skill", rawName, newFolderParent || null);
    if (!result.ok) return result;
    setFolderId(result.id);
    setCreatingFolder(false);
    toast.success("文件夹已创建并选中");
    clearCollectionCache();
    onFolderChanged?.();
    return result;
  }

  async function runAiNote() {
    setGeneratingNote(true);
    const result = await generateSkillIntroAction({
      source: detail.source,
      skillId: detail.skillId,
    });
    setGeneratingNote(false);
    if (!result.ok) return notifyFailure(result);
    setNote(result.value ?? "");
    toast.success("备注已生成，可继续修改");
  }

  function handleAiNote() {
    if (note.trim()) {
      setAiConfirmOpen(true);
      return;
    }
    void runAiNote();
  }

  async function handleSave() {
    if (saving || markdown.expired) return;
    setSaving(true);
    const input = {
      folderId: folderId || null,
      tagNames: tags,
      note,
    };
    const result = await (library
      ? updateSavedSkillAction(library.id, input)
      : saveSkillAction({ ...input, detail })
    ).catch(() => ({ ok: false as const, message: "保存失败，请重试" }));
    setSaving(false);
    if (!result.ok) return notifyFailure(result);

    toast.success(existing ? "快照已更新" : "已保存到我的 Skills");
    if (!onSaved) clearCollectionCache();
    onSaved?.(result.bookmark);
    onClose();
  }

  return (
    <div
      className="drawer-backdrop fade-in fixed inset-0 z-50 flex justify-end"
      onPointerDown={(event) => {
        backdropDownRef.current = event.target === event.currentTarget;
      }}
      onPointerCancel={() => {
        backdropDownRef.current = false;
      }}
      onClick={(event) => {
        const startedOnBackdrop = backdropDownRef.current;
        backdropDownRef.current = false;
        if (creatingFolder || aiConfirmOpen || discardConfirmOpen || saving) return;
        if (startedOnBackdrop && event.target === event.currentTarget) {
          requestClose();
        }
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="drawer drawer-in"
      >
        <div className="flex items-start justify-between gap-5 border-b border-border px-6 py-5 sm:px-8 sm:py-6">
          <div className="min-w-0">
            <p className="section-label">Skill detail</p>
            <div className="mt-2 flex items-center gap-2.5">
              <h2 id={titleId} className="modal-title truncate">
                {detail.name}
              </h2>
              {detail.partial && (
                <span className="shrink-0 rounded-full border border-accent/30 bg-accent/10 px-2.5 py-0.5 text-[10.5px] text-accent">
                  信息不完整
                </span>
              )}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11.5px] text-muted">
              <span className="truncate">{detail.source}</span>
              <span className="opacity-40">·</span>
              <a
                href={detailHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 underline-offset-4 hover:text-ink hover:underline"
              >
                skills.sh
                <ArrowUpRightIcon size={11} />
              </a>
            </div>
          </div>
          <button
            type="button"
            aria-label="关闭"
            disabled={saving}
            onClick={requestClose}
            className="icon-button shrink-0"
          >
            <CloseIcon size={17} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto lg:grid lg:grid-cols-[minmax(0,1fr)_25rem] lg:overflow-hidden">
          {/* 移动端先显示可填写项，桌面端固定在右栏。 */}
          <div className="flex flex-col border-b border-border px-6 pt-6 sm:px-8 lg:order-2 lg:min-h-0 lg:overflow-y-auto lg:border-b-0 lg:border-l lg:px-5 lg:pt-6">
            <div className="grid gap-4 sm:grid-cols-[11rem_minmax(0,1fr)] lg:grid-cols-1">
              <div className="flex flex-col gap-2">
                <span className="form-label mb-0">文件夹</span>
                <div className="flex items-center gap-2">
                  <FolderPicker
                    folders={folders}
                    value={folderId || null}
                    onChange={(id) => setFolderId(id ?? "")}
                    disabled={saving}
                    triggerClassName="h-10 min-w-0 flex-1"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setNewFolderParent(folderId);
                      setCreatingFolder(true);
                    }}
                    disabled={saving}
                    className="btn btn-secondary h-10 shrink-0 px-3 text-[12.5px]"
                  >
                    新建
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <span className="form-label mb-0">标签</span>
                <div className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-control border border-border bg-bg px-2.5 py-1.5">
                  {tags.map((tag) => (
                    <span key={tag} className="tag h-6 gap-1 bg-surface px-2 text-[11px]">
                      {tag}
                      <button
                        type="button"
                        aria-label={`移除标签 ${tag}`}
                        onClick={() => setTags(tags.filter((item) => item !== tag))}
                        className="text-muted hover:text-ink"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                  {tags.length < 8 && (
                    <input
                      value={tagDraft}
                      onChange={(event) => setTagDraft(event.target.value)}
                      onKeyDown={(event) => {
                        // 中文输入法用回车确认候选词时也会触发 keydown，此时不该添加标签
                        if (event.nativeEvent.isComposing) return;
                        if (event.key === "Enter" || event.key === ",") {
                          event.preventDefault();
                          addTag(tagDraft);
                        }
                        if (event.key === "Backspace" && !tagDraft && tags.length > 0) {
                          setTags(tags.slice(0, -1));
                        }
                      }}
                      placeholder={tags.length < 8 ? "输入后按回车添加" : ""}
                      className="h-6 min-w-[5rem] flex-1 bg-transparent text-[12.5px] outline-none placeholder:text-muted/55"
                    />
                  )}
                </div>
                <p className="text-[11px] text-muted/70">
                  输入后按回车添加，每个收藏最多 8 个标签。
                </p>
                {suggestions.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {suggestions
                      .filter((item) => !tags.includes(item))
                      .slice(0, 6)
                      .map((item) => (
                        <button
                          key={item}
                          type="button"
                          onClick={() => addTag(item)}
                          className="chip h-6 px-2 text-[11px]"
                        >
                          + {item}
                        </button>
                      ))}
                  </div>
                )}
              </div>
            </div>

            <div className="mt-4">
              <NoteField
                value={note}
                onChange={setNote}
                onGenerate={handleAiNote}
                generating={generatingNote}
                placeholder="备注：准备用这个技能做什么"
                hint="点击右下角图标，让 AI 根据 SKILL.md 提炼功能；结果只填入本框，不会自动保存。"
              />
            </div>

            <div className="sticky bottom-0 mt-4 -mx-6 flex justify-end border-t border-border bg-surface px-6 py-4 sm:-mx-8 sm:px-8 lg:-mx-5 lg:px-5">
              <button
                type="button"
                onClick={handleSave}
                disabled={saving || markdown.expired}
                className="btn btn-primary shrink-0 disabled:opacity-50"
              >
                {saving ? "保存中…" : existing ? "保存修改" : "保存到我的 Skills"}
              </button>
            </div>
          </div>

          <div className="scroll-area px-6 py-6 sm:px-8 sm:py-7 lg:order-1 lg:min-h-0 lg:overflow-y-auto">
          <div className="grid grid-cols-2 gap-2.5">
            <MetaCell
              label="Installs"
              value={detail.installs != null ? formatCount(detail.installs) : "—"}
            />
            <MetaCell label="GitHub Stars" value={detail.stars ?? "—"} />
            <MetaCell label="First Seen" value={detail.firstSeen ?? "—"} />
            <MetaCell
              label="Repository"
              value={detail.repository ? detail.repository.replace("https://github.com/", "") : "—"}
              href={repositoryHref}
              wrap
            />
          </div>

          <section className="mt-7">
            <h3 className="section-label mb-2.5">安装命令</h3>
            {detail.installCommand ? (
              <div className="group flex items-center gap-3 rounded-[14px] border border-border bg-bg px-4 py-3.5 transition-colors hover:border-ink/25">
                <span className="font-mono text-[13px] text-muted/60">$</span>
                <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-[13px]">
                  {detail.installCommand}
                </code>
                <button
                  type="button"
                  onClick={copyCommand}
                  aria-label="复制安装命令"
                  className="icon-button icon-button-sm shrink-0"
                >
                  <CopyIcon size={14} />
                </button>
              </div>
            ) : (
              <p className="text-[13.5px] text-muted">没有提供安装命令，可在 skills.sh 查看。</p>
            )}
          </section>

          {detail.summary && (
            <section className="mt-7">
              <h3 className="section-label mb-2.5">简介</h3>
              <p className="whitespace-pre-line text-[14px] leading-[1.8] text-muted">
                {detail.summary}
              </p>
            </section>
          )}

          <section className="mt-8 border-t border-border pt-6">
            <div className="mb-2.5 flex items-center justify-between gap-3">
              <h3 className="section-label">SKILL.md</h3>
              {skillMd && (
                <button
                  type="button"
                  onClick={copySkillMd}
                  aria-label="复制 SKILL.md"
                  data-tip="复制"
                  className="tip-hint icon-button icon-button-sm shrink-0"
                >
                  <CopyIcon size={14} />
                </button>
              )}
            </div>
            {skillMd && (
              <pre className="whitespace-pre-wrap break-words rounded-[14px] border border-border bg-bg px-4 py-4 font-mono text-[12px] leading-[1.75] text-ink/90">
                {skillMd}
              </pre>
            )}
            {markdown.loading && (
              <p role="status" className="text-[13.5px] text-muted">正在读取 SKILL.md…</p>
            )}
            {markdown.error && (
              <div role="alert" className="text-[13.5px] text-muted">
                <p>{markdown.error}</p>
                <button type="button" className="btn btn-secondary btn-sm mt-2" onClick={markdown.retry}>
                  重试
                </button>
              </div>
            )}
            {!skillMd && !markdown.loading && !markdown.error && !markdown.expired && (
              <p className="text-[13.5px] text-muted">没有读到 SKILL.md，可保存后稍后刷新。</p>
            )}
          </section>
          </div>
        </div>
      </div>

      {creatingFolder && (
        <FolderDialog
          mode="create"
          hint="可选择上级文件夹，创建完成后自动选中。"
          parentPicker={
            <FolderPicker
              folders={folders}
              value={newFolderParent || null}
              onChange={(id) => setNewFolderParent(id ?? "")}
              ariaLabel="选择新建文件夹的上级"
              rootLabel="根目录"
            />
          }
          onCancel={() => setCreatingFolder(false)}
          onSubmit={createFolder}
        />
      )}

      {aiConfirmOpen && (
        <Confirm
          title="覆盖当前备注"
          message="AI 生成会替换备注中已有的内容。"
          confirmLabel="覆盖"
          danger={false}
          onCancel={() => setAiConfirmOpen(false)}
          onConfirm={() => {
            setAiConfirmOpen(false);
            void runAiNote();
          }}
        />
      )}

      {discardConfirmOpen && (
        <Confirm
          title="放弃未保存的修改？"
          message="关闭后，当前尚未保存的更改将会丢失。"
          cancelLabel="继续编辑"
          confirmLabel="放弃"
          danger
          onCancel={() => setDiscardConfirmOpen(false)}
          onConfirm={() => {
            setDiscardConfirmOpen(false);
            onClose();
          }}
        />
      )}
    </div>
  );
}

function MetaCell({
  label,
  value,
  href,
  wrap,
}: {
  label: string;
  value: string;
  href?: string;
  wrap?: boolean;
}) {
  const valueClass = cn(
    "mt-1.5 block font-mono text-[12.5px] leading-[1.5]",
    wrap ? "break-all" : "truncate",
  );

  return (
    <div className="rounded-[14px] border border-border bg-bg/45 px-4 py-3.5 transition-colors hover:border-ink/20">
      <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted/75">{label}</p>
      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(valueClass, "underline-offset-4 hover:underline")}
        >
          {value}
        </a>
      ) : (
        <p className={valueClass}>{value}</p>
      )}
    </div>
  );
}
