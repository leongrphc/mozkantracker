import { describe, expect, it } from "vitest";
import { blendPicks, excludeDone, rankSimilar, recommendationSeeds } from "../../shared/recommendations";

describe("recommendations", () => {
  const movie = { type: "movie" as const, id: 1, title: "Film", status: "done", updatedAt: 1 };
  const show = { ...movie, type: "tv" as const, title: "Dizi" };

  it("uses favorites and ratings of at least eight, keeping providers separate", () => {
    const tvm = { ...show, type: "tvm" as const, userRating: 10 };
    const rated = { ...movie, userRating: 8 };
    expect(recommendationSeeds([tvm, show, rated], ["tv:1", "tvm:1"])).toEqual([rated, show]);
    expect(recommendationSeeds([show, { ...movie, userRating: 7 }], [])).toEqual([]);
  });

  it("alternates sources, skips saved titles and never restores an all-finished pool", () => {
    const other = { ...show, id: 2 };
    expect(blendPicks([[movie, other, show], [show, other]], [movie])).toEqual([
      { item: show, source: 1 }, { item: other, source: 0 },
    ]);
    expect(excludeDone([show, movie], [movie, show])).toEqual([]);
  });

  it("uses genre overlap then weighted votes, keeps the strongest duplicate and tolerates missing metadata", () => {
    const match = { genre_ids: [12], vote_average: 8, vote_count: 1000 };
    const raw = [
      { id: 1 }, { id: 3 }, { id: 4, ...match, vote_average: 10, vote_count: 1 },
      { id: 5, ...match, genre_ids: [12, 18], vote_average: 7 }, { id: 2, ...match },
      { id: 3, ...match, vote_average: 9 }, { id: 1, media_type: "tv" },
      { id: 7, media_type: "person" }, { id: 6 },
    ];
    expect(rankSimilar("movie", 1, [{ id: 12 }, { id: 18 }], raw).map((r) => r.id))
      .toEqual([5, 3, 2, 4, 1, 6]);
    expect(raw[0]).toEqual({ id: 1 });
  });
});
