"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
  ArrowUpRightIcon,
  CloseIcon,
  CopyIcon,
  FolderIcon,
  PenIcon,
  TrashIcon,
} from "@/components/icons";
import { Modal } from "@/components/modal";
import { TagPill } from "@/components/tag-pill";
import { notifyFailure } from "@/lib/action-feedback";
import { copyText } from "@/lib/clipboard";
import { formatCardDate } from "@/lib/format";
import { safeHttpUrl, safeImageUrl, siteDomain } from "@/lib/validation";
import type { Bookmark } from "@/server/db/bookmarks";
import { FaviconPlate } from "./bookmark-card";

function DetailCover({ src }: { src: string }) {
  const [broken, setBroken] = useState(false);
  if (broken) return null;

  return (
    <div className="site-detail-cover">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
      />
    </div>
  );
}

export function SiteDetailDialog({
  item,
  folderName,
  onClose,
  onEdit,
  onDelete,
  onTag,
}: {
  item: Bookmark;
  folderName?: string;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onTag: (name: string) => void;
}) {
  const href = safeHttpUrl(item.url) ?? undefined;
  const coverUrl = safeImageUrl(item.coverUrl);
  const domain = siteDomain(item.url);
  const date = formatCardDate(item.createdAt);
  const summary = item.summary?.trim() || null;
  const note = item.note?.trim() || null;

  async function handleCopyUrl() {
    const ok = await copyText(item.url);
    if (ok) {
      toast.success("已复制链接");
    } else {
      notifyFailure({ message: "复制失败，请手动复制链接" });
    }
  }

  return (
    <Modal labelledBy="site-detail-title" className="modal-backdrop" onEscape={onClose}>
      <div className="modal-panel modal-panel--structured sheet-in site-detail-dialog">
        <header role="presentation" className="modal-header flex items-start justify-between gap-3">
          <div className="site-detail-head">
            <FaviconPlate item={item} />
            <div className="min-w-0 flex-1">
              <h2
                id="site-detail-title"
                className="modal-title wrap-anywhere"
                title={item.title}
              >
                {item.title}
              </h2>
              <div className="site-detail-meta">
                {domain && <span className="font-mono">{domain}</span>}
                {folderName && (
                  <span className="flex min-w-0 items-center gap-1">
                    <FolderIcon size={12} className="shrink-0" />
                    <span className="truncate">{folderName}</span>
                  </span>
                )}
                {date && <time dateTime={item.createdAt}>收藏于 {date}</time>}
              </div>
            </div>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="关闭"
            onClick={onClose}
          >
            <CloseIcon size={18} />
          </button>
        </header>

        <div className="modal-body site-detail-scroll" tabIndex={0} role="region" aria-label="网站详情">
          {coverUrl && <DetailCover key={coverUrl} src={coverUrl} />}

          {href ? (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="site-detail-url"
            >
              <span className="min-w-0 flex-1">{item.url}</span>
              <ArrowUpRightIcon size={14} className="shrink-0" />
            </a>
          ) : (
            <p className="site-detail-url">{item.url}</p>
          )}

          {summary && (
            <section>
              <h3 className="site-detail-section-label">简介</h3>
              <p className="site-detail-text">{summary}</p>
            </section>
          )}

          {note && (
            <section className="site-detail-note">
              <h3 className="site-detail-section-label">个人备注</h3>
              <p className="site-detail-text">{note}</p>
            </section>
          )}

          {item.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {item.tags.map((tag) => (
                <TagPill
                  key={tag}
                  variant="detail"
                  label={tag}
                  ariaLabel={`#${tag}`}
                  onClick={() => onTag(tag)}
                />
              ))}
            </div>
          )}
        </div>

        <footer role="presentation" className="modal-footer justify-start">
          {href && (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-primary"
            >
              <ArrowUpRightIcon size={14} />
              访问网站
            </a>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void handleCopyUrl()}
          >
            <CopyIcon size={14} />
            复制链接
          </button>
          <button
            type="button"
            className="btn btn-secondary ml-auto"
            onClick={onEdit}
          >
            <PenIcon size={14} />
            编辑
          </button>
          <button
            type="button"
            className="icon-button hover:text-accent"
            aria-label="删除"
            title="删除"
            onClick={onDelete}
          >
            <TrashIcon size={16} />
          </button>
        </footer>
      </div>
    </Modal>
  );
}
