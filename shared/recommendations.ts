type Kind = "movie" | "tv";
interface Title {
  id: number;
  type: Kind | "tvm";
}

interface Preference extends Title {
  title: string;
  userRating?: number;
  status: string;
  updatedAt: number;
}

const key = (item: Title) => `${item.type}:${item.id}`;

export function recommendationSeeds<T extends Preference>(items: T[], favorites: string[]) {
  const favoriteKeys = new Set(favorites);
  const rating = ({ userRating = 0 }: T) => userRating >= 1 && userRating <= 10 ? userRating : 0;
  return items
    .filter((item): item is T & { type: Kind } =>
      item.type !== "tvm" && (rating(item) >= 8 || favoriteKeys.has(key(item))))
    .sort((a, b) => rating(b) - rating(a) || b.updatedAt - a.updatedAt)
    .slice(0, 3);
}

export function excludeDone<T extends Title>(items: T[], tracked: Preference[]) {
  const done = new Set(tracked.filter((item) => item.status === "done").map(key));
  return items.filter((item) => !done.has(key(item)));
}

// Take turns across sources so a single long film list cannot crowd out series.
export function blendPicks<T extends Title>(groups: T[][], excluded: Title[], limit = 12) {
  const seen = new Set(excluded.map(key));
  const picks: { item: T; source: number }[] = [];
  const length = Math.max(0, ...groups.map((group) => group.length));
  for (let index = 0; index < length; index++) {
    for (const [source, group] of groups.entries()) {
      const item = group[index];
      if (!item || seen.has(key(item))) continue;
      seen.add(key(item));
      picks.push({ item, source });
      if (picks.length === limit) return picks;
    }
  }
  return picks;
}

interface Candidate {
  id: number;
  media_type?: string;
  genre_ids?: number[];
  vote_average?: number;
  vote_count?: number;
}

export function rankSimilar<T extends Candidate>(
  type: Kind, id: number, genres: { id: number }[], results: T[],
) {
  const genreIds = new Set(genres.map((genre) => genre.id));
  const seen = new Set([`${type}:${id}`]);
  return results
    .filter((item) => item && Number.isSafeInteger(item.id) && item.id > 0 &&
      (item.media_type == null || item.media_type === "movie" || item.media_type === "tv"))
    .map((item) => {
      const common = [...new Set(item.genre_ids)].filter((g) => genreIds.has(g)).length;
      const votes = Math.max(0, item.vote_count || 0);
      // Shrink ratings based on few votes towards a neutral 5/10.
      const score = item.vote_average ? (item.vote_average * votes + 500) / (votes + 100) : 0;
      return { item, common, score, votes };
    })
    .sort((a, b) => b.common - a.common || b.score - a.score || b.votes - a.votes)
    .filter(({ item }) => {
      const k = `${item.media_type ?? type}:${item.id}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .map(({ item }) => item);
}
