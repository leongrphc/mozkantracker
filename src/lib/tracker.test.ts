import { afterEach, describe, expect, it, vi } from "vitest";
import { todayInTurkey } from "../../shared/episodes";
import {
  epKey, itemKey, mergeBackup, migrate, normalize, parseBackup, parseEpKey,
} from "./tracker";

describe("tracker helpers", () => {
  it("builds item and episode keys", () => {
    expect(itemKey("tv", 5)).toBe("tv:5");
    expect(itemKey("movie", 5)).toBe("movie:5");
    expect(epKey(2, 3)).toBe("s2e3");
  });

  it("parses episode keys", () => {
    expect(parseEpKey("s10e4")).toEqual({ season: 10, episode: 4 });
    expect(parseEpKey("s1e1")).toEqual({ season: 1, episode: 1 });
    expect(parseEpKey("bad")).toBeNull();
  });

  it("migrates legacy watched keys", () => {
    expect(migrate({ "12": ["s1e1"] })).toEqual({ "tv:12": ["s1e1"] });
    expect(migrate({ "tv:12": ["s1e1"] })).toEqual({ "tv:12": ["s1e1"] });
  });

  it("normalizes a partial state", () => {
    expect(normalize({})).toEqual({ list: {}, watched: {} });
    expect(normalize({ watched: { "1": ["s1e1"] } })).toEqual({
      list: {},
      watched: { "tv:1": ["s1e1"] },
    });
  });
});

describe("list backups", () => {
  const show = {
    id: 1, type: "tv", title: "Dark", poster: null, status: "watching",
    addedAt: 1, updatedAt: 3,
  } as const;
  const base = { list: { "tv:1": show }, watched: { "tv:1": ["s1e1"] } };
  afterEach(() => vi.unstubAllGlobals());

  it("round-trips a web export through desktop without losing reviews or per-episode positions", async () => {
    vi.resetModules();
    const data = {
      ...base,
      list: {
        "tv:1": { ...show, genres: ["Dram"], note: "Not", userRating: 8, watchedDate: "2024-02-29" },
        "tvm:1": { ...show, type: "tvm", title: "Diğer dizi" },
        "movie:1": { ...show, type: "movie", status: "done", runtime: 135 },
      },
      watched: { ...base.watched, "tvm:1": ["s1e2"] },
      customLists: [
        { id: "favorites", name: "Favorilerim", items: ["tv:1"], createdAt: 0 },
        { id: "a", name: "Özel", items: ["movie:1", "tvm:1"], createdAt: 1 },
      ],
      progress: {
        "tv:1:s1e1": { position: 5, duration: 100, updatedAt: 1 },
        "tv:1:s1e2": { position: 6, duration: 120, updatedAt: 2 },
      },
    };
    const storage = new Map([["mozkantracker:v1", JSON.stringify(data)]]);
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    });
    const web = await import("./tracker");
    expect(web.saveViewing(show, "s1e1", "2024-04-01")).toBe(true);
    expect(web.saveViewing(show, "s1e1", "2024-04-01")).toBe(true);
    expect(web.saveViewing({ ...show, type: "tvm" }, "s1e2", "2024-04-01")).toBe(true);
    const original = web.exportData();
    expect(JSON.parse(original)).toMatchObject({ version: 3 });
    expect(new Set(web.parseBackup(original).watchEvents?.map((e) => e.id)).size).toBe(3);
    storage.clear();
    // Keep desktop-only dependencies out of the web TypeScript project.
    const modulePath = "../../desktop/src/lib/tracker.ts";
    const desktop = await import(modulePath);
    desktop.importTrackerJson(original);
    desktop.importTrackerJson(original, "merge");
    desktop.resetTrackerCache();
    const restored = web.parseBackup(desktop.exportTrackerJson());
    expect(restored).toEqual(web.parseBackup(original));
    expect(web.restoreBackup(restored, "replace")).toBeTruthy();
    expect(JSON.parse(web.exportData())).toEqual(JSON.parse(original));
    desktop.saveViewing(show, "s1e1", "2024-04-01");
    const incoming = web.parseBackup(desktop.exportTrackerJson());
    web.restoreBackup(incoming, "merge");
    web.restoreBackup(incoming, "merge");
    expect(web.parseBackup(web.exportData()).watchEvents).toHaveLength(4);
  });

  it("preserves undated legacy marks and validates history before replacing data", async () => {
    vi.resetModules();
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: vi.fn() });
    const web = await import("./tracker");
    const v2 = { ...base, progress: {}, customLists: [], version: 2 };
    web.restoreBackup(web.parseBackup(JSON.stringify(v2)), "replace");
    web.setEpisodes(show, ["s1e1"], true);
    expect(JSON.parse(web.exportData()).watchEvents).toEqual([]);
    web.setEpisodes(show, ["s1e2"], true);
    web.setEpisodes(show, ["s1e2"], true);
    const saved = JSON.parse(web.exportData());
    expect(saved.watchEvents).toHaveLength(1);
    expect(saved.watchEvents[0].episodeKey).toBe("s1e2");
    for (const patch of [{ version: 4 }, { version: 2 }, { watchEvents: null },
      { watchEvents: [{ ...saved.watchEvents[0], watchedDate: "2023-02-29" }] },
      { watchEvents: [{ ...saved.watchEvents[0], itemKey: "movie:1" }] }]) {
      expect(() => web.parseBackup(JSON.stringify({ ...saved, ...patch }))).toThrow();
    }
    web.restoreBackup(web.parseBackup(JSON.stringify(v2)), "replace");
    expect(JSON.parse(web.exportData()).watchEvents).toEqual(saved.watchEvents);
  });

  it("only creates a plan for a valid nonempty review and includes it in the backup", async () => {
    vi.resetModules();
    const setItem = vi.fn();
    vi.stubGlobal("localStorage", { getItem: () => null, setItem });
    const { exportData, saveReview } = await import("./tracker");
    const card = { id: 4, type: "movie" as const, title: "Film", poster: null };
    saveReview(card, { note: "  " });
    expect(saveReview(card, { userRating: 11 })).toBe(false);
    expect(saveReview(card, { watchedDate: "2023-02-29" })).toBe(false);
    expect(saveReview(card, { watchedDate: "2999-01-01" })).toBe(false);
    expect(setItem).not.toHaveBeenCalled();
    expect(saveReview(card, { watchedDate: "2024-02-29", userRating: 9, note: " Film " })).toBe(true);
    expect(parseBackup(exportData()).list["movie:4"]).toMatchObject({
      status: "plan", watchedDate: "2024-02-29", userRating: 9, note: "Film",
    });
  });

  it("keeps memberships through export and removes references when a title is removed", async () => {
    vi.resetModules();
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: vi.fn() });
    const { exportData, removeItem, saveCollection, toggleCollection, FAVORITES } = await import("./tracker");
    const card = { id: 4, type: "tvm" as const, title: "Dizi", poster: null };
    toggleCollection(FAVORITES, card);
    const group = saveCollection("Hafta sonu", undefined, card);
    const saved = parseBackup(exportData());
    expect(saved.list["tvm:4"].status).toBe("plan");
    expect(saved.customLists?.map((list) => list.items)).toEqual([["tvm:4"], ["tvm:4"]]);
    expect(() => saveCollection(" HAFTA SONU ")).toThrow();
    expect(() => saveCollection("Yeni", FAVORITES)).toThrow();
    saveCollection("Yeni", group);
    removeItem("tvm", 4);
    expect(parseBackup(exportData()).customLists?.map((list) => list.items)).toEqual([[], []]);
  });

  it("moves a plan to watching while retaining the original add date", async () => {
    vi.resetModules();
    const { exportData, setEpisodes } = await import("./tracker");
    const plan = { ...show, status: "plan" };
    vi.stubGlobal("localStorage", {
      getItem: () => JSON.stringify({ list: { "tv:1": plan }, watched: {} }),
      setItem: vi.fn(),
    });
    setEpisodes(show, ["s1e1"], true);
    expect(parseBackup(exportData()).list["tv:1"]).toMatchObject({ status: "watching", addedAt: 1 });
  });

  it.each([
    "null", "[]", "{}", '{"foo":1}', '{"watched":{}}', '{"list":{}}',
    JSON.stringify({ ...base, version: 2 }),
    JSON.stringify({ ...base, list: { "tv:2": show } }),
    JSON.stringify({ ...base, watched: { "tv:1": ["bad"] } }),
  ])("rejects invalid payload %s", (raw) => {
    expect(() => parseBackup(raw)).toThrow();
  });

  it("dates a movie when it is finished, without touching known dates, old records or shows", async () => {
    vi.resetModules();
    const film = { id: 1, type: "movie", title: "Film", poster: null } as const;
    const old = { ...film, addedAt: 1, updatedAt: 1 };
    const data = {
      version: 3, watched: {}, progress: {}, customLists: [],
      list: {
        "movie:2": { ...old, id: 2, status: "done" },
        "movie:3": { ...old, id: 3, status: "plan", watchedDate: "2024-02-29" },
        "movie:4": { ...old, id: 4, status: "watching" },
      },
      watchEvents: [{ id: "a", itemKey: "movie:4", watchedDate: "2024-01-01", updatedAt: 1 }],
    };
    const storage = new Map([["mozkantracker:v1", JSON.stringify(data)]]);
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    });
    const { exportData, setStatus } = await import("./tracker");
    const date = (key: string) => JSON.parse(exportData()).list[key].watchedDate;

    setStatus(film, "done");
    expect(date("movie:1")).toBe(todayInTurkey());
    setStatus(film, "plan");
    expect(date("movie:1")).toBeUndefined();
    for (const id of [2, 3, 4]) setStatus({ ...film, id }, "done");
    expect(["movie:2", "movie:3", "movie:4"].map(date)).toEqual([undefined, "2024-02-29", undefined]);
    setStatus({ ...film, id: 3 }, "plan");
    expect(date("movie:3")).toBe("2024-02-29");
    setStatus({ ...film, type: "tv" }, "done");
    expect(date("tv:1")).toBeUndefined();
  });

  it("merges old episode keys without overwriting newer statuses", () => {
    const incoming = parseBackup(JSON.stringify({
      list: { "tv:1": { ...show, status: "plan", updatedAt: 2 } },
      watched: { "1": ["s1e2"], "tv:1": ["s1e2", "s1e3"] },
    }));
    expect(mergeBackup(base, incoming)).toEqual({
      list: base.list, watched: { "tv:1": ["s1e1", "s1e2", "s1e3"] },
    });
    expect(base.watched["tv:1"]).toEqual(["s1e1"]);
  });

  it("preserves state on quota failure and prevents undo over a later edit", async () => {
    vi.resetModules();
    const { exportData, restoreBackup, setStatus, undoRestore } = await import("./tracker");
    const setItem = vi.fn().mockImplementationOnce(() => { throw new Error("quota"); });
    vi.stubGlobal("localStorage", { getItem: () => JSON.stringify(base), setItem });
    const empty = { list: {}, watched: {} };
    expect(restoreBackup(empty, "replace")).toBeNull();
    expect(parseBackup(exportData())).toMatchObject(base);
    const first = restoreBackup(empty, "replace")!;
    expect(undoRestore(first)).toBe(true);
    expect(parseBackup(exportData())).toMatchObject(base);
    const second = restoreBackup(empty, "replace")!;
    setStatus(show, "done");
    expect(undoRestore(second)).toBe(false);
  });
});
