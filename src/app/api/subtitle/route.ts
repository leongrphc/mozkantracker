import { NextResponse, type NextRequest } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { fetchWyzieSubtitle } from "@/lib/subtitles";

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function error(status: number, message: string) {
  return new NextResponse(message, { status, headers: CORS });
}

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

export async function GET(req: NextRequest) {
  const limit = rateLimit(req, "subtitle", 60, 60_000);
  if (!limit.ok) {
    return new NextResponse("Too many requests", {
      status: 429,
      headers: { ...CORS, "Retry-After": String(limit.retryAfter) },
    });
  }

  const key = process.env.WYZIE_KEY;
  if (!key) return error(404, "Subtitle service not configured");

  const sp = req.nextUrl.searchParams;
  const tmdbId = Number(sp.get("tmdb"));
  const type = sp.get("type") === "tv" ? "tv" : "movie";
  const lang = (sp.get("lang") ?? "tr").toLowerCase();
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) return error(400, "Invalid id");
  if (!/^[a-z]{2,3}(-[a-z]{2})?$/.test(lang)) return error(400, "Invalid lang");

  const season = Number(sp.get("s"));
  const episode = Number(sp.get("e"));
  if (
    type === "tv" &&
    (!Number.isInteger(season) ||
      season <= 0 ||
      !Number.isInteger(episode) ||
      episode <= 0)
  ) {
    return error(400, "Invalid season/episode");
  }

  try {
    const vtt = await fetchWyzieSubtitle(
      {
        tmdbId,
        type,
        season: type === "tv" ? season : undefined,
        episode: type === "tv" ? episode : undefined,
        lang,
      },
      key,
    );
    if (!vtt) return error(404, "No subtitle found");

    return new NextResponse(vtt, {
      headers: {
        ...CORS,
        "Content-Type": "text/vtt; charset=utf-8",
        "Cache-Control": "public, max-age=86400, s-maxage=86400",
      },
    });
  } catch {
    return error(502, "Subtitle provider error");
  }
}
