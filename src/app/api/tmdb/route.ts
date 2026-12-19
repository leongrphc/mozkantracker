import { NextResponse, type NextRequest } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { isAllowedTmdbPath, sanitizeTmdbParams, tmdbCacheKey } from "@/lib/tmdb-proxy";

const TMDB_API = "https://api.themoviedb.org/3";

const CACHE_CONTROL = "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400";

/**
 * Cloudflare'in veri merkezi önbelleği (`caches.default`). Rota yanıtları
 * Workers'ta CDN önbelleğine girmiyor (CF-Cache-Status: BYPASS), bu yüzden
 * TMDB yanıtları burada tutulur. Node'da (next start, vitest) yoktur.
 */
function edgeCache(): Cache | null {
  const storage = (globalThis as { caches?: CacheStorage & { default?: Cache } }).caches;
  return storage?.default ?? null;
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(req: NextRequest) {
  const limit = await rateLimit(req, "tmdb-proxy", 90, 60_000);
  if (!limit.ok) {
    return NextResponse.json(
      { error: "rate_limited" },
      {
        status: 429,
        headers: { ...CORS_HEADERS, "Retry-After": String(limit.retryAfter) },
      },
    );
  }

  const path = (req.nextUrl.searchParams.get("path") ?? "").trim();
  if (!isAllowedTmdbPath(path)) {
    return NextResponse.json({ error: "invalid_path" }, { status: 400, headers: CORS_HEADERS });
  }

  const token = process.env.TMDB_READ_TOKEN?.trim();
  const key = process.env.TMDB_API_KEY?.trim();
  if (!token && !key) {
    return NextResponse.json(
      { error: "tmdb_not_configured" },
      { status: 503, headers: CORS_HEADERS },
    );
  }

  const cleanParams = sanitizeTmdbParams(req.nextUrl.searchParams);
  const cache = edgeCache();
  const cacheKey = tmdbCacheKey(req.nextUrl.origin, path, cleanParams);
  if (cache) {
    const hit = await cache.match(cacheKey).catch(() => undefined);
    if (hit) {
      return new NextResponse(hit.body, {
        headers: {
          ...CORS_HEADERS,
          "Content-Type": "application/json",
          "Cache-Control": CACHE_CONTROL,
          "X-Tmdb-Cache": "HIT",
        },
      });
    }
  }

  const upstream = new URL(`${TMDB_API}${path}`);
  for (const [k, v] of cleanParams.entries()) {
    upstream.searchParams.set(k, v);
  }
  if (!token && key) {
    upstream.searchParams.set("api_key", key);
  }

  try {
    const res = await fetch(upstream, {
      headers: token
        ? { Authorization: `Bearer ${token}`, Accept: "application/json" }
        : { Accept: "application/json" },
    });
    if (!res.ok) {
      return NextResponse.json(
        { error: "tmdb_upstream" },
        { status: res.status === 404 ? 404 : 502, headers: CORS_HEADERS },
      );
    }
    const body = JSON.stringify(await res.json());
    if (cache) {
      // Yalnızca başarılı yanıtlar saklanır; hatalar bir saat boyunca tekrarlanmasın.
      await cache
        .put(
          cacheKey,
          new Response(body, {
            headers: { "Content-Type": "application/json", "Cache-Control": CACHE_CONTROL },
          }),
        )
        .catch(() => undefined);
    }
    return new NextResponse(body, {
      headers: {
        ...CORS_HEADERS,
        "Content-Type": "application/json",
        "Cache-Control": CACHE_CONTROL,
        "X-Tmdb-Cache": cache ? "MISS" : "NONE",
      },
    });
  } catch {
    return NextResponse.json({ error: "tmdb_upstream" }, { status: 502, headers: CORS_HEADERS });
  }
}
