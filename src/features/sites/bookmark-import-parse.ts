"use client";

import { useRef, useState, type RefObject } from "react";
import { toast } from "sonner";
import { notifyFailure } from "@/lib/action-feedback";
import {
  BookmarkImportError,
  MAX_IMPORT_FILE_BYTES,
  parseBookmarkFile,
  type ImportPreview,
} from "./bookmark-import";
import { checkExistingUrls } from "./reads";

type Options = {
  userId: string;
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
  userId,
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
  const busy = useRef(false);

  async function handleFile(file: File | null) {
    if (!file || busy.current) return;
    if (inputRef.current) inputRef.current.value = "";
    reset();
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      toast.error("文件超过 5MB，请先精简书签后再导入");
      return;
    }
    busy.current = true;
    setReading(true);
    try {
      const parsed = parseBookmarkFile(file.name, await file.text());
      const result = await checkExistingUrls(userId, parsed.entries.map((entry) => entry.url));
      if (!result.ok) {
        notifyFailure(result);
        return;
      }

      const seen = new Set(result.existing);
      const entries = parsed.entries.filter((entry) => !seen.has(entry.url));
      setFileName(file.name);
      setFileSize(file.size);
      setExisting(parsed.entries.length - entries.length);
      setPreview({ ...parsed, entries, valid: entries.length });
      setSelected(new Set(entries.map((entry) => entry.url)));
      setPhase("preview");
    } catch (error) {
      notifyFailure({ message: error instanceof BookmarkImportError ? error.message : "读取文件失败，请重新选择文件" });
    } finally {
      busy.current = false;
      setReading(false);
    }
  }

  return { reading, handleFile };
}
