import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { tmdbCacheKey } from "@/lib/tmdb-proxy";
import { GET } from "./route";

/** caches.default'u taklit eden basit bir bellek önbelleği. */
function fakeCache() {
  const store = new Map<string, string>();
  return {
    store,
    match: vi.fn(async (key: string) => (store.has(key) ? new Response(store.get(key)) : undefined)),
    put: vi.fn(async (key: string, res: Response) => {
      store.set(key, await res.text());
    }),
  };
}

let cache: ReturnType<typeof fakeCache>;
const fetchMock = vi.fn();

beforeEach(() => {
  cache = fakeCache();
  vi.stubGlobal("caches", { default: cache });
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("TMDB_READ_TOKEN", "test-token");
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => Response.json({ results: [{ id: 1 }] }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function request(query: string, ip = "198.51.100.20") {
  return new NextRequest(`https://watch.mozkan.com.tr/api/tmdb?${query}`, {
    headers: { "x-real-ip": ip },
  });
}

it("serves repeated queries from the edge cache, whatever the parameter order", async () => {
  const first = await GET(request("path=/trending/all/week&page=1&language=tr-TR"));
  expect(first.headers.get("X-Tmdb-Cache")).toBe("MISS");
  expect(await first.json()).toEqual({ results: [{ id: 1 }] });

  const second = await GET(request("language=tr-TR&page=1&path=/trending/all/week"));
  expect(second.headers.get("X-Tmdb-Cache")).toBe("HIT");
  expect(await second.json()).toEqual({ results: [{ id: 1 }] });
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("never stores upstream errors or the credential in the cache key", async () => {
  fetchMock.mockImplementationOnce(async () => new Response("nope", { status: 500 }));
  const res = await GET(request("path=/movie/550", "198.51.100.21"));
  expect(res.status).toBe(502);
  expect(cache.put).not.toHaveBeenCalled();

  const key = tmdbCacheKey("https://watch.mozkan.com.tr", "/movie/550", new URLSearchParams("language=tr-TR"));
  expect(key).not.toContain("test-token");
  expect(key).not.toContain("api_key");
});
