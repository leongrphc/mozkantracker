const ALLOWED_PATH_PATTERNS = [
  /^\/trending\/(all|movie|tv)\/(day|week)$/,
  /^\/search\/(multi|movie|tv)$/,
  /^\/discover\/(movie|tv)$/,
  /^\/(movie|tv)\/\d+$/,
  // Kart üzerine gelince fragman önizlemesi (components/trailer-preview.tsx).
  /^\/(movie|tv)\/\d+\/videos$/,
  /^\/tv\/\d+\/season\/\d+$/,
  /^\/person\/\d+$/,
];

export const ALLOWED_TMDB_PARAMS = new Set([
  "language",
  "query",
  "include_adult",
  "page",
  "watch_region",
  "with_watch_providers",
  "with_genres",
  "with_watch_monetization_types",
  "primary_release_date.gte",
  "primary_release_date.lte",
  "first_air_date.gte",
  "first_air_date.lte",
  "with_runtime.lte",
  "with_original_language",
  "sort_by",
  "vote_average.gte",
  "vote_count.gte",
  "primary_release_year",
  "first_air_date_year",
  "append_to_response",
  "include_video_language",
]);

export function isAllowedTmdbPath(path: string): boolean {
  if (!path.startsWith("/") || path.includes("..") || /[?#\s]/.test(path)) {
    return false;
  }
  return ALLOWED_PATH_PATTERNS.some((re) => re.test(path));
}

export function sanitizeTmdbParams(searchParams: URLSearchParams): URLSearchParams {
  const out = new URLSearchParams();
  for (const [k, v] of searchParams.entries()) {
    if (!ALLOWED_TMDB_PARAMS.has(k)) continue;
    const clean = v.trim();
    if (!clean) continue;
    out.set(k, clean.slice(0, 160));
  }
  if (!out.has("language")) {
    out.set("language", "tr-TR");
  }
  return out;
}

/**
 * Önbellek anahtarı: yol ve temizlenmiş parametreler, sıralı. Aynı sorgu farklı
 * parametre sırasıyla gelse de tek kayıt tutulur; anahtar asla API anahtarı içermez.
 */
export function tmdbCacheKey(origin: string, path: string, params: URLSearchParams): string {
  const sorted = new URLSearchParams([...params.entries()].sort(([a], [b]) => a.localeCompare(b)));
  sorted.set("path", path);
  return `${origin}/api/tmdb?${sorted.toString()}`;
}
