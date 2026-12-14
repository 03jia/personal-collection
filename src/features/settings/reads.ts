import { readApi } from "@/lib/read-api";
import type { AiSettings } from "./types";

export function readAiSettings(expectedUserId: string) {
  return readApi<{ ok: true; value: AiSettings }>("/api/settings", { expectedUserId });
}
