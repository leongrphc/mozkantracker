import { afterEach, describe, expect, it, vi } from "vitest";
import { isComplete, resumeTime } from "./playback";

describe("playback helpers", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps legacy web positions, desktop notes and per-episode progress through undo", async () => {
    vi.resetModules();
    const storage = new Map<string, string>();
    storage.set("mozkantracker:playback:v1", JSON.stringify({
      "tv:7:s1e2": { time: 500, duration: 3000, updatedAt: 2 },
    }));
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key), setItem: (k: string, v: string) => storage.set(k, v),
    });
    const { exportData, parseBackup, restoreBackup, undoRestore } = await import("./tracker");
    const { readPlayback, savePlayback } = await import("./playback");
    const list = { "tv:7": { type: "tv", id: 7, title: "Dark", status: "watching",
      addedAt: 1, updatedAt: 2, note: "Not", userRating: 8, genres: ["Dram"], poster: null } };
    const customLists = [{ id: "favorites", name: "Favorilerim", items: ["tv:7"], createdAt: 0 }];
    const progress = { "tv:7": { position: 400, duration: 2500, season: 1, episode: 3, updatedAt: 3 } };
    const data = parseBackup(JSON.stringify({ list, customLists, progress, watched: {} }));
    const restore = restoreBackup(data, "merge")!;
    expect(readPlayback("tv:7:s1e2")?.time).toBe(500);
    expect(readPlayback("tv:7:s1e3")?.time).toBe(400);
    expect(undoRestore(restore)).toBe(true);
    expect(readPlayback("tv:7:s1e3")).toBeNull();
    restoreBackup(data, "merge");
    savePlayback("tv:7:s1e4", 600, 3000);
    const exported = JSON.parse(exportData());
    expect(exported).toMatchObject({ version: 3, watchEvents: [], list, customLists });
    expect(Object.keys(exported.progress)).toHaveLength(3);
    expect(parseBackup(exportData()).progress?.["tv:7:s1e4"].position).toBe(600);
  });

  it("detects completed playback", () => {
    expect(isComplete(null)).toBe(false);
    expect(isComplete({ time: 10, duration: 1000, updatedAt: 0 })).toBe(false);
    expect(isComplete({ time: 960, duration: 1000, updatedAt: 0 })).toBe(true);
    expect(isComplete({ time: 950, duration: 1000, updatedAt: 0 })).toBe(true);
  });

  it("resumes a few seconds earlier", () => {
    expect(resumeTime(null)).toBe(0);
    expect(resumeTime({ time: 0, duration: 1000, updatedAt: 0 })).toBe(0);
    expect(resumeTime({ time: 500, duration: 1000, updatedAt: 0 })).toBe(495);
    expect(resumeTime({ time: 990, duration: 1000, updatedAt: 0 })).toBe(0);
  });
});
