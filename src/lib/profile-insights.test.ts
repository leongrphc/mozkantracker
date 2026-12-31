import { expect, it } from "vitest";
import { streaks, topGenres, topRated, watchCalendar, yearSummaries } from "../../shared/profile-insights";
import { cleanName } from "./account-name";

const item = (id: number, type: string, extra = {}) =>
  ({ id, type, title: `${type}${id}`, status: "watching", poster: null, ...extra });
const event = (id: string, itemKey: string, watchedDate: string, episodeKey?: string) =>
  ({ id, itemKey, episodeKey, watchedDate, updatedAt: 1 });

it("seriler ay ve yıl sınırını aşar; dün biten seri sürer, önceki gün biten sürmez", () => {
  const dates = ["2025-12-31", "2026-01-01", "2026-01-01", "2026-01-02", "2025-12-20"];
  expect(streaks(dates, "2026-01-02")).toEqual({ longest: 3, current: 3 });
  expect(streaks(dates, "2026-01-03")).toEqual({ longest: 3, current: 3 });
  expect(streaks(dates, "2026-01-04")).toEqual({ longest: 3, current: 0 });
  expect(streaks([], "2026-01-04")).toEqual({ longest: 0, current: 0 });
});

it("takvim pazartesi başlar, bugün biter ve pencere dışını saymaz", () => {
  for (const today of ["2026-12-31", "2027-01-03", "2027-01-04"]) {
    const { days, activeDays } = watchCalendar([today, today, "2020-01-01"], today);
    expect(new Date(days[0].date).getUTCDay()).toBe(1);
    expect(days.at(-1)).toEqual({ date: today, count: 2 });
    expect(Math.ceil(days.length / 7)).toBe(53);
    expect(activeDays).toBe(1);
  }
});

it("yıl özeti yalnızca tarihli bölüm ve filmleri sayar", () => {
  const list = {
    "tv:1": item(1, "tv", { runtime: 60, genres: ["Dram"], watchedDate: "2026-03-01" }),
    "tv:2": item(2, "tv", { runtime: 20, genres: ["Komedi"] }),
    "movie:3": item(3, "movie", { status: "done", watchedDate: "2026-02-01", genres: ["Komedi"] }),
    "movie:4": item(4, "movie", { status: "done" }),
  };
  const events = [
    event("a", "tv:1", "2026-01-01", "s1e1"), event("b", "tv:1", "2026-01-02", "s1e2"),
    event("c", "tv:1", "2025-12-31", "s1e0"), event("d", "tv:2", "2026-01-02", "s1e1"),
    event("e", "tv:99", "2026-01-02", "s1e1"),
  ];
  const [current, previous] = yearSummaries(list, events, "2026-12-31");
  expect(current).toMatchObject({ year: "2026", episodes: 3, movies: 1, minutes: 250, activeDays: 3, longest: 2, genre: "Komedi" });
  expect(current.top?.id).toBe(1);
  expect(previous).toMatchObject({ year: "2025", episodes: 1, movies: 0 });
  expect(yearSummaries({}, [], "2026-12-31")).toEqual([]);
});

it("zevk: plan listesi türlere girmez, puanlar yüksekten sıralanır", () => {
  expect(topGenres([
    { status: "plan", genres: ["Korku"] }, { status: "done", genres: ["Dram", "Dram "] }, { status: "watching" },
  ])).toEqual([{ name: "Dram", count: 1 }]);
  const rated = [item(1, "tv", { userRating: 7 }), item(2, "tv"), item(3, "tv", { userRating: 9.5 })];
  expect(topRated(rated).map((i) => i.id)).toEqual([3, 1]);
});

it("ad: boşluk ve denetim karakterleri temizlenir, boş ya da uzun ad kabul edilmez", () => {
  expect(cleanName("  Mustafa \n Özkan\u0000 ")).toBe("Mustafa Özkan");
  expect(cleanName(" \t ")).toBeNull();
  expect(cleanName("a".repeat(41))).toBeNull();
  expect(cleanName(5)).toBeNull();
});
