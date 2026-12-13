import { describe, expect, it } from "vitest";
import { computeNextEpisode, computeWatchStats, formatWrappedSummaryText } from "../stats";
import type { TrackerState } from "../tracker";

describe("computeNextEpisode", () => {
  const schedule = {
    seasons: [
      { season_number: 2, episode_count: 10 },
      { season_number: 0, episode_count: 7 },
      { season_number: 1, episode_count: 2 },
    ],
    last_episode_to_air: { season_number: 2, episode_number: 5 },
  };
  it("resumes unwatched progress or advances past the highest watched episode", () => {
    expect(computeNextEpisode([], undefined, schedule)).toEqual({ season: 1, episode: 1 });
    expect(
      computeNextEpisode(["s1e1", "s1e2"], { position: 200, duration: 2400, season: 2, episode: 3, updatedAt: 1 }, schedule),
    ).toEqual({ season: 2, episode: 3 });
    expect(computeNextEpisode(["s1e1", "s1e2", "s2e4"], undefined, schedule)).toEqual({ season: 2, episode: 5 });
  });

  it("crosses a season boundary without inventing future episodes", () => {
    expect(computeNextEpisode(["s1e2"], undefined, schedule)).toEqual({ season: 2, episode: 1 });
    expect(computeNextEpisode(["s2e5"], undefined, schedule)).toBeNull();
    expect(computeNextEpisode(["s1e2"], undefined, undefined)).toBeNull();
    expect(computeNextEpisode(["s1e2"], undefined, {
      ...schedule, last_episode_to_air: { season_number: 1, episode_number: 2 },
    })).toBeNull();
  });
});

describe("computeWatchStats", () => {
  it("aggregates hours, genres, ratings, monthly activity and diary entries", () => {
    const now = new Date("2026-12-01T12:00:00Z");
    const state: TrackerState = {
      list: {
        "movie:550": {
          id: 550,
          type: "movie",
          title: "Fight Club",
          poster: null,
          runtime: 120,
          status: "done",
          userRating: 9,
          note: "Harika final",
          watchedDate: "2026-11-15",
          genres: ["Dram", "Gerilim"],
          addedAt: 1000,
          updatedAt: 2000,
        },
        "tv:1396": {
          id: 1396,
          type: "tv",
          title: "Breaking Bad",
          poster: null,
          runtime: 60,
          status: "watching",
          userRating: 10,
          genres: ["Dram", "Suç"],
          addedAt: 1000,
          updatedAt: now.getTime(),
        },
      },
      watched: {
        "tv:1396": ["s1e1", "s1e2", "s1e3"],
      },
      progress: {},
      customLists: [],
    };

    const stats = computeWatchStats(state, now);
    expect(stats.finishedMovies).toBe(1);
    expect(stats.watchingCount).toBe(1);
    expect(stats.totalEpisodes).toBe(3);
    expect(stats.totalHours).toBe(5);
    expect(stats.avgUserRating).toBe(9.5);
    expect(stats.topGenres[0]).toEqual({ name: "Dram", count: 2 });
    expect(stats.diaryEntries.map((d) => d.id)).toEqual([550]);
    expect(stats.monthlyActivity.find((m) => m.month === "2026-11")?.count).toBe(1);
    expect(stats.monthlyActivity.find((m) => m.month === "2026-12")?.count).toBe(0);
    expect(formatWrappedSummaryText(stats)).toContain("Tahmini İzleme Süresi: 5 saat");
  });
});
