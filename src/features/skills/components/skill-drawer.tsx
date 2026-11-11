"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowUpRightIcon, CloseIcon, CopyIcon } from "@/components/icons";
import { cn } from "@/lib/utils";
import { formatCount } from "@/lib/format";
import type { Folder } from "@/server/db/bookmarks";
import { saveSkillAction } from "../actions";
import { folderRowsInTreeOrder } from "@/features/sites/components/folder-rail";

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

type Props = {
  detail: SkillDetailData;
  folders: Folder[];
  suggestions: string[];
  existing: { id: string; folderId: string | null; tags: string[]; note: string | null } | null;
  onClose: () => void;
  onSaved?: () => void;
};

const FIELD =
  "w-full rounded-control border border-border bg-bg px-3 text-[12.5px] outline-none transition-colors placeholder:text-muted/55 focus:border-ink/30";

export function SkillDrawer({ detail, folders, suggestions, existing, onClose, onSaved }: Props) {
  const router = useRouter();
  const [folderId, setFolderId] = useState(existing?.folderId ?? "");
  const [tags, setTags] = useState<string[]>(existing?.tags ?? []);
  const [tagDraft, setTagDraft] = useState("");
  const [note, setNote] = useState(existing?.note ?? "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function addTag(raw: string) {
    const value = raw.trim().slice(0, 20);
    if (!value || tags.includes(value) || tags.length >= 8) return;
    setTags([...tags, value]);
    setTagDraft("");
  }

  async function copyCommand() {
    if (!detail.installCommand) return toast.error("这个技能没有提供安装命令");
    await navigator.clipboard.writeText(detail.installCommand);
    toast.success("安装命令已复制");
  }

  async function handleSave() {
    setSaving(true);
    const result = await saveSkillAction({
      detail,
      folderId: folderId || null,
      tagNames: tags,
      note,
    });
    setSaving(false);
    if (!result.ok) return toast.error(result.message);

    toast.success(
      result.restored ? "已保存，并从归档恢复" : existing ? "快照已更新" : "已保存到我的 Skills",
    );
    onClose();
    onSaved?.();
    router.refresh();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-ink/25 backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${detail.name} 详情`}
        className="flex h-full w-full max-w-[44rem] flex-col border-l border-border bg-surface shadow-float"
      >
        <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="truncate text-[17px] font-semibold tracking-[-0.02em]">
                {detail.name}
              </h2>
              {detail.partial && (
                <span className="shrink-0 rounded-full border border-accent/30 bg-accent/10 px-2 py-0.5 text-[9.5px] text-accent">
                  信息不完整
                </span>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[10.5px] text-muted">
              <span className="truncate">{detail.source}</span>
              <span className="opacity-40">·</span>
              <a
                href={detail.detailUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 underline-offset-2 hover:text-ink hover:underline"
              >
                skills.sh
                <ArrowUpRightIcon size={9} />
              </a>
            </div>
          </div>
          <button
            type="button"
            aria-label="关闭"
            onClick={onClose}
            className="grid size-7 shrink-0 place-items-center rounded-[6px] text-muted transition-colors hover:bg-subtle hover:text-ink"
          >
            <CloseIcon size={13} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-control border border-border bg-border">
            <MetaCell
              label="Installs"
              value={detail.installs != null ? formatCount(detail.installs) : "—"}
            />
            <MetaCell label="GitHub Stars" value={detail.stars ?? "—"} />
            <MetaCell label="First Seen" value={detail.firstSeen ?? "—"} />
            <MetaCell
              label="Repository"
              value={detail.repository ? detail.repository.replace("https://github.com/", "") : "—"}
              href={detail.repository ?? undefined}
            />
          </div>

          <section className="mt-5">
            <h3 className="mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
              安装命令
            </h3>
            {detail.installCommand ? (
              <div className="flex items-center gap-2 rounded-control border border-border bg-bg px-3 py-2">
                <code className="min-w-0 flex-1 truncate font-mono text-[11.5px]">
                  {detail.installCommand}
                </code>
                <button
                  type="button"
                  onClick={copyCommand}
                  aria-label="复制安装命令"
                  className="grid size-7 shrink-0 place-items-center rounded-[5px] text-muted transition-colors hover:bg-subtle hover:text-ink"
                >
                  <CopyIcon size={12} />
                </button>
              </div>
            ) : (
              <p className="text-[12px] text-muted">没有提供安装命令，可在 skills.sh 查看。</p>
            )}
          </section>

          {detail.summary && (
            <section className="mt-5">
              <h3 className="mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
                简介
              </h3>
              <p className="whitespace-pre-line text-[12.5px] leading-[1.8] text-muted">
                {detail.summary}
              </p>
            </section>
          )}

          <section className="mt-6 border-t border-border pt-5">
            <h3 className="mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
              SKILL.md
            </h3>
            {detail.skillMd ? (
              <pre className="max-h-[26rem] overflow-auto whitespace-pre-wrap rounded-control border border-border bg-bg px-3 py-3 font-mono text-[11px] leading-[1.7] text-ink/90">
                {detail.skillMd}
              </pre>
            ) : (
              <p className="text-[12px] text-muted">没有读到 SKILL.md，可保存后稍后刷新。</p>
            )}
          </section>
        </div>

        <div className="border-t border-border bg-surface px-5 py-4 sm:px-6">
          <div className="grid gap-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
            <label className="flex flex-col gap-1.5">
              <span className="text-[10.5px] text-muted">文件夹</span>
              <select
                value={folderId}
                onChange={(event) => setFolderId(event.target.value)}
                className={cn(FIELD, "h-8")}
              >
                <option value="">未归档</option>
                {folderRowsInTreeOrder(folders).map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {"\u3000".repeat(folder.depth)}
                    {folder.name}
                  </option>
                ))}
              </select>
            </label>

            <div className="flex flex-col gap-1.5">
              <span className="text-[10.5px] text-muted">标签</span>
              <div className="flex min-h-8 flex-wrap items-center gap-1 rounded-control border border-border bg-bg px-2 py-1">
                {tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex h-5 items-center gap-1 rounded-full border border-border bg-surface px-1.5 text-[10.5px]"
                  >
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
                      if (event.key === "Enter" || event.key === ",") {
                        event.preventDefault();
                        addTag(tagDraft);
                      }
                      if (event.key === "Backspace" && !tagDraft && tags.length > 0) {
                        setTags(tags.slice(0, -1));
                      }
                    }}
                    placeholder={tags.length === 0 ? "输入后回车" : ""}
                    className="h-5 min-w-[5rem] flex-1 bg-transparent text-[11.5px] outline-none placeholder:text-muted/55"
                  />
                )}
              </div>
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
                        className="rounded-full border border-border px-1.5 text-[10px] text-muted transition-colors hover:border-ink/30 hover:text-ink"
                      >
                        {item}
                      </button>
                    ))}
                </div>
              )}
            </div>
          </div>

          <div className="mt-3 flex items-center gap-2">
            <input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={2000}
              placeholder="备注：准备用这个技能做什么"
              className={cn(FIELD, "h-8 flex-1")}
            />
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="h-8 shrink-0 rounded-control bg-ink px-3 text-[12px] font-medium text-bg disabled:opacity-50"
            >
              {saving ? "保存中…" : existing ? "保存修改" : "保存到我的 Skills"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function MetaCell({ label, value, href }: { label: string; value: string; href?: string }) {
  return (
    <div className="bg-surface px-3 py-2.5">
      <p className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted/80">{label}</p>
      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1 block truncate font-mono text-[11.5px] underline-offset-2 hover:underline"
        >
          {value}
        </a>
      ) : (
        <p className="mt-1 truncate font-mono text-[12px]">{value}</p>
      )}
    </div>
  );
}
