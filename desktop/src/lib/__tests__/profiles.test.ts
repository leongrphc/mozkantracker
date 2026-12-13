import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendNotification } from "@tauri-apps/plugin-notification";
import { getGistConfig, pullBackupFromGist, pushBackupToGist, setGistConfig } from "../cloud-sync";
import { checkNewEpisodeNotifications } from "../notifications";
import { addProfile, readProfileFile, switchProfile } from "../profiles";
import { addRecentSearch, getRecentSearches, removeRecentSearch } from "../recent-searches";
import { getTrackerSnapshot, resetTrackerCache, setItemStatus } from "../tracker";
import { todayInTurkey } from "../../../../shared/episodes";

vi.mock("@tauri-apps/plugin-notification", () => ({
  isPermissionGranted: async () => true,
  sendNotification: vi.fn(),
}));
vi.mock("../tauri-api", () => ({ isTauriRuntime: () => true }));
vi.mock("../tmdb", () => ({
  hasTmdbKey: () => true,
  tmdbDetail: async () => ({
    id: 7, title: "Dark",
    nextEpisodeToAir: {
      season_number: 2, episode_number: 1, name: "Episode", air_date: todayInTurkey(),
    },
  }),
}));

describe("profile boundaries", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    });
    switchProfile("default");
    resetTrackerCache();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("keeps pre-profile settings and searches with the default profile", () => {
    localStorage.setItem("mozkantracker.desktop.recent_searches", '["Dark"]');
    localStorage.setItem("mozkantracker.desktop.gist_sync", '{"gistId":"A","token":"private"}');
    const other = addProfile("B");
    expect(getRecentSearches()).toEqual([]);
    expect(getGistConfig()).toEqual({ token: "", gistId: "" });
    addRecentSearch("Dark");
    addRecentSearch("Dune");
    removeRecentSearch("Dark");
    setGistConfig({ token: "another", gistId: "B" });
    switchProfile("default");
    expect(getRecentSearches()).toEqual(["Dark"]);
    expect(getGistConfig().gistId).toBe("A");
    switchProfile(other.id);
    expect(getRecentSearches()).toEqual(["Dune"]);
    expect(getGistConfig().gistId).toBe("B");
  });

  it("does not apply a delayed file or Gist download to the new profile", async () => {
    const backup = JSON.stringify({ list: {}, watched: {} });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true, json: async () => ({ files: { backup: { content: backup } } }),
    }));
    const download = pullBackupFromGist("token", "A", "replace");
    const file = readProfileFile(new File([backup], "list.json"));
    addProfile("New");
    setItemStatus({ type: "movie", id: 1, title: "Dune", poster: null }, "plan");
    await Promise.all([download, file].map((result) => expect(result).rejects.toThrow("Profil değiştiği")));
    expect(getTrackerSnapshot().list["movie:1"].title).toBe("Dune");
    expect(getGistConfig().token).toBe("");
  });

  it("associates a delayed upload response with the sending profile", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: "A" }) }));
    const upload = pushBackupToGist("private");
    addProfile("Other");
    await upload;
    expect(getGistConfig().token).toBe("");
    switchProfile("default");
    expect(getGistConfig().gistId).toBe("A");
  });

  it("notifies each profile once and stops pending checks on switch", async () => {
    const items = [{ type: "tv", id: 7, title: "Dark", status: "watching",
      poster: null, addedAt: 1, updatedAt: 1 }] as const;
    const check = () => checkNewEpisodeNotifications([...items]);
    const pending = check();
    addProfile("Other");
    await pending;
    expect(sendNotification).not.toHaveBeenCalled();
    await check();
    await check();
    switchProfile("default");
    await check();
    expect(sendNotification).toHaveBeenCalledTimes(2);
  });
});
