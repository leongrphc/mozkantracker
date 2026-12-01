import { itemKey, type TrackedItem } from "./tracker";

export interface RouletteFilter {
  scope: "plan" | "unwatched" | "all";
  mediaType: "all" | "movie" | "tv";
  genre: string;
  maxMinutes: number | null;
}

export function filterRoulettePool(
  items: TrackedItem[],
  filter: RouletteFilter,
): TrackedItem[] {
  return items.filter((item) => {
    if (filter.scope === "plan" && item.status !== "plan") return false;
    if (filter.scope === "unwatched" && item.status === "done") return false;
    if (filter.mediaType !== "all" && item.type !== filter.mediaType) return false;
    if (filter.genre && !(item.genres ?? []).includes(filter.genre)) return false;
    if (filter.maxMinutes !== null && item.runtime && item.runtime > filter.maxMinutes) {
      return false;
    }
    return true;
  });
}

export function availableRouletteGenres(items: TrackedItem[]): string[] {
  const set = new Set<string>();
  for (const item of items) {
    for (const g of item.genres ?? []) {
      const clean = g.trim();
      if (clean) set.add(clean);
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, "tr-TR"));
}

export function pickRandomItem(
  pool: TrackedItem[],
  excludeKey?: string,
  rng = Math.random,
): TrackedItem | null {
  if (!pool.length) return null;
  const candidates =
    pool.length > 1 && excludeKey
      ? pool.filter((i) => itemKey(i.type, i.id) !== excludeKey)
      : pool;
  const list = candidates.length > 0 ? candidates : pool;
  const idx = Math.min(list.length - 1, Math.floor(rng() * list.length));
  return list[idx] ?? null;
}
