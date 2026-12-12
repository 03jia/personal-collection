"use client";

import { useId } from "react";
import { CloseIcon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { CollectionDirectory } from "./collection-directory";
import type { SidebarConfig } from "./collection-sidebar";

export function MobileDirectorySheet({ sidebar, onClose }: {
  sidebar: SidebarConfig;
  onClose: () => void;
}) {
  const titleId = useId();
  return (
    <Modal labelledBy={titleId} onEscape={onClose} className="mobile-directory-layer fixed inset-0 z-[70] flex items-end md:items-start md:justify-center md:pt-[76px]">
      <button type="button" aria-label="关闭目录遮罩" onClick={onClose} className="absolute inset-0 bg-ink/35 backdrop-blur-sm" tabIndex={-1} />
      <section className="mobile-directory-sheet sheet-in relative flex w-full flex-col bg-surface shadow-float md:w-[min(26rem,calc(100vw-32px))]">
        <header className="flex shrink-0 items-center justify-between border-b border-border pb-3 mb-3">
          <h2 id={titleId} className="text-base font-medium">目录</h2>
          <button type="button" className="icon-button" aria-label="关闭目录" onClick={onClose}><CloseIcon size={20} /></button>
        </header>
        <CollectionDirectory config={sidebar} onNavigate={onClose} mobile />
      </section>
    </Modal>
  );
}
