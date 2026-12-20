export interface SeasonSummary {
  season_number: number;
  episode_count: number;
  air_date?: string | null;
}

interface EpisodeNumber {
  season_number: number;
  episode_number: number;
  air_date?: string | null;
}

export interface Schedule {
  seasons: SeasonSummary[];
  last_episode_to_air?: EpisodeNumber | null;
  next_episode_to_air?: EpisodeNumber | null;
}

export function todayInTurkey(now = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul" }).format(now);
}

/** TMDB season totals also include announced episodes. Bound them by the actual broadcast. */
export function airedSeasons(schedule: Schedule, today = todayInTurkey()) {
  const last = schedule.last_episode_to_air;
  const next = schedule.next_episode_to_air;
  const seasons: { season: number; count: number }[] = [];
  for (const { season_number: season, episode_count, air_date } of schedule.seasons) {
    if (season <= 0 || (air_date && air_date > today)) continue;
    let count = episode_count;
    if (last && last.season_number > 0) {
      if (season > last.season_number) continue;
      if (season === last.season_number) count = Math.min(count, last.episode_number);
    } else if (!air_date) continue;
    if (next && next.season_number > 0) {
      if (season > next.season_number) continue;
      if (season === next.season_number) count = Math.min(count, next.episode_number - 1);
    }
    if (count > 0) seasons.push({ season, count });
  }
  return seasons.sort((a, b) => a.season - b.season);
}

export type EpisodePosition = { season: number; episode: number };

export function nextAired(schedule: Schedule, after: EpisodePosition) {
  for (const { season, count } of airedSeasons(schedule)) {
    if (season > after.season) return { season, episode: 1 };
    if (season === after.season && after.episode < count) {
      return { season, episode: after.episode + 1 };
    }
  }
  return null;
}

/**
 * Bölüm son `days` gün içinde mi yayınlandı (bugün dahil)? Tarihler TMDB'nin
 * YYYY-AA-GG biçiminde; "Bu hafta yeni bölüm" rafı için.
 */
export function airedWithinDays(date: string | null | undefined, days: number, today = todayInTurkey()) {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const age = daysSince(date, today);
  return age >= 0 && age < days;
}

/** YYYY-AA-GG tarihinden bugüne kaç gün geçti (bugün: 0). */
export function daysSince(date: string, today = todayInTurkey()) {
  return Math.round((Date.parse(today) - Date.parse(date)) / 86_400_000);
}

/** Yayınlanan son bölüm (TMDB): son `days` gün içindeyse sırası ve tarihi. */
export function recentEpisode(schedule: Schedule, days = 7, today = todayInTurkey()) {
  const last = schedule.last_episode_to_air;
  if (!last || last.season_number <= 0 || !airedWithinDays(last.air_date, days, today)) return null;
  return { season: last.season_number, episode: last.episode_number, date: last.air_date as string };
}

/**
 * "Bu hafta yeni bölüm" rafına girer mi: son 7 günde çıkan bölüm izlenmemiş ve
 * kullanıcı ona yetişmiş (önceki bölümlerin hepsi izli) ya da diziyi bitirdim
 * demiş. Geride kalınan diziler "devam et / sıradaki" rafında kalır; iki raf
 * aynı diziyi göstermez.
 */
export function freshEpisode(
  status: string,
  recent: { season: number; episode: number; date: string } | null | undefined,
  watched: readonly string[],
  nextUp: EpisodePosition | null | undefined,
) {
  if (!recent || watched.includes(`s${recent.season}e${recent.episode}`)) return null;
  const caughtUp = nextUp?.season === recent.season && nextUp.episode === recent.episode;
  return caughtUp || status === "done" ? recent : null;
}
