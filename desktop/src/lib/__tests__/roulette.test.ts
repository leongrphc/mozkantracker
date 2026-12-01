import { describe, expect, it } from "vitest";
import { availableRouletteGenres, filterRoulettePool, pickRandomItem } from "../roulette";
import type { TrackedItem } from "../tracker";

const ITEMS: TrackedItem[] = [
  {
    id: 1,
    type: "movie",
    title: "Kısa Film",
    poster: null,
    status: "plan",
    runtime: 85,
    genres: ["Komedi"],
    addedAt: 1,
    updatedAt: 1,
  },
  {
    id: 2,
    type: "movie",
    title: "Uzun Epik",
    poster: null,
    status: "plan",
    runtime: 185,
    genres: ["Dram", "Aksiyon"],
    addedAt: 2,
    updatedAt: 2,
  },
  {
    id: 3,
    type: "tv",
    title: "Güncel Dizi",
    poster: null,
    status: "watching",
    runtime: 45,
    genres: ["Dram"],
    addedAt: 3,
    updatedAt: 3,
  },
  {
    id: 4,
    type: "movie",
    title: "Biten Film",
    poster: null,
    status: "done",
    runtime: 100,
    genres: ["Komedi"],
    addedAt: 4,
    updatedAt: 4,
  },
];

describe("roulette", () => {
  it("filters by scope, mediaType, genre and maxMinutes", () => {
    const planOnly = filterRoulettePool(ITEMS, {
      scope: "plan",
      mediaType: "all",
      genre: "",
      maxMinutes: null,
    });
    expect(planOnly.map((i) => i.id)).toEqual([1, 2]);

    const shortComedy = filterRoulettePool(ITEMS, {
      scope: "unwatched",
      mediaType: "movie",
      genre: "Komedi",
      maxMinutes: 90,
    });
    expect(shortComedy.map((i) => i.id)).toEqual([1]);
  });

  it("collects unique sorted genres and avoids immediate repeats", () => {
    expect(availableRouletteGenres(ITEMS)).toEqual(["Aksiyon", "Dram", "Komedi"]);
    const picked = pickRandomItem(ITEMS.slice(0, 2), "movie:1", () => 0);
    expect(picked?.id).toBe(2);
    expect(pickRandomItem([])).toBeNull();
  });
});
