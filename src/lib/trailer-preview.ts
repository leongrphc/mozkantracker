import {
  TRAILER_VIDEO_LANGUAGES,
  fetchTrailerKey as fetchSharedTrailerKey,
  type PreviewKind,
  type TrailerVideo,
} from "../../shared/trailer-preview";

export * from "../../shared/trailer-preview";

type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

/** Web: fragmanlar sitenin TMDB vekilinden istenir (/api/tmdb). */
export function trailerVideosUrl(type: PreviewKind, id: number): string {
  const params = new URLSearchParams({
    path: `/${type}/${id}/videos`,
    include_video_language: TRAILER_VIDEO_LANGUAGES,
  });
  return `/api/tmdb?${params}`;
}

/** Kartın YouTube fragman anahtarı; fragman yoksa ya da istek başarısızsa null. */
export function fetchTrailerKey(type: PreviewKind, id: number, fetcher: Fetcher = fetch) {
  return fetchSharedTrailerKey(type, id, async () => {
    const r = await fetcher(trailerVideosUrl(type, id));
    if (!r.ok) throw new Error(`tmdb ${r.status}`);
    const data = (await r.json()) as { results?: TrailerVideo[] };
    return data.results ?? [];
  });
}
