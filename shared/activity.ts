import type { Review } from "./backup";
import { todayInTurkey } from "./episodes";

const MONTH_NAMES = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];

export function watchHistory<T extends Review>(items: T[], today = todayInTurkey()) {
  return items.filter((item): item is T & { watchedDate: string } => {
    const date = item.watchedDate;
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) return false;
    const parsed = new Date(date);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
  }).sort((a, b) => b.watchedDate.localeCompare(a.watchedDate));
}

export function watchCharts(items: Review[], now = new Date()) {
  const today = todayInTurkey(now);
  const [year, month] = today.split("-").map(Number);
  const monthlyActivity = Array.from({ length: 12 }, (_, index) => {
    const date = new Date(Date.UTC(year, month - 12 + index, 1));
    return {
      month: date.toISOString().slice(0, 7),
      label: MONTH_NAMES[date.getUTCMonth()],
      count: 0,
    };
  });
  const months = new Map(monthlyActivity.map((entry) => [entry.month, entry]));
  for (const item of watchHistory(items, today)) {
    const entry = months.get(item.watchedDate.slice(0, 7));
    if (entry) entry.count++;
  }

  const ratingBuckets = Array.from({ length: 10 }, (_, index) => ({ rating: index + 1, count: 0 }));
  const genres = new Map<string, number>();
  let sum = 0;
  let count = 0;
  for (const { userRating, genres: names } of items) {
    if (userRating != null && userRating >= 1 && userRating <= 10) {
      ratingBuckets[Math.round(userRating) - 1].count++;
      sum += userRating;
      count++;
    }
    for (const name of new Set(names?.map((genre) => genre.trim()).filter(Boolean))) {
      genres.set(name, (genres.get(name) ?? 0) + 1);
    }
  }
  const topGenres = Array.from(genres, ([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "tr-TR"))
    .slice(0, 6);

  return {
    monthlyActivity, ratingBuckets, topGenres,
    avgUserRating: count ? Math.round(sum / count * 10) / 10 : null,
  };
}
