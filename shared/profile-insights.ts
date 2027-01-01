import { viewingHistory } from "./activity";
import type { ProgressMap, Review } from "./backup";
import { todayInTurkey } from "./episodes";
import type { WatchEvent } from "./watch-events";

// Profil sayfasının tarihli özetleri. Yalnızca tarihi kayıtlı izlemeler sayılır;
// toplu işaretlenen sezonlara ve tarihsiz filmlere tarih uydurulmaz.

const DAY = 86_400_000;
const WEEKS = 53;
const iso = (time: number) => new Date(time).toISOString().slice(0, 10);

export interface InsightItem extends Review {
  id: number;
  type: string;
  title: string;
  status: string;
  poster: string | null;
  runtime?: number;
}

export function streaks(dates: Iterable<string>, today = todayInTurkey()) {
  let longest = 0;
  let run = 0;
  let previous = 0;
  for (const date of [...new Set(dates)].sort()) {
    const time = Date.parse(date);
    run = time - previous === DAY ? run + 1 : 1;
    previous = time;
    longest = Math.max(longest, run);
  }
  // Bugün henüz izlenmediyse dünden gelen seri sürüyor sayılır.
  return { longest, current: Date.parse(today) - previous <= DAY ? run : 0 };
}

/** Son 53 haftanın günleri; ilk gün pazartesi, son gün bugün. */
export function watchCalendar(dates: string[], today = todayInTurkey()) {
  const end = Date.parse(today);
  const weekday = (new Date(end).getUTCDay() + 6) % 7;
  const start = end - (weekday + (WEEKS - 1) * 7) * DAY;
  const counts = new Map<string, number>();
  for (const date of dates) {
    if (date >= iso(start) && date <= today) counts.set(date, (counts.get(date) ?? 0) + 1);
  }
  const days = Array.from({ length: (end - start) / DAY + 1 }, (_, i) => {
    const date = iso(start + i * DAY);
    return { date, count: counts.get(date) ?? 0 };
  });
  const months: { week: number; month: number }[] = [];
  for (const [i, { date }] of days.entries()) {
    if (date.endsWith("-01")) months.push({ week: Math.floor(i / 7), month: Number(date.slice(5, 7)) - 1 });
  }
  return { days, months, activeDays: counts.size, ...streaks(counts.keys(), today) };
}

export function topRated<T extends InsightItem>(items: T[], limit = 5) {
  return items
    .filter((item) => item.userRating != null && item.userRating >= 1 && item.userRating <= 10)
    .sort((a, b) => b.userRating! - a.userRating! || (b.watchedDate ?? "").localeCompare(a.watchedDate ?? ""))
    .slice(0, limit);
}

/** Favoriler ve yüksek puanlar tek listede; aynı yapım iki kez çıkmaz. */
export function favourites<T extends InsightItem>(list: Record<string, T>, favouriteKeys: string[] = [], limit = 5) {
  const picked = new Set(favouriteKeys);
  const items = Object.entries(list)
    .filter(([key, item]) => picked.has(key) || (item.userRating ?? 0) >= 6)
    .map(([, item]) => item);
  const rated = topRated(items, items.length);
  return [...rated, ...items.filter((item) => !rated.includes(item))].slice(0, limit);
}

/** Geniş görseli olan yapımlar, en son dokunulan önce; izlemeye başlananlar üstte. */
export function latestScenes<T extends InsightItem & { backdrop?: string | null; updatedAt: number }>(
  list: Record<string, T>, progress: ProgressMap = {},
) {
  const touched = (item: T) => {
    const key = `${item.type}:${item.id}`;
    return Object.entries(progress).reduce(
      (at, [k, p]) => (k === key || k.startsWith(`${key}:`) ? Math.max(at, p.updatedAt) : at),
      item.updatedAt,
    );
  };
  return Object.values(list)
    .filter((item) => item.backdrop)
    .map((item) => ({ item, started: Number(item.status !== "plan"), at: touched(item) }))
    .sort((a, b) => b.started - a.started || b.at - a.at)
    .map(({ item }) => item);
}

/** İzlemeye başlanan yapımların türleri, yapım sayısına göre. */
export function topGenres(items: { status: string; genres?: string[] }[], limit = 6) {
  const counts = new Map<string, number>();
  for (const { status, genres } of items) {
    if (status === "plan") continue;
    for (const name of new Set(genres?.map((genre) => genre.trim()).filter(Boolean))) {
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }
  return [...counts].map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "tr"))
    .slice(0, limit);
}

export interface YearSummary<T> {
  year: string;
  episodes: number;
  movies: number;
  minutes: number;
  activeDays: number;
  longest: number;
  /** En çok vakit geçirilen yapım. */
  top?: T;
  genre?: string;
}

/** Tarihli bölüm ya da film içeren yıllar, yeniden eskiye. */
export function yearSummaries<T extends InsightItem>(
  list: Record<string, T>, events: WatchEvent[] = [], today = todayInTurkey(),
): YearSummary<T>[] {
  interface Tally { episodes: number; movies: number; dates: string[]; spent: Map<string, number> }
  const years = new Map<string, Tally>();
  for (const entry of viewingHistory(list, events, today)) {
    // Dizinin geneline yazılan tarih kaç bölüm izlendiğini söylemez.
    if (!entry.episodeKey && entry.type !== "movie") continue;
    const name = entry.watchedDate.slice(0, 4);
    const year: Tally = years.get(name) ?? { episodes: 0, movies: 0, dates: [], spent: new Map() };
    years.set(name, year);
    if (entry.episodeKey) year.episodes++;
    else year.movies++;
    year.dates.push(entry.watchedDate);
    const key = `${entry.type}:${entry.id}`;
    year.spent.set(key, (year.spent.get(key) ?? 0) + (entry.runtime ?? (entry.episodeKey ? 45 : 110)));
  }
  return [...years].sort(([a], [b]) => b.localeCompare(a)).map(([year, { episodes, movies, dates, spent }]) => {
    const ranked = [...spent].sort((a, b) => b[1] - a[1]);
    const watched = ranked.flatMap(([key]) => list[key] ? [{ genres: list[key].genres, status: "done" }] : []);
    return {
      year, episodes, movies,
      minutes: ranked.reduce((sum, [, minutes]) => sum + minutes, 0),
      activeDays: new Set(dates).size,
      longest: streaks(dates, today).longest,
      top: ranked[0] && list[ranked[0][0]],
      genre: topGenres(watched, 1)[0]?.name,
    };
  });
}
