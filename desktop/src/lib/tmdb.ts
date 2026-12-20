import { TRAILER_VIDEO_LANGUAGES, type TrailerVideo } from "../../../shared/trailer-preview";
import { discoverOptions, discoverParams, type Filters } from "../../../shared/discovery";
import { rankSimilar } from "../../../shared/recommendations";
import { getTitleLang, getUiLang } from "./i18n";
import { desktopApi, isTauriRuntime } from "./tauri-api";
import type { Schedule } from "../../../shared/episodes";

const API = "https://api.themoviedb.org/3";
const IMG = "https://image.tmdb.org/t/p";
const KEY_STORAGE = "mozkantracker.desktop.tmdb_key";
export const TMDB_PROXY_URL = (
  import.meta.env.VITE_TMDB_PROXY_URL || "https://watch.mozkan.com.tr/api/tmdb"
).trim();

export type TmdbMediaType = "movie" | "tv";

export function getTmdbCredential(): string {
  return (
    localStorage.getItem(KEY_STORAGE) ||
    import.meta.env.VITE_TMDB_READ_TOKEN ||
    import.meta.env.VITE_TMDB_API_KEY ||
    ""
  ).trim();
}

export function setTmdbCredential(val: string) {
  const clean = val.trim();
  if (!clean) localStorage.removeItem(KEY_STORAGE);
  else localStorage.setItem(KEY_STORAGE, clean);
}

export function hasPersonalTmdbKey(): boolean {
  return Boolean(getTmdbCredential());
}

export function hasTmdbKey(): boolean {
  return hasPersonalTmdbKey() || Boolean(TMDB_PROXY_URL);
}

export function tmdbImg(
  path: string | null | undefined,
  size: "w185" | "w342" | "w500" | "w780" | "w1280" = "w342",
): string | null {
  return path ? `${IMG}/${size}${path}` : null;
}

async function tmdbFetch<T>(
  path: string,
  params: Record<string, string | number | undefined> = {},
): Promise<T> {
  const cred = getTmdbCredential();

  const lang = getUiLang() === "en" ? "en-US" : "tr-TR";
  const stringParams: Record<string, string> = { language: lang };
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") stringParams[k] = String(v);
  }

  if (isTauriRuntime()) {
    return desktopApi.tmdbRequest<T>(cred, path, stringParams);
  }

  if (!cred) {
    if (!TMDB_PROXY_URL) {
      throw new Error("TMDB API anahtarı veya hazır sunucu adresi tanımlı değil.");
    }
    const url = new URL(TMDB_PROXY_URL);
    url.searchParams.set("path", path);
    for (const [k, v] of Object.entries(stringParams)) {
      url.searchParams.set(k, v);
    }
    const res = await fetch(url.toString());
    if (!res.ok) throw new Error(`TMDB sunucu hatası (${res.status})`);
    return (await res.json()) as T;
  }

  const isBearer = cred.length > 40 || cred.startsWith("eyJ");
  const url = new URL(API + path);
  for (const [k, v] of Object.entries(stringParams)) {
    url.searchParams.set(k, v);
  }
  if (!isBearer) url.searchParams.set("api_key", cred);

  const res = await fetch(url.toString(), {
    headers: isBearer ? { Authorization: `Bearer ${cred}` } : undefined,
  });
  if (!res.ok) throw new Error(`TMDB hatası (${res.status})`);
  return (await res.json()) as T;
}

export interface TmdbCard {
  id: number;
  type: TmdbMediaType;
  title: string;
  originalTitle?: string;
  originalLanguage?: string;
  year?: string;
  poster: string | null;
  backdrop?: string | null;
  rating?: number;
  overview?: string;
  genreIds?: number[];
}

export interface TmdbProvider {
  provider_id: number;
  provider_name: string;
  logo_path: string;
}

export interface TmdbWatchProviders {
  link?: string;
  flatrate?: TmdbProvider[];
  free?: TmdbProvider[];
  rent?: TmdbProvider[];
  buy?: TmdbProvider[];
}

export interface TmdbCast {
  id: number;
  name: string;
  character: string;
  profile_path: string | null;
}

export interface TmdbSeasonSummary {
  id: number;
  season_number: number;
  name: string;
  episode_count: number;
  air_date?: string | null;
  poster_path?: string | null;
}

export interface TmdbEpisode {
  id: number;
  episode_number: number;
  season_number: number;
  name: string;
  overview: string;
  air_date?: string | null;
  runtime?: number | null;
  still_path?: string | null;
  vote_average?: number;
}

export interface TmdbDetail {
  id: number;
  type: TmdbMediaType;
  title: string;
  originalTitle: string;
  originalLanguage?: string;
  tagline?: string;
  overview: string;
  year?: string;
  poster: string | null;
  backdrop: string | null;
  rating: number;
  runtime?: number;
  genres: { id: number; name: string }[];
  cast: TmdbCast[];
  providersTR?: TmdbWatchProviders;
  trailerKey?: string | null;
  seasons?: TmdbSeasonSummary[];
  numberOfEpisodes?: number;
  nextEpisodeToAir?: {
    air_date: string;
    episode_number: number;
    season_number: number;
    name: string;
  } | null;
  similar: TmdbCard[];
}

export interface TmdbPersonDetail {
  id: number;
  name: string;
  biography: string;
  birthday?: string | null;
  place_of_birth?: string | null;
  profile_path: string | null;
  credits: TmdbCard[];
}

interface RawMedia {
  id: number;
  media_type?: string;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  original_language?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  release_date?: string;
  first_air_date?: string;
  vote_average?: number;
  vote_count?: number;
  overview?: string;
  genre_ids?: number[];
}

function mapCard(r: RawMedia, fallbackType: TmdbMediaType): TmdbCard {
  const type: TmdbMediaType =
    r.media_type === "movie" || r.media_type === "tv" ? r.media_type : fallbackType;
  const date = r.release_date || r.first_air_date || "";
  const localized = r.title || r.name || "İsimsiz";
  const original = r.original_title || r.original_name;
  return {
    id: r.id,
    type,
    title: getTitleLang() === "original" && original ? original : localized,
    originalTitle: original,
    originalLanguage: r.original_language,
    year: date ? date.slice(0, 4) : undefined,
    poster: tmdbImg(r.poster_path, "w342"),
    backdrop: tmdbImg(r.backdrop_path, "w780"),
    rating: r.vote_average ? Math.round(r.vote_average * 10) / 10 : undefined,
    overview: r.overview,
    genreIds: r.genre_ids,
  };
}

export const TURKEY_PLATFORMS = [
  { id: 8, name: "Netflix" },
  { id: 119, name: "Prime Video" },
  { id: 337, name: "Disney+" },
  { id: 341, name: "BluTV / Max" },
  { id: 1796, name: "MUBI" },
  { id: 350, name: "Apple TV+" },
];

export const TMDB_GENRES = [
  { id: 28, name: "Aksiyon" },
  { id: 35, name: "Komedi" },
  { id: 18, name: "Dram" },
  { id: 27, name: "Korku" },
  { id: 878, name: "Bilim Kurgu" },
  { id: 53, name: "Gerilim" },
  { id: 10749, name: "Romantik" },
  { id: 16, name: "Animasyon" },
  { id: 80, name: "Suç" },
  { id: 14, name: "Fantastik" },
  { id: 99, name: "Belgesel" },
  { id: 12, name: "Macera" },
];

export async function tmdbTrending(type: "all" | TmdbMediaType = "all"): Promise<TmdbCard[]> {
  const data = await tmdbFetch<{ results: RawMedia[] }>(`/trending/${type}/week`);
  return data.results
    .filter((r) => r.media_type !== "person")
    .map((r) => mapCard(r, type === "tv" ? "tv" : "movie"));
}

export async function tmdbSearch(query: string): Promise<TmdbCard[]> {
  const data = await tmdbFetch<{ results: RawMedia[] }>("/search/multi", {
    query,
    include_adult: "false",
  });
  return data.results
    .filter((r) => r.media_type === "movie" || r.media_type === "tv")
    .map((r) => mapCard(r, "movie"));
}

export async function discoverPage(filters: Filters) {
  const params = discoverParams(discoverOptions(filters));
  const data = await tmdbFetch<{ results: RawMedia[]; total_pages: number }>(
    `/discover/${filters.tur}`, params,
  );
  return {
    items: data.results.map((item) => mapCard(item, filters.tur)),
    pages: Math.min(data.total_pages, 500),
  };
}

export async function tmdbDiscover(opts: {
  type: TmdbMediaType;
  genreId?: number;
  providerId?: number;
  sortBy?: string;
  year?: number;
  minRating?: number;
  page?: number;
}): Promise<TmdbCard[]> {
  const data = await tmdbFetch<{ results: RawMedia[] }>(`/discover/${opts.type}`, {
    watch_region: "TR",
    with_watch_providers: opts.providerId,
    with_genres: opts.genreId,
    sort_by: opts.sortBy || "popularity.desc",
    "vote_average.gte": opts.minRating,
    "vote_count.gte": opts.minRating ? 100 : 20,
    page: opts.page ?? 1,
    ...(opts.year
      ? opts.type === "movie"
        ? { primary_release_year: opts.year }
        : { first_air_date_year: opts.year }
      : {}),
  });
  return data.results.map((r) => mapCard(r, opts.type));
}

/** Başlığın TMDB videoları (kart üzerine gelince fragman önizlemesi). */
export async function tmdbVideos(type: TmdbMediaType, id: number): Promise<TrailerVideo[]> {
  const data = await tmdbFetch<{ results?: TrailerVideo[] }>(`/${type}/${id}/videos`, {
    include_video_language: TRAILER_VIDEO_LANGUAGES,
  });
  return data.results ?? [];
}

export async function tmdbDetail(type: TmdbMediaType, id: number): Promise<TmdbDetail> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const data = await tmdbFetch<any>(`/${type}/${id}`, {
    append_to_response: "credits,videos,watch/providers,recommendations",
  });

  const videos = (data.videos?.results ?? []) as {
    site: string;
    type: string;
    key: string;
  }[];
  const trailer =
    videos.find((v) => v.site === "YouTube" && v.type === "Trailer") ||
    videos.find((v) => v.site === "YouTube");

  const date: string = data.release_date || data.first_air_date || "";
  const runtime: number | undefined =
    type === "movie" ? data.runtime : data.episode_run_time?.[0];

  const localized = data.title || data.name || "İsimsiz";
  const original = data.original_title || data.original_name || localized;
  return {
    id: data.id,
    type,
    title: getTitleLang() === "original" && original ? original : localized,
    originalTitle: original,
    originalLanguage: data.original_language,
    tagline: data.tagline,
    overview: data.overview || "",
    year: date ? date.slice(0, 4) : undefined,
    poster: tmdbImg(data.poster_path, "w500"),
    backdrop: tmdbImg(data.backdrop_path, "w1280"),
    rating: data.vote_average ? Math.round(data.vote_average * 10) / 10 : 0,
    runtime,
    genres: data.genres ?? [],
    cast: (data.credits?.cast ?? []).slice(0, 12),
    providersTR: data["watch/providers"]?.results?.TR,
    trailerKey: trailer?.key ?? null,
    seasons: (data.seasons ?? []).filter((s: TmdbSeasonSummary) => s.season_number > 0),
    numberOfEpisodes: data.number_of_episodes,
    nextEpisodeToAir: data.next_episode_to_air ?? null,
    similar: rankSimilar<RawMedia>(type, id, data.genres ?? [], data.recommendations?.results ?? [])
      .slice(0, 12)
      .map((r) => mapCard(r, type)),
  };
}

export function tmdbSchedule(tvId: number) {
  return tmdbFetch<Schedule>(`/tv/${tvId}`);
}

export async function tmdbSeason(tvId: number, seasonNumber: number): Promise<TmdbEpisode[]> {
  const data = await tmdbFetch<{ episodes: TmdbEpisode[] }>(
    `/tv/${tvId}/season/${seasonNumber}`,
  );
  return data.episodes ?? [];
}

export async function tmdbRecommendations(
  type: TmdbMediaType,
  id: number,
): Promise<TmdbCard[]> {
  const data = await tmdbFetch<{
    genres?: { id: number }[];
    recommendations?: { results: RawMedia[] };
  }>(`/${type}/${id}`, { append_to_response: "recommendations" });
  return rankSimilar(type, id, data.genres ?? [], data.recommendations?.results ?? [])
    .map((r) => mapCard(r, type));
}

export async function tmdbPerson(personId: number): Promise<TmdbPersonDetail> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const data = await tmdbFetch<any>(`/person/${personId}`, {
    append_to_response: "combined_credits",
  });
  const cast = ((data.combined_credits?.cast ?? []) as RawMedia[])
    .filter((c) => c.media_type === "movie" || c.media_type === "tv")
    .sort((a, b) => (b.vote_average ?? 0) - (a.vote_average ?? 0))
    .slice(0, 24)
    .map((c) => mapCard(c, "movie"));

  return {
    id: data.id,
    name: data.name,
    biography: data.biography || "",
    birthday: data.birthday,
    place_of_birth: data.place_of_birth,
    profile_path: tmdbImg(data.profile_path, "w342"),
    credits: cast,
  };
}
