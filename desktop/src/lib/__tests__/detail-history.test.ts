import { describe, expect, it } from "vitest";
import { MAX_HISTORY, historyReducer, type HistoryEntry } from "../detail-history";

const dune: HistoryEntry = { type: "movie", id: 1 };
const dark: HistoryEntry = { type: "tv", id: 2 };

describe("detail history", () => {
  it("pushes, ignores re-opening the current title and goes back", () => {
    let s = historyReducer([], { kind: "open", entry: dune });
    s = historyReducer(s, { kind: "open", entry: dark });
    const same = historyReducer(s, { kind: "open", entry: { type: "tv", id: 2 } });
    expect(same).toBe(s);
    // Aynı kimlik ama farklı tür ayrı bir sayfadır.
    expect(historyReducer(s, { kind: "open", entry: { type: "movie", id: 2 } })).toHaveLength(3);
    s = historyReducer(s, { kind: "back" });
    expect(s).toEqual([dune]);
  });

  it("keeps the same state object when nothing changes", () => {
    const empty: HistoryEntry[] = [];
    expect(historyReducer(empty, { kind: "back" })).toBe(empty);
    expect(historyReducer(empty, { kind: "clear" })).toBe(empty);
    expect(historyReducer([dune, dark], { kind: "clear" })).toEqual([]);
  });

  it("drops the oldest pages beyond the limit", () => {
    let s: HistoryEntry[] = [];
    for (let i = 0; i < MAX_HISTORY + 5; i++) s = historyReducer(s, { kind: "open", entry: { type: "movie", id: i } });
    expect(s).toHaveLength(MAX_HISTORY);
    expect(s[0]!.id).toBe(5);
  });
});
