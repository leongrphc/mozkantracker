import { extraWatchMinutes, watchCharts, viewingHistory } from "../../../shared/activity";
import { todayInTurkey } from "../../../shared/episodes";
import { epKey, itemKey, type PlaybackProgress, type TrackedItem, type TrackerState } from "./tracker";
import { nextAired, type Schedule } from "../../../shared/episodes";

export interface MonthlyActivity {
  month: string;
  label: string;
  count: number;
}

export interface WatchStats {
  totalHours: number;
  totalEpisodes: number;
  finishedMovies: number;
  finishedShows: number;
  watchingCount: number;
  totalTracked: number;
  avgUserRating: number | null;
  ratingBuckets: { rating: number; count: number }[];
  topGenres: { name: string; count: number }[];
  monthlyActivity: MonthlyActivity[];
  topRated: TrackedItem[];
  diaryEntries: (TrackedItem & { eventId?: string; episodeKey?: string })[];
}

function parseEpisodeKey(ek: string): { season: number; episode: number } | null {
  const m = /^s(\d+)e(\d+)$/i.exec(ek);
  if (!m) return null;
  return { season: Number(m[1]), episode: Number(m[2]) };
}

export function computeNextEpisode(
  watchedEps: string[],
  progress: PlaybackProgress | undefined,
  schedule: Schedule | undefined,
): { season: number; episode: number } | null {
  const watchedSet = new Set(watchedEps);
  if (
    progress?.season &&
    progress.episode &&
    !watchedSet.has(epKey(progress.season, progress.episode))
  ) {
    return { season: progress.season, episode: progress.episode };
  }

  let best: { season: number; episode: number } | null = null;
  for (const ek of watchedEps) {
    const parsed = parseEpisodeKey(ek);
    if (!parsed) continue;
    if (
      !best ||
      parsed.season > best.season ||
      (parsed.season === best.season && parsed.episode > best.episode)
    ) {
      best = parsed;
    }
  }

  if (!schedule) return null;
  return nextAired(schedule, best ?? { season: 0, episode: 0 });
}

export function computeWatchStats(state: TrackerState, now = new Date()): WatchStats {
  const items = Object.values(state.list);
  let totalEpisodes = 0;
  let totalMinutes = extraWatchMinutes(state.list, state.watched, state.watchEvents);

  for (const [k, eps] of Object.entries(state.watched)) {
    if (k.startsWith("tvm:")) continue;
    totalEpisodes += eps.length;
    totalMinutes += eps.length * (state.list[k]?.runtime ?? 45);
  }

  let finishedMovies = 0;
  let finishedShows = 0;
  let watchingCount = 0;

  for (const item of items) {
    if (item.status === "watching") watchingCount += 1;
    if (item.status === "done") {
      if (item.type === "movie") {
        finishedMovies += 1;
        totalMinutes += item.runtime ?? 110;
      } else {
        finishedShows += 1;
      }
    }
  }

  const topRated = items
    .filter((i) => typeof i.userRating === "number")
    .sort((a, b) => (b.userRating ?? 0) - (a.userRating ?? 0) || b.updatedAt - a.updatedAt)
    .slice(0, 6);

  const events = state.watchEvents?.filter((e) => state.list[e.itemKey]);
  const dated = viewingHistory(state.list, events, todayInTurkey(now));
  const datedItems = new Set(dated.map(trackedKey));
  const diaryEntries = [...dated, ...items.filter((item) => item.note && !datedItems.has(trackedKey(item)))];

  return {
    totalHours: Math.round(totalMinutes / 60),
    totalEpisodes,
    finishedMovies,
    finishedShows,
    watchingCount,
    totalTracked: items.length,
    ...watchCharts(items, now, events),
    topRated,
    diaryEntries,
  };
}

export function formatWrappedSummaryText(stats: WatchStats): string {
  const lines = [
    "mozkantracker İzleme Özeti",
    `• Tahmini İzleme Süresi: ${stats.totalHours} saat`,
    `• Biten Film: ${stats.finishedMovies} · Biten Dizi: ${stats.finishedShows}`,
    `• İzlenen Bölüm: ${stats.totalEpisodes}`,
  ];
  if (stats.avgUserRating !== null) {
    lines.push(`• Ortalama Puanım: ${stats.avgUserRating}/10`);
  }
  if (stats.topGenres.length > 0) {
    lines.push(`• Listemdeki Türler: ${stats.topGenres.slice(0, 3).map((g) => g.name).join(", ")}`);
  }
  if (stats.topRated.length > 0) {
    lines.push(
      `• En Yüksek Puanlı: ${stats.topRated
        .slice(0, 3)
        .map((i) => `${i.title} (${i.userRating}/10)`)
        .join(", ")}`,
    );
  }
  return lines.join("\n");
}

export function cardFromTracked(item: TrackedItem) {
  return {
    id: item.id,
    type: item.type,
    title: item.title,
    originalTitle: item.originalTitle,
    year: item.year,
    poster: item.poster,
    rating: item.rating,
    backdrop: null,
  };
}

export function trackedKey(item: TrackedItem): string {
  return itemKey(item.type, item.id);
}
