import { afterEach, describe, expect, it, vi } from "vitest";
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
    const original = web.exportData();
    storage.clear();
    // Keep desktop-only dependencies out of the web TypeScript project.
    const modulePath = "../../desktop/src/lib/tracker.ts";
    const desktop = await import(modulePath);
    desktop.importTrackerJson(original);
    desktop.resetTrackerCache();
    const restored = web.parseBackup(desktop.exportTrackerJson());
    expect(restored).toEqual(web.parseBackup(original));
    expect(web.restoreBackup(restored, "replace")).toBeTruthy();
    expect(JSON.parse(web.exportData())).toEqual(JSON.parse(original));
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
