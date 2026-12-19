import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getGistConfig, pullBackupFromGist, pushBackupToGist } from "../cloud-sync";
import { exportTrackerJson, resetTrackerCache, setItemStatus } from "../tracker";

function makeMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(k: string) {
      return map.get(k) ?? null;
    },
    key(i: number) {
      return Array.from(map.keys())[i] ?? null;
    },
    removeItem(k: string) {
      map.delete(k);
    },
    setItem(k: string, v: string) {
      map.set(k, v);
    },
  };
}

describe("cloud-sync", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", makeMemoryStorage());
    vi.stubGlobal("window", {
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    resetTrackerCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("pushes tracker backup to a new private Gist and persists config", async () => {
    setItemStatus({ id: 550, type: "movie", title: "Fight Club", poster: null }, "done");

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: "gist_abc123" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await pushBackupToGist("ghp_testtoken");
    expect(res.gistId).toBe("gist_abc123");
    expect(getGistConfig().gistId).toBe("gist_abc123");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.github.com/gists",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("pulls and merges backup content from an existing Gist", async () => {
    setItemStatus({ id: 550, type: "movie", title: "Fight Club", poster: null }, "done");
    const payload = exportTrackerJson();
    localStorage.clear();
    resetTrackerCache();

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          files: {
            "mozkantracker-backup.json": { content: payload },
          },
        }),
      }),
    );

    const count = await pullBackupFromGist("ghp_test", "gist_abc123", "merge");
    expect(count).toBe(1);
    expect(getGistConfig().gistId).toBe("gist_abc123");
  });

  it("reads the whole file when GitHub truncates a large backup", async () => {
    setItemStatus({ id: 550, type: "movie", title: "Fight Club", poster: null }, "done");
    const payload = exportTrackerJson();
    localStorage.clear();
    resetTrackerCache();

    const fetchMock = vi.fn(async (url: string) =>
      url.startsWith("https://gist.githubusercontent.com")
        ? { ok: true, text: async () => payload }
        : {
            ok: true,
            json: async () => ({
              files: {
                "mozkantracker-backup.json": {
                  content: payload.slice(0, 20),
                  truncated: true,
                  raw_url: "https://gist.githubusercontent.com/u/x/raw/backup.json",
                },
              },
            }),
          },
    );
    vi.stubGlobal("fetch", fetchMock);

    expect(await pullBackupFromGist("", "gist_abc123", "merge")).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
