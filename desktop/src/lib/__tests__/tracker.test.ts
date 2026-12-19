import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import {
  createCustomList,
  exportTrackerJson,
  FAVORITES_LIST_ID,
  getTrackerSnapshot,
  importTrackerJson,
  previewTrackerImport,
  renameCustomList,
  resetTrackerCache,
  savePlaybackProgress,
  saveViewing,
  setItemReview,
  setItemStatus,
  setSeasonWatched,
  toggleEpisodeWatched,
} from "../tracker";

function makeMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (k) => store.get(k) ?? null,
    key: (i) => Array.from(store.keys())[i] ?? null,
    removeItem: (k) => {
      store.delete(k);
    },
    setItem: (k, v) => {
      store.set(k, v);
    },
  };
}

describe("tracker store & backup validation", () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, "localStorage", {
      value: makeMemoryStorage(),
      configurable: true,
    });
    resetTrackerCache();
  });

  it("reads the shared backup fixture the web app also reads, and writes it back unchanged", () => {
    const fixture = readFileSync(
      fileURLToPath(new URL("../../../../shared/fixtures/backup-v3.json", import.meta.url)),
      "utf8",
    );
    expect(previewTrackerImport(fixture)).toMatchObject({ titles: 3, watchedEpisodes: 3, customLists: 1 });
    importTrackerJson(fixture, "replace");
    const out = JSON.parse(exportTrackerJson());
    const expected = JSON.parse(fixture);
    expect(Object.keys(out.list).sort()).toEqual(Object.keys(expected.list).sort());
    for (const [key, item] of Object.entries(expected.list)) expect(out.list[key]).toMatchObject(item as object);
    expect(out.watched).toEqual(expected.watched);
    expect(out.progress).toEqual(expected.progress);
    expect(out.customLists).toEqual(expected.customLists);
    expect(out.watchEvents).toEqual(expected.watchEvents);
  });

  it("starts planned shows on episode and season marks, preserving completed shows", () => {
    const show = { id: 1, type: "tv" as const, title: "Dark", poster: null };
    setItemStatus(show, "plan");
    toggleEpisodeWatched(show, 1, 1);
    expect(getTrackerSnapshot().list["tv:1"].status).toBe("watching");
    setItemStatus(show, "plan");
    setSeasonWatched(show, 1, [1, 2], true);
    expect(getTrackerSnapshot().list["tv:1"].status).toBe("watching");
    setItemStatus(show, "done");
    toggleEpisodeWatched(show, 1, 2, true);
    expect(getTrackerSnapshot().list["tv:1"].status).toBe("done");
  });

  it("dates a single episode once, keeps same-day repeats and edits just one event", () => {
    const show = { id: 1, type: "tv" as const, title: "Dizi", poster: null };
    toggleEpisodeWatched(show, 1, 1, true);
    toggleEpisodeWatched(show, 1, 1, true);
    setSeasonWatched(show, 1, [1, 2], true);
    const [first] = getTrackerSnapshot().watchEvents!;
    expect(getTrackerSnapshot().watchEvents).toHaveLength(1);
    expect(saveViewing(show, "s1e1", first.watchedDate)).toBe(true);
    expect(saveViewing(show, "s1e1", "2024-01-01", first.id)).toBe(true);
    expect(saveViewing(show, "s1e1", "2999-01-01")).toBe(false);
    const json = exportTrackerJson();
    importTrackerJson(json, "merge");
    expect(getTrackerSnapshot().watchEvents?.map((e) => e.watchedDate)).toEqual(["2024-01-01", first.watchedDate]);
    expect(saveViewing(show, "s1e1", null, first.id)).toBe(true);
    expect(getTrackerSnapshot().watchEvents).toHaveLength(1);
    toggleEpisodeWatched(show, 1, 1, false);
    expect(getTrackerSnapshot().watchEvents).toHaveLength(0);
    expect(getTrackerSnapshot().watched["tv:1"]).toEqual(["s1e2"]);
  });

  it("marks and unmarks an entire season and saves personal review", () => {
    const show = { id: 101, type: "tv" as const, title: "Test Show", poster: null };
    setSeasonWatched(show, 1, [1, 2, 3], true);
    expect(getTrackerSnapshot().watched["tv:101"]).toEqual(["s1e1", "s1e2", "s1e3"]);

    setSeasonWatched(show, 1, [1, 2, 3], false);
    expect(getTrackerSnapshot().watched["tv:101"]).toEqual([]);

    setItemReview(show, 9, "Çok iyi sezon");
    const saved = getTrackerSnapshot().list["tv:101"];
    expect(saved.userRating).toBe(9);
    expect(saved.note).toBe("Çok iyi sezon");
  });

  it("rejects malformed or wrong-schema backup payloads", () => {
    expect(() => importTrackerJson('{"list":{}}')).toThrow();
    expect(() => importTrackerJson('{"version":3,"list":{},"watched":{}}')).toThrow();
    expect(() => importTrackerJson("{bad json")).toThrow();
    expect(() => importTrackerJson(JSON.stringify({ unrelated: 123 }))).toThrow();
    expect(() =>
      importTrackerJson(
        JSON.stringify({
          list: { "movie:1": { id: "not-a-number", type: "movie", title: "X", status: "done" } },
        }),
      ),
    ).toThrow();
  });

  it("round-trips web-only shows and keeps all episode positions after a restart", () => {
    const show = { id: 7, type: "tvm", title: "Web", status: "plan", addedAt: 1, updatedAt: 1 };
    const position = { position: 500, duration: 3000, updatedAt: 5 };
    importTrackerJson(JSON.stringify({
      version: 2, list: { "tvm:7": show }, watched: { "tvm:7": ["s1e1"] },
      progress: { "tv:7:s1e2": position, "tv:7:s1e1": { ...position, updatedAt: 3 } },
      customLists: [],
    }));
    expect(getTrackerSnapshot().list).toEqual({});
    expect(getTrackerSnapshot().progress["tv:7"].episode).toBe(2);
    savePlaybackProgress("tv", 7, 1200, 3000, 2, 1);
    resetTrackerCache();
    expect(getTrackerSnapshot().progress["tv:7"].season).toBe(2);
    const backup = JSON.parse(exportTrackerJson());
    expect(backup.list["tvm:7"]).toMatchObject(show);
    expect(backup.watched["tvm:7"]).toEqual(["s1e1"]);
    expect(Object.keys(backup.progress).sort()).toEqual(["tv:7:s1e1", "tv:7:s1e2", "tv:7:s2e1"]);
    expect(backup.progress["tv:7:s1e2"]).toMatchObject(position);
  });

  it("merges incoming backups preserving newer items and unioning watched episodes", () => {
    const show = { id: 42, type: "tv" as const, title: "Dizi", poster: null };
    setItemStatus(show, "watching");
    setSeasonWatched(show, 1, [1, 2], true);

    const incoming = JSON.stringify({
      list: {
        "tv:42": {
          id: 42,
          type: "tv",
          title: "Dizi",
          status: "done",
          addedAt: 100,
          updatedAt: Date.now() + 60_000,
        },
        "movie:7": {
          id: 7,
          type: "movie",
          title: "Yeni Film",
          status: "plan",
          addedAt: 200,
          updatedAt: 200,
        },
      },
      watched: {
        "tv:42": ["s1e2", "s1e3"],
      },
    });

    const count = importTrackerJson(incoming, "merge");
    expect(count).toBe(2);
    const snap = getTrackerSnapshot();
    expect(snap.list["tv:42"].status).toBe("done");
    expect(snap.list["movie:7"].title).toBe("Yeni Film");
    expect(snap.watched["tv:42"]).toEqual(["s1e1", "s1e2", "s1e3"]);

    const exported = exportTrackerJson();
    expect(JSON.parse(exported).list["movie:7"].title).toBe("Yeni Film");
  });
  it("renames custom lists with the same rules as the web", () => {
    createCustomList("Hafta sonu");
    createCustomList("Belgeseller");
    const [, weekend, docs] = getTrackerSnapshot().customLists;
    renameCustomList(weekend.id, "  Cumartesi  ");
    expect(getTrackerSnapshot().customLists.find((l) => l.id === weekend.id)?.name).toBe("Cumartesi");
    expect(() => renameCustomList(docs.id, "cumartesi")).toThrow("Bu adı taşıyan bir listen var.");
    expect(() => renameCustomList(docs.id, " ")).toThrow("1 ile 60");
    expect(() => renameCustomList(docs.id, "x".repeat(61))).toThrow("1 ile 60");
    expect(() => renameCustomList(FAVORITES_LIST_ID, "Sevdiklerim")).toThrow("değiştirilemiyor");
    expect(getTrackerSnapshot().customLists.find((l) => l.id === docs.id)?.name).toBe("Belgeseller");
  });

  it("previews an incoming backup without touching the list", () => {
    setItemStatus({ id: 7, type: "movie", title: "Zaten Var", poster: null }, "done");
    const incoming = JSON.stringify({
      version: 3,
      watchEvents: [],
      list: {
        "movie:7": { id: 7, type: "movie", title: "Zaten Var", poster: null, status: "done", addedAt: 1, updatedAt: 1 },
        "tv:8": { id: 8, type: "tv", title: "Yeni Dizi", poster: null, status: "watching", addedAt: 1, updatedAt: 1 },
      },
      watched: { "tv:8": ["s1e1", "s1e2"] },
      progress: {},
      customLists: [
        { id: FAVORITES_LIST_ID, name: "Favorilerim", items: [], createdAt: 0 },
        { id: "l1", name: "Hafta sonu", items: [], createdAt: 1 },
      ],
    });
    const before = exportTrackerJson();

    expect(previewTrackerImport(incoming)).toEqual({
      titles: 2,
      newTitles: 1,
      watchedEpisodes: 2,
      customLists: 1,
      sample: ["Yeni Dizi"],
    });
    expect(exportTrackerJson()).toBe(before);
    expect(() => previewTrackerImport("{bad json")).toThrow();
  });
});
