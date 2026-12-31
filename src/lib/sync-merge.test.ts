import { describe, expect, it } from "vitest";
import { mergeSync, sameData, type SyncState } from "../../shared/sync-merge";

const item = (over = {}) => ({ id: 1, type: "tv", title: "Dark", status: "watching", addedAt: 1, updatedAt: 1, ...over });
const state = (over: Partial<SyncState> = {}): SyncState => ({
  list: {}, watched: {}, watchEvents: [], progress: {}, customLists: [], ...over,
});
const event = (id: string, updatedAt = 1) => ({ id, itemKey: "tv:1", episodeKey: "s1e1", watchedDate: "2026-01-01", updatedAt });
const group = (items: string[], name = "Liste") => ({ id: "g", name, items, createdAt: 1 });

describe("mergeSync", () => {
  it("base yoksa hiçbir şeyi silmeden birleştirir", () => {
    const out = mergeSync(null,
      state({ list: { "tv:1": item() }, watched: { "tv:1": ["s1e1"] } }),
      state({ list: { "tv:2": item({ id: 2 }) }, watched: { "tv:1": ["s1e2"] } }));
    expect(Object.keys(out.list).sort()).toEqual(["tv:1", "tv:2"]);
    expect(out.watched["tv:1"]).toEqual(["s1e1", "s1e2"]);
  });

  it("silmeyi iki yönde de taşır", () => {
    const base = state({
      list: { "tv:1": item(), "tv:2": item({ id: 2 }) }, watched: { "tv:1": ["s1e1", "s1e2"] }, watchEvents: [event("a"), event("b")],
    });
    const local = state({ ...base, list: { "tv:1": item() }, watched: { "tv:1": ["s1e1"] }, watchEvents: [event("a")] });
    for (const out of [mergeSync(base, local, base), mergeSync(base, base, local)]) {
      expect(Object.keys(out.list)).toEqual(["tv:1"]);
      expect(out.watched["tv:1"]).toEqual(["s1e1"]);
      expect(out.watchEvents.map((e) => e.id)).toEqual(["a"]);
    }
  });

  it("silinen kayıt öbür cihazda değiştiyse değişikliği korur", () => {
    const base = state({ list: { "tv:1": item() } });
    const edited = state({ list: { "tv:1": item({ note: "güzel", updatedAt: 5 }) } });
    expect(mergeSync(base, state(), edited).list["tv:1"]).toMatchObject({ note: "güzel" });
    expect(mergeSync(base, edited, state()).list["tv:1"]).toMatchObject({ note: "güzel" });
  });

  it("aynı yapımın farklı alanlarındaki değişiklikleri birleştirir, silinen puanı geri getirmez", () => {
    const base = state({ list: { "tv:1": item({ userRating: 8 }) } });
    const cleared = state({ list: { "tv:1": item({ updatedAt: 5 }) } });
    const noted = state({ list: { "tv:1": item({ userRating: 8, note: "x", updatedAt: 6 }) } });
    const out = mergeSync(base, cleared, noted).list["tv:1"];
    expect(out.note).toBe("x");
    expect(out.userRating).toBeUndefined();
    expect(out.updatedAt).toBe(6);
  });

  it("özel listelerde ad ve içerik değişikliğini birlikte tutar", () => {
    const base = state({ customLists: [group(["tv:1", "tv:2"])] });
    const local = state({ customLists: [group(["tv:1", "tv:2"], "Yeni ad")] });
    const remote = state({ customLists: [group(["tv:2", "tv:3"])] });
    expect(mergeSync(base, local, remote).customLists).toEqual([group(["tv:2", "tv:3"], "Yeni ad")]);
    expect(mergeSync(base, state(), base).customLists).toEqual([]);
  });

  it("silinen yapım öbür cihazda bir listeye eklendiyse geri gelir", () => {
    const base = state({ list: { "tv:1": item() }, customLists: [group([])] });
    const local = state({ customLists: [group([])] });
    const remote = state({ ...base, customLists: [group(["tv:1"])] });
    expect(mergeSync(base, local, remote).list["tv:1"]).toBeDefined();
  });

  it("izleme konumunda yeni olan kazanır", () => {
    const at = (position: number, updatedAt: number) => state({ progress: { "movie:1": { position, duration: 100, updatedAt } } });
    expect(mergeSync(at(1, 1), at(50, 3), at(20, 2)).progress["movie:1"].position).toBe(50);
    expect(mergeSync(at(1, 1), at(20, 2), at(50, 3)).progress["movie:1"].position).toBe(50);
  });
});

it("sameData anahtar sırasını ve undefined alanları yok sayar", () => {
  expect(sameData({ a: 1, b: undefined, c: [1] }, { c: [1], a: 1 })).toBe(true);
  expect(sameData([1, 2], [2, 1])).toBe(false);
  expect(sameData({}, [])).toBe(false);
  expect(sameData(null, {})).toBe(false);
});
