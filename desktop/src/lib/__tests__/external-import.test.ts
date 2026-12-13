import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  exportTrackerCsv,
  importExternalEntries,
  parseCsvRows,
  parseExternalCollection,
} from "../external-import";
import { getTrackerSnapshot, resetTrackerCache, type TrackerState } from "../tracker";
import { tmdbSearch } from "../tmdb";
import { activeProfileId } from "../profiles";

vi.mock("../tmdb", () => ({ tmdbSearch: vi.fn() }));
vi.mock("../profiles", () => ({ activeProfileId: vi.fn(), scopedKey: (key: string) => key }));

describe("large external collections", () => {
  const entry = { type: "movie", title: "Example", status: "done" } as const;
  beforeEach(() => {
    vi.mocked(activeProfileId).mockReturnValue("default");
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: vi.fn() });
    resetTrackerCache();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  it("imports beyond 150 in a single write, counting duplicate and existing IDs", async () => {
    const items = Array.from({ length: 201 }, (_, index) => ({ ...entry, tmdbId: index + 1 }));
    const result = await importExternalEntries([...items, items[0]]);
    expect(result).toEqual({ imported: 201, skipped: 1, failed: 0 });
    expect(getTrackerSnapshot().list["movie:201"].title).toBe("Example");
    expect((await importExternalEntries(items)).skipped).toBe(201);
    expect(localStorage.setItem).toHaveBeenCalledTimes(1);
  });

  it("retries throttled searches and counts failed lookups separately", async () => {
    vi.useFakeTimers();
    vi.mocked(tmdbSearch)
      .mockRejectedValueOnce(new Error("TMDB 429"))
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(new Error("offline"));
    const pending = importExternalEntries([entry, entry]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await pending).toEqual({ imported: 0, skipped: 1, failed: 1 });
    expect(tmdbSearch).toHaveBeenCalledTimes(3);
  });

  it("does not save into a different profile after lookup", async () => {
    const pending = importExternalEntries([{ ...entry, tmdbId: 1 }]);
    vi.mocked(activeProfileId).mockReturnValue("other");
    await expect(pending).rejects.toThrow("Profil değiştiği");
    expect(localStorage.setItem).not.toHaveBeenCalled();
  });
});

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
