import { expect, it } from "vitest";
import { watchCharts, watchHistory } from "../../shared/activity";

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
