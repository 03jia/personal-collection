import { afterEach, describe, expect, it, vi } from "vitest";
import { guard, isFolderNameTaken } from "./action-guard";

describe("guard", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("maps UNAUTHENTICATED without logging", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await guard(
      async () => {
        throw new Error("UNAUTHENTICATED");
      },
      { scope: "test" },
    );

    expect(result).toEqual({
      ok: false,
      code: "UNAUTHENTICATED",
      message: "登录状态已失效，请重新登录",
    });
    expect(error).not.toHaveBeenCalled();
  });

  it("maps DEMO_READ_ONLY without logging", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await guard(
      async () => {
        throw new Error("DEMO_READ_ONLY");
      },
      { scope: "test" },
    );

    expect(result).toEqual({
      ok: false,
      code: "DEMO_READ_ONLY",
      message: "演示模式仅支持浏览，无法保存修改",
    });
    expect(error).not.toHaveBeenCalled();
  });

  it("maps folder name conflicts without logging", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    const byIndex = await guard(
      async () => {
        throw new Error(
          'duplicate key value violates unique constraint "folders_user_kind_parent_name_unique"',
        );
      },
      { scope: "test" },
    );
    const bySentinel = await guard(
      async () => {
        throw new Error("FOLDER_NAME_TAKEN");
      },
      { scope: "test" },
    );

    expect(byIndex).toEqual({ ok: false, code: "FOLDER_NAME_TAKEN", message: "已存在同名文件夹" });
    expect(bySentinel).toEqual({
      ok: false,
      code: "FOLDER_NAME_TAKEN",
      message: "已存在同名文件夹",
    });
    expect(error).not.toHaveBeenCalled();
  });

  it("returns mapped messages without logging", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await guard(
      async () => {
        throw new Error("API Key 无效");
      },
      { scope: "settings", mapError: (caught) => (caught instanceof Error ? caught.message : null) },
    );

    expect(result).toEqual({ ok: false, message: "API Key 无效" });
    expect(error).not.toHaveBeenCalled();
  });

  it("logs unknown errors once and returns the fallback", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const failure = new Error("boom");

    const result = await guard(
      async () => {
        throw failure;
      },
      { scope: "sites" },
    );

    expect(result).toEqual({ ok: false, code: "UNKNOWN", message: "操作失败，请稍后重试" });
    expect(error).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith("[sites]", { code: "UNKNOWN" });
  });

  it("returns the value on success and supports a custom fallback", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(guard(async () => 42, { scope: "test" })).resolves.toBe(42);

    const result = await guard(
      async () => {
        throw new Error("network down");
      },
      { scope: "collection", fallbackMessage: "加载失败，请稍后重试" },
    );

    expect(result).toEqual({ ok: false, code: "UNKNOWN", message: "加载失败，请稍后重试" });
    expect(error).toHaveBeenCalledTimes(1);
  });

  it.each([true, false])("does not log private query data from an Error or thrown object (%s)", async (asError) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const data = {
      message: "Failed query: insert into memos; params: PRIVATE-MEMO https://private.example",
      query: "insert into memos (body) values ($1)",
      params: ["PRIVATE-MEMO"],
      cause: new Error("PRIVATE-CAUSE"),
    };
    const thrown = asError ? Object.assign(new Error(data.message), data) : data;
    const result = await guard(async () => { throw thrown; }, { scope: "memos.create" });
    expect(log).toHaveBeenCalledExactlyOnceWith("[memos.create]", { code: "UNKNOWN" });
    expect(result).toEqual({ ok: false, code: "UNKNOWN", message: "操作失败，请稍后重试" });
    expect(JSON.stringify([log.mock.calls, result])).not.toMatch(/PRIVATE|insert into|params|private\.example/);
  });
});

describe("isFolderNameTaken", () => {
  it("recognizes the folder index name and the sentinel message", () => {
    expect(isFolderNameTaken(new Error("folders_user_kind_parent_name_unique"))).toBe(true);
    expect(isFolderNameTaken(new Error("folders_user_root_name_unique"))).toBe(true);
    expect(isFolderNameTaken(new Error("FOLDER_NAME_TAKEN"))).toBe(true);
    expect(isFolderNameTaken(new Error("something else"))).toBe(false);
    expect(isFolderNameTaken("FOLDER_NAME_TAKEN")).toBe(false);
  });
});
