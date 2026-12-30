import { beforeEach, expect, it, vi } from "vitest";
import { requirePageUser } from "@/features/auth/actions";
import SavePage from "./page";

vi.mock("@/features/auth/actions", () => ({ requirePageUser: vi.fn(async () => ({ id: "owner" })) }));
vi.mock("@/features/sites/components/quick-save", () => ({ QuickSave: () => null }));
vi.mock("@/server/db/folders", () => ({ listFolders: async () => [] }));
vi.mock("@/server/db/tags", () => ({ listTags: async () => [] }));

beforeEach(() => vi.clearAllMocks());

it("never silently truncates a long address to a different, valid-looking URL", async () => {
  const url = "https://example.test/" + "x".repeat(2000);
  const view = await SavePage({ searchParams: Promise.resolve({ url }) });
  expect(view.props.url).toBe(url);
  expect(requirePageUser).toHaveBeenCalledWith("/save?reenter=1");
});

it("keeps the complete link when only the title exceeds the sign-in return path limit", async () => {
  const url = "https://example.test/page?a=1&b=2";
  const title = "长".repeat(120);
  const view = await SavePage({ searchParams: Promise.resolve({ url, title }) });
  expect(view.props.title).toBe(title);
  expect(requirePageUser).toHaveBeenCalledWith("/save?url=" + encodeURIComponent(url));
});

it("asks for the address again if it would be cut off while signing in", async () => {
  const view = await SavePage({ searchParams: Promise.resolve({ reenter: "1" }) });
  expect(view.props.reenter).toBe(true);
  expect(view.props.url).toBe("");
});
