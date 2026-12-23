import { strToU8, zipSync } from "fflate";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  exportTrackerCsv,
  importExternalEntries,
  parseCsvRows,
  parseExternalCollection,
  parseExternalFiles,
  readExternalFiles,
} from "../external-import";
import { exportTrackerJson, getTrackerSnapshot, resetLetterboxdImport, resetTrackerCache, setItemReview, setItemStatus, validateBackupPayload, type TrackerState } from "../tracker";
import { tmdbSearch } from "../tmdb";
import { activeProfileId } from "../profiles";

vi.mock("../tmdb", () => ({ tmdbSearch: vi.fn() }));
vi.mock("../profiles", () => ({ activeProfileId: vi.fn(), scopedKey: (key: string) => key }));

describe("large external collections", () => {
  const entry = { type: "movie", title: "Example", status: "done" } as const;
  /** Eski sürümün Letterboxd aktarımı: ada göre bulunmuş, kaynağı işaretlenmemiş kayıt. */
  const oldImport = async (...ids: number[]) => {
    for (const id of ids) {
      vi.mocked(tmdbSearch).mockResolvedValueOnce([{ id, type: "movie", title: "Example", poster: null, rating: 7 }]);
      await importExternalEntries([entry]);
    }
  };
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
    expect(result).toEqual({ imported: 201, updated: 0, skipped: 1, unmatched: [], failed: 0 });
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
    expect(await pending).toEqual({ imported: 0, updated: 0, skipped: 0, unmatched: ["Example"], failed: 1 });
    expect(tmdbSearch).toHaveBeenCalledTimes(3);
  });

  it("undoes a watchlist film an older version imported as watched, but keeps touched ones", async () => {
    await oldImport(1, 2, 3);
    setItemReview({ type: "movie", id: 2, title: "Example", poster: null }, 7);
    const plan = { ...entry, status: "plan" } as const;
    const result = await importExternalEntries([
      { ...plan, tmdbId: 1, unwatched: true },
      { ...plan, tmdbId: 2, unwatched: true },
      { ...plan, tmdbId: 3 },
    ]);
    expect(result).toMatchObject({ imported: 0, updated: 1, skipped: 2 });
    const { list } = getTrackerSnapshot();
    expect([1, 2, 3].map((id) => list[`movie:${id}`].status)).toEqual(["plan", "done", "done"]);
  });

  it("fills blanks, dates, rewatches and favourites once without overwriting the user", async () => {
    setItemReview({ type: "movie", id: 1, title: "Example", poster: null }, 6);
    const film = {
      ...entry, tmdbId: 1, userRating: 9, note: "Güzel", liked: true,
      watchedDates: ["2024-03-22", "2023-12-31", "bozuk"],
    };
    expect(await importExternalEntries([film])).toMatchObject({ imported: 0, updated: 1 });
    const state = getTrackerSnapshot();
    expect(state.list["movie:1"]).toMatchObject({
      status: "done", userRating: 6, note: "Güzel", watchedDate: "2024-03-22",
    });
    expect(state.watchEvents?.map((event) => event.watchedDate)).toEqual(["2023-12-31"]);
    expect(state.customLists[0].items).toEqual(["movie:1"]);
    expect(await importExternalEntries([film])).toMatchObject({ updated: 0, skipped: 1 });
  });

  it("resets everything from Letterboxd, old imports included, and nothing else", async () => {
    const lb = { ...entry, importedFrom: "letterboxd" } as const;
    await oldImport(1, 4);
    // Detay sayfasından elle eklenen film Letterboxd'da da olsa silinmemeli.
    setItemStatus({ type: "movie", id: 2, title: "Elle", poster: null, rating: 7, genres: [] }, "done");
    expect(resetLetterboxdImport()).toBe(0);
    await importExternalEntries([
      { ...lb, tmdbId: 1 },
      { ...lb, tmdbId: 2 },
      { ...lb, tmdbId: 3, liked: true, userRating: 8, watchedDates: ["2024-01-01", "2024-02-01"] },
    ]);
    expect(validateBackupPayload(JSON.parse(exportTrackerJson())).list["movie:3"].importedFrom).toBe("letterboxd");
    expect(resetLetterboxdImport()).toBe(2);
    const state = getTrackerSnapshot();
    expect(Object.keys(state.list).sort()).toEqual(["movie:2", "movie:4"]);
    expect(state.watchEvents).toEqual([]);
    expect(state.customLists[0].items).toEqual([]);
  });

  it("accepts a one-year difference only for the same title", async () => {
    const hit = { type: "movie", poster: null } as const;
    vi.mocked(tmdbSearch).mockResolvedValue([
      { ...hit, id: 1, title: "Denizaltı", originalTitle: "Submarine", year: "2011" },
      { ...hit, id: 2, title: "Yellow Submarine", year: "2009" },
    ]);
    const result = await importExternalEntries([
      { ...entry, title: "Submarine", year: "2010" },
      { ...entry, title: "Sub", year: "2010" },
    ]);
    expect(result).toMatchObject({ imported: 1, unmatched: ["Sub"] });
    expect(getTrackerSnapshot().list["movie:1"]).toBeDefined();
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

describe("Letterboxd export", () => {
  const head = "Date,Name,Year,Letterboxd URI";
  const csv = {
    "watched.csv": `${head}\n2023-10-09,Drive,2011,https://boxd.it/a\n2023-10-09,"Matrix, The",1999,https://boxd.it/b`,
    "watchlist.csv": `${head}\n2023-10-09,Idaho,1991,https://boxd.it/c`,
    "ratings.csv": `${head},Rating\n2023-10-09,Drive,2011,https://boxd.it/a,3.5`,
    "diary.csv": `${head},Rating,Rewatch,Tags,Watched Date
2023-10-09,Drive,2011,https://boxd.it/d,2,,,2023-10-08
2024-10-09,Drive,2011,https://boxd.it/e,3,Yes,,2024-10-08`,
    "likes/films.csv": `${head}\n2023-10-09,Drive,2011,https://boxd.it/a\n2023-10-09,Liked Only,2020,https://boxd.it/f`,
    "deleted/diary.csv": `${head},Rating,Rewatch,Tags,Watched Date\n2023-10-09,Gone,2011,https://boxd.it/g,2,,,2023-10-08`,
    "profile.csv": "Date Joined,Username,Given Name\n2020-01-01,user,m",
  };

  it("merges the ZIP into one entry per film with the right status", async () => {
    const zip = zipSync(Object.fromEntries(Object.entries(csv).map(([name, text]) => [name, strToU8(text)])));
    const files = await readExternalFiles([new File([zip as BlobPart], "letterboxd-user.zip")]);
    const entries = parseExternalFiles(files);
    expect(Object.fromEntries(entries.map((e) => [e.title, e.status]))).toEqual({
      Drive: "done", "Matrix, The": "done", Idaho: "plan", "Liked Only": "plan",
    });
    expect(entries.find((e) => e.title === "Drive")).toMatchObject({
      userRating: 7, liked: true, unwatched: false, watchedDates: ["2023-10-08", "2024-10-08"],
    });
    expect(entries.find((e) => e.title === "Idaho")?.unwatched).toBe(true);
  });

  it("reads single files by name and refuses to guess an unknown one", () => {
    const text = csv["watchlist.csv"];
    expect(parseExternalFiles([{ name: "watchlist (1).csv", text }])[0]).toMatchObject({ status: "plan", unwatched: true });
    expect(parseExternalFiles([{ name: "watched.csv", text }])[0].status).toBe("done");
    expect(parseExternalFiles([{ name: "films.csv", text }])[0]).toMatchObject({ status: "plan", liked: true, unwatched: false });
    expect(() => parseExternalFiles([{ name: "liste.csv", text }])).toThrow("ZIP");
  });

  it("rejects a broken ZIP and keeps a Trakt watchlist unwatched", async () => {
    await expect(readExternalFiles([new File(["x"], "a.zip")])).rejects.toThrow("ZIP dosyası açılamadı");
    const text = JSON.stringify([{ listed_at: "2024-01-01", movie: { title: "Dune", year: 2021 } }]);
    expect(parseExternalFiles([{ name: "watchlist.json", text }])[0].status).toBe("plan");
  });
});
