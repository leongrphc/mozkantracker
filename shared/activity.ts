import { validWatchDate, type WatchEvent } from "./watch-events";
import type { Review } from "./backup";
import { todayInTurkey } from "./episodes";

const MONTH_NAMES = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];

export function watchHistory<T extends Review>(items: T[], today = todayInTurkey()) {
  return items.filter((item): item is T & { watchedDate: string } => {
    const date = item.watchedDate;
    return Boolean(date && validWatchDate(date, today));
  }).sort((a, b) => b.watchedDate.localeCompare(a.watchedDate));
}

export type HistoryEntry<T> = T & { eventId?: string; episodeKey?: string; watchedDate: string };

export function viewingHistory<T extends Review>(
  list: Record<string, T>, events: WatchEvent[] = [], today = todayInTurkey(),
): HistoryEntry<T>[] {
  // Keep the editable review date as one title-level viewing, separate from explicit repeats.
  const entries: HistoryEntry<T>[] = watchHistory(Object.values(list), today);
  for (const event of events) {
    const item = list[event.itemKey];
    if (item && validWatchDate(event.watchedDate, today)) {
      entries.push({ ...item, watchedDate: event.watchedDate, eventId: event.id, episodeKey: event.episodeKey });
    }
  }
  return entries.sort((a, b) => b.watchedDate.localeCompare(a.watchedDate));
}

// The summary already includes completed movies and each checked episode once.
// A series-level date cannot tell us how many episodes were watched.
export function extraWatchMinutes(
  list: Record<string, Review & { type: string; status: string; runtime?: number }>,
  watched: Record<string, string[]>, events: WatchEvent[] = [],
) {
  const counted = new Set<string>();
  let minutes = 0;
  for (const { itemKey, episodeKey } of events) {
    const item = list[itemKey];
    if (!item) continue;
    const key = episodeKey ? itemKey + ":" + episodeKey : itemKey;
    if (episodeKey) {
      if (counted.has(key) || !watched[itemKey]?.includes(episodeKey)) minutes += item.runtime ?? 45;
    } else if (item.type === "movie") {
      if (counted.has(key) || item.status !== "done" || item.watchedDate) minutes += item.runtime ?? 110;
    }
    counted.add(key);
  }
  return minutes;
}

export function watchCharts(items: Review[], now = new Date(), events: WatchEvent[] = []) {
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
  for (const item of watchHistory([...items, ...events], today)) {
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
