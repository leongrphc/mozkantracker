import { expect, it } from "vitest";
import { extraWatchMinutes, viewingHistory, watchCharts, watchHistory } from "../../shared/activity";

it("counts valid watched dates only, including the new year in Turkey", () => {
  const now = new Date("2025-12-31T21:30:00Z");
  const items = [
    { watchedDate: "2025-01-31" }, { watchedDate: "2025-02-01" },
    { watchedDate: "2025-02-29" }, { watchedDate: "2026-01-02" },
    { status: "done", updatedAt: now.getTime(), note: "Not" }, { watchedDate: "2026-01-01" },
  ];
  expect(watchHistory(items, "2026-01-01").map((item) => item.watchedDate))
    .toEqual(["2026-01-01", "2025-02-01", "2025-01-31"]);
  const { monthlyActivity } = watchCharts(items, now);
  expect(monthlyActivity).toHaveLength(12);
  expect(monthlyActivity.filter((m) => m.count)).toEqual([
    { month: "2025-02", label: "Şub", count: 1 }, { month: "2026-01", label: "Oca", count: 1 },
  ]);
});

it("counts each genre once per title and ignores out-of-range ratings", () => {
  const charts = watchCharts([
    { genres: [" Dram ", "Dram", ""], userRating: 8.5 },
    { genres: ["Dram", "Bilim Kurgu"], userRating: 12 },
  ]);
  expect(charts.topGenres).toEqual([{ name: "Dram", count: 2 }, { name: "Bilim Kurgu", count: 1 }]);
  expect(charts.avgUserRating).toBe(8.5);
  expect(charts.ratingBuckets[8].count).toBe(1);
});

it("counts repeats in activity without multiplying genres, ratings or the original review date", () => {
  const item = { userRating: 9, genres: ["Dram"], watchedDate: "2024-01-03" };
  const events = ["a", "b"].map((id) => ({
    id, itemKey: "tv:1", episodeKey: "s2e1", watchedDate: "2024-01-02", updatedAt: 2,
  }));
  const log = viewingHistory({ "tv:1": item }, events, "2024-01-04");
  expect(log.map((entry) => entry.eventId)).toEqual([undefined, "a", "b"]);
  const stats = watchCharts([item], new Date("2024-01-04"), events);
  expect(stats.monthlyActivity.at(-1)?.count).toBe(3);
  expect(stats.topGenres[0].count).toBe(1);
  expect(stats.ratingBuckets[8].count).toBe(1);
});

it("adds runtime for repeats without double-counting checked episodes or finished movies", () => {
  const list = {
    "movie:1": { type: "movie", status: "done", runtime: 90 },
    "tv:1": { type: "tv", status: "watching", runtime: 30 },
  };
  const events = ["tv:1", "tv:1", "movie:1", "movie:1"].map((itemKey, index) => ({
    id: String(index), itemKey, watchedDate: "2024-01-02", updatedAt: 1,
    episodeKey: itemKey === "tv:1" ? "s1e1" : undefined,
  }));
  expect(extraWatchMinutes(list, { "tv:1": ["s1e1"] }, events)).toBe(120);
});
