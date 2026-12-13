import { afterEach, expect, it, vi } from "vitest";
import { discoverPage } from "../tmdb";
import { parse } from "../../../../shared/discovery";

afterEach(() => vi.unstubAllGlobals());

it.each(["movie", "tv"])("keeps all %s filters on successive Tauri requests", async (tur) => {
  const invoke = vi.fn().mockResolvedValue({ results: [], total_pages: 1200 });
  vi.stubGlobal("window", { __TAURI_INTERNALS__: { invoke } });
  vi.stubGlobal("localStorage", { getItem: () => null });
  const filters = parse({ tur, sirala: "new", baslangic: "2018", bitis: "2000", puan: "7.5",
    oy: "450", sure: "70", dil: "ko", platform: "8", kategori: "18" });
  const field = tur === "movie" ? "primary_release_date" : "first_air_date";
  for (const sayfa of [1, 2]) {
    expect((await discoverPage({ ...filters, sayfa })).pages).toBe(500);
    expect(invoke).toHaveBeenLastCalledWith("tmdb_request", expect.objectContaining({
      path: `/discover/${tur}`,
      params: expect.objectContaining({
        [`${field}.gte`]: "2000-01-01", [`${field}.lte`]: "2018-12-31", sort_by: `${field}.desc`,
        "vote_average.gte": "7.5", "vote_count.gte": "450", "with_runtime.lte": "70",
        with_original_language: "ko", with_genres: "18", with_watch_providers: "8", page: String(sayfa),
      }),
    }), undefined);
  }
});
