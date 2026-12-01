import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchSkipSegments } from "../intro";

describe("fetchSkipSegments", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("parses intro, recap, outro and credits into seconds", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          recap: [{ start_ms: 0, end_ms: 25000 }],
          intro: [{ start_ms: 30000, end_ms: 95000 }],
          outro: [{ start_ms: 2400000, end_ms: 2445000 }],
          credits: [{ start_ms: 2450000, end_ms: 2490000 }],
        }),
      }),
    );

    const segs = await fetchSkipSegments({
      tmdbId: 1396,
      mediaType: "tv",
      season: 1,
      episode: 1,
    });

    expect(segs).toEqual([
      { kind: "recap", start: 0, end: 25 },
      { kind: "intro", start: 30, end: 95 },
      { kind: "outro", start: 2400, end: 2445 },
      { kind: "outro", start: 2450, end: 2490 },
    ]);
  });

  it("returns empty array when tmdbId is missing or fetch fails", async () => {
    expect(await fetchSkipSegments({ tmdbId: 0, mediaType: "movie" })).toEqual([]);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
    expect(await fetchSkipSegments({ tmdbId: 550, mediaType: "movie" })).toEqual([]);
  });
});
