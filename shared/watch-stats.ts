import { extraWatchMinutes } from "./activity";
import type { WatchEvent } from "./watch-events";

interface Watchable {
  list: Record<string, { type: string; status: string; runtime?: number }>;
  watched: Record<string, string[]>;
  watchEvents?: WatchEvent[];
}

/** Listem ve profil sayfasındaki özet sayılar. */
export function watchStats({ list, watched, watchEvents }: Watchable) {
  const items = Object.values(list);
  let episodes = 0;
  let minutes = extraWatchMinutes(list, watched, watchEvents);
  for (const [k, eps] of Object.entries(watched)) {
    episodes += eps.length;
    minutes += eps.length * (list[k]?.runtime ?? 45);
  }
  const movies = items.filter((i) => i.type === "movie" && i.status === "done");
  minutes += movies.reduce((n, m) => n + (m.runtime ?? 110), 0);
  return {
    episodes,
    movies: movies.length,
    finishedShows: items.filter((i) => i.type !== "movie" && i.status === "done").length,
    minutes,
  };
}

export function formatHours(min: number) {
  const h = Math.round(min / 60);
  if (h < 48) return `${h} saat`;
  const d = Math.floor(h / 24);
  return h % 24 ? `${d} gün ${h % 24} saat` : `${d} gün`;
}
