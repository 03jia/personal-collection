"use client";

import { useState, type RefObject } from "react";
import { toast } from "sonner";
import { notifyFailure } from "@/lib/action-feedback";
import {
  BookmarkImportError,
  MAX_IMPORT_FILE_BYTES,
  parseBookmarkFile,
  type ImportPreview,
} from "./bookmark-import";
import { checkExistingUrls, readLocalBookmarks } from "./reads";

export type Source = { id: string; browser: string; profile: string };

type Options = {
  reset: () => void;
  inputRef: RefObject<HTMLInputElement | null>;
  setFileName: (name: string) => void;
  setFileSize: (size: number) => void;
  setExisting: (existing: number) => void;
  setPreview: (preview: ImportPreview | null) => void;
  setSelected: (selected: Set<string>) => void;
  setPhase: (phase: "preview") => void;
};

export function useBookmarkImportFile({
  reset,
  inputRef,
  setFileName,
  setFileSize,
  setExisting,
  setPreview,
  setSelected,
  setPhase,
}: Options) {
  const [reading, setReading] = useState(false);

  async function load(name: string, size: number, text: string) {
    setReading(true);
    try {
      const parsed = parseBookmarkFile(name, text);
      const result = await checkExistingUrls(parsed.entries.map((entry) => entry.url));
      if (!result.ok) {
        notifyFailure(result);
        return;
      }

      const seen = new Set(result.existing);
      const entries = parsed.entries.filter((entry) => !seen.has(entry.url));
      setFileName(name);
      setFileSize(size);
      setExisting(parsed.entries.length - entries.length);
      setPreview({ ...parsed, entries, valid: entries.length });
      setSelected(new Set(entries.map((entry) => entry.url)));
      setPhase("preview");
    } catch (error) {
      if (inputRef.current) inputRef.current.value = "";
      toast.error(error instanceof BookmarkImportError ? error.message : "读取文件失败");
    } finally {
      setReading(false);
    }
  }

  async function handleFile(file: File | null) {
    if (!file) return;
    reset();
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      toast.error("文件超过 5MB，请先精简书签后再导入");
      if (inputRef.current) inputRef.current.value = "";
      return;
    }
    await load(file.name, file.size, await file.text());
  }

  async function handleLocal(source: Source) {
    reset();
    setReading(true);
    try {
      const result = await readLocalBookmarks(source.id);
      if (!result.ok) {
        notifyFailure(result);
        return;
      }
      setReading(false);
      await load(result.name, result.text.length, result.text);
    } finally {
      setReading(false);
    }
  }

  return { reading, handleFile, handleLocal };
}
