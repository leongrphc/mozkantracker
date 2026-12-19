import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { mergeItem, mergeItems, mergeWatched } from "../../shared/backup";
import { exportData, parseBackup } from "./tracker";

interface Item {
  id: number;
  type: "movie" | "tv";
  title: string;
  poster: string | null;
  status: "plan" | "watching" | "done";
  addedAt: number;
  updatedAt: number;
  note?: string;
  userRating?: number;
  genres?: string[];
}

const base = { id: 1, type: "movie", title: "Dune", poster: null, status: "plan", addedAt: 1 } as const;

describe("shared item merge (web and desktop)", () => {
  it("lets the newer record win but keeps what only the older one has", () => {
    const older: Item = { ...base, updatedAt: 1, note: "Sinemada izle", userRating: 8, genres: ["Bilim Kurgu"] };
    const newer: Item = { ...base, updatedAt: 2, status: "done", genres: [], note: undefined };
    for (const [current, incoming] of [[older, newer], [newer, older]]) {
      expect(mergeItem(current, incoming)).toEqual({
        ...base, updatedAt: 2, status: "done", note: "Sinemada izle", userRating: 8, genres: ["Bilim Kurgu"],
      });
    }
  });

  it("prefers the incoming record on a tie and adds new titles", () => {
    const a: Item = { ...base, updatedAt: 5, status: "plan" };
    const b: Item = { ...base, updatedAt: 5, status: "watching" };
    expect(mergeItem(a, b).status).toBe("watching");
    const merged = mergeItems({ "movie:1": a }, { "movie:1": b, "tv:2": { ...base, id: 2, updatedAt: 1 } });
    expect(Object.keys(merged).sort()).toEqual(["movie:1", "tv:2"]);
  });

  it("unions watched episodes without touching the inputs", () => {
    const left = { "tv:1": ["s1e1"] };
    expect(mergeWatched(left, { "tv:1": ["s1e1", "s1e2"], "tv:3": ["s2e1"] }))
      .toEqual({ "tv:1": ["s1e1", "s1e2"], "tv:3": ["s2e1"] });
    expect(left["tv:1"]).toEqual(["s1e1"]);
  });
});

describe("shared backup fixture", () => {
  const fixture = readFileSync(fileURLToPath(new URL("../../shared/fixtures/backup-v3.json", import.meta.url)), "utf8");

  it("is accepted by the web app with nothing lost", () => {
    const state = parseBackup(fixture);
    expect(Object.keys(state.list).sort()).toEqual(["movie:2", "tv:1", "tvm:5"]);
    expect(state.list["movie:2"]).toMatchObject({ userRating: 9, note: "Sinemada izle" });
    expect(state.watched["tvm:5"]).toEqual(["s1e1"]);
    expect(state.watchEvents).toHaveLength(2);
    expect(state.customLists).toHaveLength(2);
    expect(state.progress?.["tv:1:s1e3"]).toMatchObject({ position: 600 });
  });

  it("survives a web export and re-import", () => {
    const store = new Map<string, string>();
    const local = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) };
    const prev = globalThis.localStorage;
    Object.defineProperty(globalThis, "localStorage", { value: local, configurable: true });
    try {
      store.set("mozkantracker:v1", JSON.stringify(parseBackup(fixture)));
      expect(parseBackup(exportData())).toEqual(parseBackup(fixture));
    } finally {
      Object.defineProperty(globalThis, "localStorage", { value: prev, configurable: true });
    }
  });
});
