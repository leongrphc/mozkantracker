export type ListSort = "recent" | "myRating" | "tmdbRating" | "title";

export const LIST_SORT_LABEL: Record<ListSort, string> = {
  recent: "Son güncellenen",
  myRating: "Kişisel puanım",
  tmdbRating: "TMDB puanı",
  title: "A–Z",
};

export interface SortableListItem {
  title: string;
  updatedAt: number;
  rating?: number;
  userRating?: number;
}

/** Puansız yapımlar puanlıların sonuna, eşitlikte en son güncellenen öne gelir. */
export function sortListItems<T extends SortableListItem>(items: readonly T[], sort: ListSort): T[] {
  return [...items].sort((a, b) => {
    if (sort === "myRating") return (b.userRating ?? -1) - (a.userRating ?? -1) || b.updatedAt - a.updatedAt;
    if (sort === "tmdbRating") return (b.rating ?? -1) - (a.rating ?? -1) || b.updatedAt - a.updatedAt;
    if (sort === "title") return a.title.localeCompare(b.title, "tr-TR") || b.updatedAt - a.updatedAt;
    return b.updatedAt - a.updatedAt;
  });
}
