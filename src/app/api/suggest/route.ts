import { NextResponse, type NextRequest } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { hasTmdbCredentials, searchMulti } from "@/lib/tmdb";
import { toCard } from "@/lib/to-card";
import { tvmCard, tvmSearch } from "@/lib/tvmaze";

export async function GET(req: NextRequest) {
  const limit = await rateLimit(req, "suggest", 30, 60_000);
  if (!limit.ok) {
    return NextResponse.json(
      { error: "rate_limited" },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfter) },
      },
    );
  }

  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 100);
  if (q.length < 2) return NextResponse.json([]);

  try {
    const cards = hasTmdbCredentials()
      ? (await searchMulti(q)).results.map(toCard)
      : (await tvmSearch(q)).map(tvmCard);
    return NextResponse.json(cards.slice(0, 8), {
      headers: { "Cache-Control": "public, max-age=600" },
    });
  } catch {
    return NextResponse.json([], { status: 502 });
  }
}
