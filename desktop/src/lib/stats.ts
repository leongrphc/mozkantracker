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
  diaryEntries: TrackedItem[];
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

const MONTH_NAMES = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];

export function computeWatchStats(state: TrackerState, now = new Date()): WatchStats {
  const items = Object.values(state.list);
  let totalEpisodes = 0;
  let totalMinutes = 0;

  for (const [k, eps] of Object.entries(state.watched)) {
    if (k.startsWith("tvm:")) continue;
    totalEpisodes += eps.length;
    totalMinutes += eps.length * (state.list[k]?.runtime ?? 45);
  }

  let finishedMovies = 0;
  let finishedShows = 0;
  let watchingCount = 0;
  let ratingSum = 0;
  let ratingCount = 0;

  const bucketMap = new Map<number, number>();
  for (let r = 1; r <= 10; r++) bucketMap.set(r, 0);

  const genreMap = new Map<string, number>();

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
    if (typeof item.userRating === "number" && item.userRating >= 1 && item.userRating <= 10) {
      ratingSum += item.userRating;
      ratingCount += 1;
      const rounded = Math.round(item.userRating);
      bucketMap.set(rounded, (bucketMap.get(rounded) ?? 0) + 1);
    }
    for (const g of item.genres ?? []) {
      const clean = g.trim();
      if (clean) genreMap.set(clean, (genreMap.get(clean) ?? 0) + 1);
    }
  }

  const months: MonthlyActivity[] = [];
  const monthIndex = new Map<string, number>();
  for (let offset = 11; offset >= 0; offset--) {
    const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    monthIndex.set(key, months.length);
    months.push({
      month: key,
      label: MONTH_NAMES[d.getMonth()],
      count: 0,
    });
  }

  for (const item of items) {
    const monthKey = item.watchedDate
      ? item.watchedDate.slice(0, 7)
      : new Date(item.updatedAt).toISOString().slice(0, 7);
    const idx = monthIndex.get(monthKey);
    if (idx !== undefined && (item.status === "done" || item.status === "watching" || Boolean(item.watchedDate))) {
      months[idx].count += 1;
    }
  }

  const ratingBuckets = Array.from(bucketMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([rating, count]) => ({ rating, count }));

  const topGenres = Array.from(genreMap.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "tr-TR"))
    .slice(0, 6)
    .map(([name, count]) => ({ name, count }));

  const topRated = items
    .filter((i) => typeof i.userRating === "number")
    .sort((a, b) => (b.userRating ?? 0) - (a.userRating ?? 0) || b.updatedAt - a.updatedAt)
    .slice(0, 6);

  const diaryEntries = items
    .filter((i) => Boolean(i.watchedDate) || Boolean(i.note))
    .sort((a, b) => {
      const da = a.watchedDate ?? new Date(a.updatedAt).toISOString().slice(0, 10);
      const db = b.watchedDate ?? new Date(b.updatedAt).toISOString().slice(0, 10);
      return db.localeCompare(da) || b.updatedAt - a.updatedAt;
    });

  return {
    totalHours: Math.round(totalMinutes / 60),
    totalEpisodes,
    finishedMovies,
    finishedShows,
    watchingCount,
    totalTracked: items.length,
    avgUserRating: ratingCount > 0 ? Math.round((ratingSum / ratingCount) * 10) / 10 : null,
    ratingBuckets,
    topGenres,
    monthlyActivity: months,
    topRated,
    diaryEntries,
  };
}

export function formatWrappedSummaryText(stats: WatchStats): string {
  const lines = [
    "mozkantracker İzleme Özeti",
    `• Toplam İzleme: ${stats.totalHours} saat`,
    `• Biten Film: ${stats.finishedMovies} · Biten Dizi: ${stats.finishedShows}`,
    `• İzlenen Bölüm: ${stats.totalEpisodes}`,
  ];
  if (stats.avgUserRating !== null) {
    lines.push(`• Ortalama Puanım: ${stats.avgUserRating}/10`);
  }
  if (stats.topGenres.length > 0) {
    lines.push(`• Favori Türler: ${stats.topGenres.slice(0, 3).map((g) => g.name).join(", ")}`);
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
