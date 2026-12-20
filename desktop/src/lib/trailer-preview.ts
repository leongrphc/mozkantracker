import { fetchTrailerKey as fetchSharedTrailerKey, type PreviewKind } from "../../../shared/trailer-preview";
import { tmdbVideos } from "./tmdb";

export * from "../../../shared/trailer-preview";

/**
 * Masaüstü/iPhone: fragmanlar uygulamanın TMDB yolundan istenir (Rust tmdb_request,
 * önbellekli). Kullanıcının kendi anahtarı yoksa sitenin vekiline gider.
 */
export function fetchTrailerKey(type: PreviewKind, id: number) {
  return fetchSharedTrailerKey(type, id, () => tmdbVideos(type, id));
}
