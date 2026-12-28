import { afterEach, describe, expect, it, vi } from "vitest";
import {
  normalizeTitle,
  pickDizipalMatch,
  resolveDizipal,
  videoIdFromEmbed,
} from "./dizipal";

function json(body: unknown, ok = true): Response {
  return { ok, status: ok ? 200 : 404, json: async () => body } as Response;
}

function mockFetch(
  handler: (url: string) => Response | Promise<Response> | undefined,
) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      calls.push(url);
      return (await handler(url)) ?? json({}, false);
    }),
  );
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Dizipal", () => {
  it("normalizes Turkish titles for matching", () => {
    expect(normalizeTitle("Kızılcık Şerbeti")).toBe("kizilcik serbeti");
    expect(normalizeTitle("İSTANBUL'UN ÇIĞLIĞI!")).toBe("istanbul un cigligi");
    expect(normalizeTitle("  Dune: Çöl Gezegeni — Bölüm İki  ")).toBe(
      "dune col gezegeni bolum iki",
    );
  });

  it("picks the matching type, title and year", () => {
    const results = [
      { title: "Beklenen Mehdi", slug: "beklenen-mehdi-film", year: 2026, type: "movie" },
      { title: "Beklenen Mehdi", slug: "beklenen-mehdi", year: 2026, type: "series" },
    ];
    expect(
      pickDizipalMatch(results, {
        type: "tv",
        title: "Beklenen Mehdi",
        year: "2026",
      })?.slug,
    ).toBe("beklenen-mehdi");

    expect(
      pickDizipalMatch(
        [
          { title: "Halka", slug: "halka-1999", year: 1999, type: "series" },
          { title: "Halka", slug: "halka", year: 2019, type: "series" },
        ],
        { type: "tv", title: "Halka", year: "2019" },
      )?.slug,
    ).toBe("halka");

    expect(
      pickDizipalMatch(
        [{ title: "Kızılcık Şerbeti", slug: "kizilcik-serbeti", year: 2023, type: "series" }],
        {
          type: "tv",
          title: "Cranberry Sorbet",
          originalTitle: "Kızılcık Şerbeti",
          year: "2023",
        },
      )?.slug,
    ).toBe("kizilcik-serbeti");
  });

  it("ignores partial or wrong-type results", () => {
    expect(
      pickDizipalMatch(
        [{ title: "Arka Odalar", slug: "backrooms", year: 2026, type: "movie" }],
        { type: "movie", title: "Arka Sokaklar", year: "2026" },
      ),
    ).toBeNull();
    expect(
      pickDizipalMatch(
        [{ title: "Beklenen Mehdi", slug: "beklenen-mehdi", year: 2026, type: "movie" }],
        { type: "tv", title: "Beklenen Mehdi", year: "2026" },
      ),
    ).toBeNull();
  });

  it("resolves a series episode to its embeddable player", async () => {
    const calls = mockFetch((url) => {
      if (url.includes("/api/v1/search?")) {
        return json({
          success: true,
          data: [
            {
              id: 364,
              title: "Beklenen Mehdi",
              slug: "beklenen-mehdi",
              year: 2026,
              type: "series",
            },
          ],
        });
      }
      if (url.endsWith("/api/v1/episodes/beklenen-mehdi-s1b2")) {
        return json({
          success: true,
          data: { id: 5571, slug: "beklenen-mehdi-s1b2", season_number: 1, episode_number: 2 },
        });
      }
      return undefined;
    });

    const source = await resolveDizipal({
      type: "tv",
      title: "Beklenen Mehdi",
      originalTitle: "Beklenen Mehdi",
      year: "2026",
      season: 1,
      episode: 2,
    });

    expect(source).toEqual({
      id: "dizipal",
      name: "Dizipal",
      origin: "https://dizipalorjinal37.com",
      src: "https://dizipalorjinal37.com/bolumler/beklenen-mehdi-s1b2",
      sandbox: false,
      events: false,
      ads: false,
      auto: false,
      external: true,
    });
    expect(calls.filter((u) => u.includes("/search?"))).toHaveLength(1);
    expect(calls).toContain(
      "https://dizipalorjinal37.com/api/v1/episodes/beklenen-mehdi-s1b2",
    );
  });

  it("tries the original title when the localized title finds nothing", async () => {
    const calls = mockFetch((url) => {
      if (url.includes(encodeURIComponent("Yabancı Ad"))) {
        return json({ success: true, data: [] });
      }
      if (url.includes("search?q=Original%20Name")) {
        return json({
          success: true,
          data: [
            {
              title: "Original Name",
              slug: "original-name",
              year: 2024,
              type: "series",
            },
          ],
        });
      }
      if (url.endsWith("/api/v1/episodes/original-name-s2b3")) {
        return json({
          success: true,
          data: { id: 1, slug: "original-name-s2b3" },
        });
      }
      return undefined;
    });

    const source = await resolveDizipal({
      type: "tv",
      title: "Yabancı Ad",
      originalTitle: "Original Name",
      year: "2024",
      season: 2,
      episode: 3,
    });

    expect(source?.src).toBe(
      "https://dizipalorjinal37.com/bolumler/original-name-s2b3",
    );
    expect(calls.filter((u) => u.includes("/search?"))).toHaveLength(2);
  });

  it("resolves a movie to its Dizipal page", async () => {
    const calls = mockFetch((url) => {
      if (url.includes("/api/v1/search?")) {
        return json({
          data: [
            {
              title: "Clika: Şöhretin Bedeli",
              slug: "clika-sohretin-bedeli",
              year: 2026,
              type: "movie",
            },
          ],
        });
      }
      if (url.endsWith("/api/v1/movies/clika-sohretin-bedeli")) {
        return json({
          success: true,
          data: { id: 558, slug: "clika-sohretin-bedeli" },
        });
      }
      return undefined;
    });

    const source = await resolveDizipal({
      type: "movie",
      title: "Clika: Şöhretin Bedeli",
    });

    expect(source?.src).toBe(
      "https://dizipalorjinal37.com/filmler/clika-sohretin-bedeli",
    );
    expect(source?.external).toBe(true);
    expect(calls).toContain(
      "https://dizipalorjinal37.com/api/v1/movies/clika-sohretin-bedeli",
    );
  });

  it("extracts video ids only from accepted player URLs", () => {
    expect(videoIdFromEmbed("https://videoplays.cfd/player.html?video=5585")).toBe("5585");
    expect(videoIdFromEmbed("https://videoplays.cfd/other.html?video=5585")).toBeNull();
    expect(videoIdFromEmbed("https://evil.example/player.html?video=5585")).toBeNull();
    expect(videoIdFromEmbed("http://videoplays.cfd/player.html?video=5585")).toBeNull();
    expect(videoIdFromEmbed(undefined)).toBeNull();
  });

  it("resolves a series episode to an inline HLS stream when the token succeeds", async () => {
    const requests: { url: string; init?: RequestInit }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url =
          typeof input === "string"
            ? input
            : input instanceof URL
              ? input.toString()
              : input.url;
        requests.push({ url, init });
        if (url.includes("/api/v1/search?")) {
          return json({
            data: [
              {
                id: 364,
                title: "Beklenen Mehdi",
                slug: "beklenen-mehdi",
                year: 2026,
                type: "series",
              },
            ],
          });
        }
        if (url.endsWith("/api/v1/episodes/beklenen-mehdi-s1b2")) {
          return json({
            data: {
              id: 5571,
              slug: "beklenen-mehdi-s1b2",
              video_sources: [
                {
                  is_active: true,
                  sort_order: 0,
                  embed_url: "https://videoplays.cfd/player.html?video=5586",
                },
              ],
            },
          });
        }
        if (url.startsWith("https://videoplays.cfd/api/videos/5586/token")) {
          return json({
            token: "t",
            playlist_url:
              "https://storage4.storagedomain.cfd/5586/master.m3u8?token=t",
            expires_in: 3600,
          });
        }
        return json({}, false);
      }),
    );

    const source = await resolveDizipal({
      type: "tv",
      title: "Beklenen Mehdi",
      year: "2026",
      season: 1,
      episode: 2,
    });

    expect(source).toEqual({
      id: "dizipal",
      name: "Dizipal",
      origin: "https://dizipalorjinal37.com",
      src: "https://storage4.storagedomain.cfd/5586/master.m3u8?token=t",
      sandbox: false,
      events: false,
      ads: false,
      auto: true,
      hls: true,
    });
    const tokenCall = requests.find((r) => r.url.includes("/token"));
    expect(tokenCall?.url).toBe(
      "https://videoplays.cfd/api/videos/5586/token?embed_referrer=https%3A%2F%2Fdizipalorjinal37.com%2F",
    );
    expect(
      (tokenCall?.init as { next?: { revalidate?: number } } | undefined)?.next
        ?.revalidate,
    ).toBe(300);
    const headers = new Headers(tokenCall?.init?.headers);
    expect(headers.get("referer")).toBe(
      "https://videoplays.cfd/player.html?video=5586",
    );
  });

  it("resolves a movie to an inline HLS stream", async () => {
    mockFetch((url) => {
      if (url.includes("/api/v1/search?")) {
        return json({
          data: [
            {
              title: "Clika: Şöhretin Bedeli",
              slug: "clika-sohretin-bedeli",
              year: 2026,
              type: "movie",
            },
          ],
        });
      }
      if (url.endsWith("/api/v1/movies/clika-sohretin-bedeli")) {
        return json({
          data: {
            id: 558,
            slug: "clika-sohretin-bedeli",
            video_sources: [
              {
                is_active: true,
                embed_url: "https://videoplays.cfd/player.html?video=4175",
              },
            ],
          },
        });
      }
      if (url.startsWith("https://videoplays.cfd/api/videos/4175/token")) {
        return json({
          playlist_url: "https://storage4.storagedomain.cfd/4175/master.m3u8",
        });
      }
      return undefined;
    });

    const source = await resolveDizipal({
      type: "movie",
      title: "Clika: Şöhretin Bedeli",
    });

    expect(source?.hls).toBe(true);
    expect(source?.external).toBeUndefined();
    expect(source?.src).toBe(
      "https://storage4.storagedomain.cfd/4175/master.m3u8",
    );
  });

  it("falls back to the Dizipal page when the token or playlist is rejected", async () => {
    const calls = mockFetch((url) => {
      if (url.includes("/api/v1/search?")) {
        return json({
          data: [{ title: "Beklenen Mehdi", slug: "beklenen-mehdi", type: "series" }],
        });
      }
      if (url.endsWith("/api/v1/episodes/beklenen-mehdi-s1b2")) {
        return json({
          data: {
            slug: "beklenen-mehdi-s1b2",
            video_sources: [
              {
                is_active: true,
                embed_url: "https://videoplays.cfd/player.html?video=5586",
              },
            ],
          },
        });
      }
      if (url.includes("/token")) return json({ detail: "Playback domain is not allowed" }, false);
      return undefined;
    });

    expect(
      await resolveDizipal({ type: "tv", title: "Beklenen Mehdi", season: 1, episode: 2 }),
    ).toEqual({
      id: "dizipal",
      name: "Dizipal",
      origin: "https://dizipalorjinal37.com",
      src: "https://dizipalorjinal37.com/bolumler/beklenen-mehdi-s1b2",
      sandbox: false,
      events: false,
      ads: false,
      auto: false,
      external: true,
    });
    expect(calls.some((u) => u.includes("/token"))).toBe(true);

    mockFetch((url) => {
      if (url.includes("/api/v1/search?")) {
        return json({
          data: [{ title: "Beklenen Mehdi", slug: "beklenen-mehdi", type: "series" }],
        });
      }
      if (url.endsWith("/api/v1/episodes/beklenen-mehdi-s1b2")) {
        return json({
          data: {
            video_sources: [
              {
                is_active: true,
                embed_url: "https://videoplays.cfd/player.html?video=5586",
              },
            ],
          },
        });
      }
      if (url.includes("/token")) {
        return json({ playlist_url: "https://evil.example/master.m3u8" });
      }
      return undefined;
    });

    const untrusted = await resolveDizipal({
      type: "tv",
      title: "Beklenen Mehdi",
      season: 1,
      episode: 2,
    });
    expect(untrusted?.external).toBe(true);
    expect(untrusted?.hls).toBeUndefined();
  });

  it("returns null on network errors, misses and missing episodes", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    await expect(
      resolveDizipal({ type: "tv", title: "Beklenen Mehdi", season: 1, episode: 1 }),
    ).resolves.toBeNull();

    mockFetch(() => json({ data: [] }));
    await expect(
      resolveDizipal({ type: "tv", title: "Olmayan Dizi", season: 1, episode: 1 }),
    ).resolves.toBeNull();

    const calls = mockFetch((url) => {
      if (url.includes("/api/v1/search?")) {
        return json({ data: [{ title: "Var", slug: "var", type: "series" }] });
      }
      if (url.endsWith("/api/v1/episodes/var-s1b1")) {
        return json({ success: false }, false);
      }
      return undefined;
    });
    await expect(
      resolveDizipal({ type: "tv", title: "Var", season: 1, episode: 1 }),
    ).resolves.toBeNull();
    expect(calls).toContain(
      "https://dizipalorjinal37.com/api/v1/episodes/var-s1b1",
    );
  });
});
