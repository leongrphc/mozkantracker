import { afterEach, describe, expect, it, vi } from "vitest";
import { parse, href } from "./discovery";
import { discover } from "./tmdb";

describe("discovery", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("keeps applied filters on pagination and resets the page when changing genre", () => {
    const filters = parse({ tur: "movie", sayfa: "3", dil: "tr", puan: "7.5", sure: "90", oy: "200" });
    const next = new URL(href(filters, { sayfa: 4 }), "https://example.test");
    expect(parse(Object.fromEntries(next.searchParams))).toEqual({ ...filters, sayfa: 4 });
    expect(href(filters, { kategori: 8 })).not.toContain("sayfa");
  });

  it("orders reversed years and ignores invalid query values", () => {
    expect(parse({ baslangic: "2020", bitis: "1990", puan: "11", sure: "-2", dil: "constructor", oy: "1e3" }))
      .toMatchObject({ baslangic: 1990, bitis: 2020, puan: undefined, sure: undefined, dil: undefined, oy: undefined });
  });

  it.each([["movie", "primary_release_date"], ["tv", "first_air_date"]] as const)(
    "maps %s filters to the correct TMDB dates",
    async (type, field) => {
      vi.stubEnv("TMDB_READ_TOKEN", "test");
      const fetchMock = vi.fn<(url: URL) => Promise<Response>>().mockResolvedValue(Response.json({ results: [] }));
      vi.stubGlobal("fetch", fetchMock);
      await discover({ type, startYear: 2005, endYear: 2015, minRating: 7.5, minVotes: 200,
        maxMinutes: 90, language: "ko", sort: "new", page: 1 });
      expect(Object.fromEntries(fetchMock.mock.calls[0][0].searchParams)).toMatchObject({
        [`${field}.gte`]: "2005-01-01", [`${field}.lte`]: "2015-12-31",
        "vote_average.gte": "7.5", "vote_count.gte": "200",
        "with_runtime.lte": "90", with_original_language: "ko",
      });
    },
  );
});
