import { describe, expect, it, vi } from "vitest";
import type { TmdbCard } from "../tmdb";
import type { TrackedItem } from "../tracker";

const mockDiscover = vi.fn<(...args: unknown[]) => Promise<TmdbCard[]>>();
const mockSearch = vi.fn<(...args: unknown[]) => Promise<TmdbCard[]>>();
const mockTrending = vi.fn<(...args: unknown[]) => Promise<TmdbCard[]>>();
const mockDetail = vi.fn();

vi.mock("../tmdb", () => ({
  tmdbDiscover: (...args: unknown[]) => mockDiscover(...args),
  tmdbSearch: (...args: unknown[]) => mockSearch(...args),
  tmdbTrending: (...args: unknown[]) => mockTrending(...args),
  tmdbDetail: (...args: unknown[]) => mockDetail(...args),
}));

import { askRobot } from "../robot";

describe("robot recommendation engine", () => {
  it("folds Turkish characters and maps genre/year/rating intents", async () => {
    mockDiscover.mockResolvedValueOnce([
      { id: 1, type: "movie", title: "Bitmiş Film", poster: null },
      { id: 2, type: "movie", title: "Yeni Bilim Kurgu", poster: null },
    ]);

    const tracked: TrackedItem[] = [
      {
        id: 1,
        type: "movie",
        title: "Bitmiş Film",
        poster: null,
        status: "done",
        addedAt: 1,
        updatedAt: 1,
      },
    ];

    const reply = await askRobot("2024 yüksek puanlı bilim kurgu filmi", tracked);
    expect(mockDiscover).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "movie",
        genreId: 878,
        year: 2024,
        sortBy: "vote_average.desc",
        minRating: 7.5,
      }),
    );
    expect(reply.items.map((i) => i.id)).toEqual([2]);
  });

  it("uses weekly titles without preferences and never returns finished films", async () => {
    const done = { id: 1, type: "movie" as const, title: "Film", poster: null,
      status: "done" as const, userRating: 3, addedAt: 1, updatedAt: 1 };
    mockTrending.mockResolvedValueOnce([done]);
    const reply = await askRobot("Bana özel öner", [done]);
    expect(mockTrending).toHaveBeenCalledWith("all");
    expect(reply.items).toEqual([]);
  });

  it("handles TV series intent and personalized picks", async () => {
    mockDetail.mockResolvedValueOnce({
      id: 10,
      type: "tv",
      title: "Severance",
      genres: [{ id: 18, name: "Dram" }],
      similar: [
        { id: 11, type: "tv", title: "Dark", poster: null },
        { id: 10, type: "tv", title: "Severance", poster: null },
      ],
    });

    const tracked: TrackedItem[] = [
      {
        id: 10,
        type: "tv",
        title: "Severance",
        poster: null,
        status: "done",
        userRating: 10,
        addedAt: 1,
        updatedAt: 10,
      },
    ];

    const reply = await askRobot("Bana özel öner", tracked);
    expect(mockDetail).toHaveBeenCalledWith("tv", 10);
    expect(reply.items.map((i) => i.id)).toEqual([11]);
  });
});
