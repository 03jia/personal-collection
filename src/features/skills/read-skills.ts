import { readApi } from "@/lib/read-api";
import type { SkillDetail, SkillSearchResult } from "./skills";

export type SkillSaveState = {
  id: string;
  folderId: string | null;
  tags: string[];
  note: string | null;
} | null;

const endpoint = "/api/skills";

export function readSkillSearch(expectedUserId: string, query: string) {
  return readApi<{ ok: true; results: SkillSearchResult[] }>(endpoint, {
    op: "search", expectedUserId, query,
  });
}

export function readSkillDetail(expectedUserId: string, source: string, skillId: string) {
  return readApi<{ ok: true; detail: SkillDetail }>(endpoint, {
    op: "detail", expectedUserId, source, skillId,
  });
}

export function readSkillSaveState(expectedUserId: string, source: string, skillId: string) {
  return readApi<{ ok: true; existing: SkillSaveState }>(endpoint, {
    op: "save-state", expectedUserId, source, skillId,
  });
}

export function readSavedSkillDetail(expectedUserId: string, id: string) {
  return readApi<{ ok: true; skillMd: string | null; updatedAt: string }>(endpoint, {
    op: "saved-detail",
    expectedUserId,
    id,
  });
}
