export const BACKUP_VERSION = 3;

export interface PlaybackProgress {
  position: number;
  duration: number;
  season?: number;
  episode?: number;
  updatedAt: number;
}

export interface CustomList {
  id: string;
  name: string;
  items: string[];
  createdAt: number;
}

export interface Review {
  originalTitle?: string;
  userRating?: number;
  note?: string;
  watchedDate?: string;
  genres?: string[];
  /** Hangi dış listeden geldi; "Letterboxd'u Sıfırla" yalnızca bunları siler. */
  importedFrom?: "letterboxd";
}

export type ProgressMap = Record<string, PlaybackProgress>;

// Older desktop backups used one key per series. The portable format keeps
// one position per episode, while the desktop home screen uses a latest index.
export function episodeProgress(...maps: ProgressMap[]): ProgressMap {
  const out: ProgressMap = {};
  for (const map of maps) {
    for (const [key, value] of Object.entries(map)) {
      const match = /^(movie|tv|tvm):([1-9]\d*)(?::s(\d+)e(\d+))?$/.exec(key);
      if (!match) throw new Error("Geçersiz oynatma anahtarı");
      const [, type, id, s, e] = match;
      const season = s ? Number(s) : value.season;
      const episode = e ? Number(e) : value.episode;
      if ((season !== undefined && (!Number.isSafeInteger(season) || !Number.isSafeInteger(episode))) ||
          (s && value.season !== undefined && season !== value.season) ||
          (e && value.episode !== undefined && episode !== value.episode) ||
          (season === undefined) !== (episode === undefined) ||
          (type === "movie" && season !== undefined)) {
        throw new Error("Tutarsız oynatma kaydı");
      }
      const canonical = season === undefined ? key : `${type}:${id}:s${season}e${episode}`;
      if (!out[canonical] || value.updatedAt >= out[canonical].updatedAt) {
        out[canonical] = { ...value, season, episode };
      }
    }
  }
  return out;
}

export function withLatestSeries(progress: ProgressMap): ProgressMap {
  const indexed = { ...progress };
  for (const [key, value] of Object.entries(progress)) {
    const series = key.split(":s")[0];
    if (!indexed[series] || value.updatedAt >= indexed[series].updatedAt) indexed[series] = value;
  }
  return indexed;
}

interface Stamped {
  updatedAt: number;
  genres?: string[];
}

/**
 * Aynı yapımın iki kaydını birleştirir (web ve masaüstü aynı kuralı kullanır):
 * daha yeni olan kazanır, eşitlikte gelen kayıt. Yeni kayıtta boş kalan
 * alanlar (puan, not, izleme tarihi, boş tür listesi…) öbüründen gelir;
 * birleştirme bilgi silmez, birebir geri yükleme "değiştir" ile yapılır.
 */
export function mergeItem<T extends Stamped>(current: T | undefined, incoming: T): T {
  if (!current) return incoming;
  const [newer, older] = incoming.updatedAt >= current.updatedAt ? [incoming, current] : [current, incoming];
  const merged = { ...older } as Record<string, unknown>;
  for (const [key, value] of Object.entries(newer)) {
    if (value !== undefined) merged[key] = value;
  }
  if (!newer.genres?.length && older.genres?.length) merged.genres = older.genres;
  return merged as unknown as T;
}

export function mergeItems<T extends Stamped>(
  base: Record<string, T>,
  incoming: Record<string, T>,
): Record<string, T> {
  const out = { ...base };
  for (const [key, item] of Object.entries(incoming)) out[key] = mergeItem(out[key], item);
  return out;
}

/** İzlenen bölümler: iki taraftakilerin hepsi, tekrarsız. */
export function mergeWatched(
  base: Record<string, string[]>,
  incoming: Record<string, string[]>,
): Record<string, string[]> {
  const out = { ...base };
  for (const [key, episodes] of Object.entries(incoming)) {
    out[key] = [...new Set([...(out[key] ?? []), ...episodes])];
  }
  return out;
}

export function mergeLists(...groups: CustomList[][]): CustomList[] {
  const lists = new Map<string, CustomList>();
  for (const group of groups) {
    for (const list of group) {
      const prev = lists.get(list.id);
      const items = [...new Set([...(prev?.items ?? []), ...list.items])];
      lists.set(list.id, { ...(prev ?? list), items });
    }
  }
  return [...lists.values()];
}
