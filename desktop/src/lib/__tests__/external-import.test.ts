import { describe, expect, it } from "vitest";
import {
  exportTrackerCsv,
  parseCsvRows,
  parseExternalCollection,
} from "../external-import";
import type { TrackerState } from "../tracker";

describe("external-import (Letterboxd / Trakt)", () => {
  it("exports tracker state as RFC-4180 CSV", () => {
    const state: TrackerState = {
      list: {
        "movie:550": {
          id: 550,
          type: "movie",
          title: "Dövüş Kulübü",
          originalTitle: "Fight Club",
          year: "1999",
          poster: null,
          status: "done",
          userRating: 9,
          note: "Harika, klasik!",
          addedAt: 1000,
          updatedAt: 1_700_000_000_000,
        },
      },
      watched: {},
      progress: {},
      customLists: [],
    };
    const csv = exportTrackerCsv(state);
    expect(csv).toContain("tmdbID,Type,Title,Year,Status,Rating10,WatchedDate,Review");
    expect(csv).toContain('550,movie,Fight Club,1999,done,9,2023-11-14,"Harika, klasik!"');
  });

  it("parses Letterboxd CSV rows with quoted titles and 5-star ratings", () => {
    const csv = `Date,Name,Year,Letterboxd URI,Rating,Review
2025-01-01,"Matrix, The",1999,https://boxd.it/1,4.5,"Harika film"
2025-01-02,Inception,2010,https://boxd.it/2,5,`;
    const rows = parseCsvRows(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0].Name).toBe("Matrix, The");

    const parsed = parseExternalCollection(csv, "ratings.csv");
    expect(parsed).toEqual([
      {
        tmdbId: undefined,
        type: "movie",
        title: "Matrix, The",
        year: "1999",
        status: "done",
        userRating: 9,
        note: "Harika film",
      },
      {
        tmdbId: undefined,
        type: "movie",
        title: "Inception",
        year: "2010",
        status: "done",
        userRating: 10,
        note: undefined,
      },
    ]);
  });

  it("parses Trakt JSON export with TMDB IDs", () => {
    const trakt = JSON.stringify([
      {
        rating: 8,
        movie: { title: "Interstellar", year: 2014, ids: { tmdb: 157336 } },
      },
      {
        show: { title: "Dark", year: 2017, ids: { tmdb: 70523 } },
      },
    ]);
    const parsed = parseExternalCollection(trakt, "trakt.json");
    expect(parsed).toEqual([
      {
        tmdbId: 157336,
        type: "movie",
        title: "Interstellar",
        year: "2014",
        status: "done",
        userRating: 8,
      },
      {
        tmdbId: 70523,
        type: "tv",
        title: "Dark",
        year: "2017",
        status: "done",
        userRating: undefined,
      },
    ]);
  });
});
