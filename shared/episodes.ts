export interface SeasonSummary {
  season_number: number;
  episode_count: number;
  air_date?: string | null;
}

interface EpisodeNumber {
  season_number: number;
  episode_number: number;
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
