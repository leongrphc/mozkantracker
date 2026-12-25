import { NextResponse, type NextRequest } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import {
  fetchSubtitleUrlAsVtt,
  fetchWyzieSubtitle,
  isAllowedSubtitleHost,
  searchOpenSubtitles,
  searchWyzieSubtitles,
} from "@/lib/subtitles";
import { getMovie, getTv } from "@/lib/tmdb";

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
  const limit = await rateLimit(req, "subtitle", 60, 60_000);
  if (!limit.ok) {
    return new NextResponse("Too many requests", {
      status: 429,
      headers: { ...CORS, "Retry-After": String(limit.retryAfter) },
    });
  }

  const sp = req.nextUrl.searchParams;
  const fileUrl = sp.get("file")?.trim();
  if (fileUrl) {
    if (!isAllowedSubtitleHost(fileUrl)) return error(400, "Invalid subtitle host");
    try {
      const vtt = await fetchSubtitleUrlAsVtt(fileUrl);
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

  const key = process.env.WYZIE_KEY;

  const tmdbId = Number(sp.get("tmdb"));
  const type = sp.get("type") === "tv" ? "tv" : "movie";
  const lang = (sp.get("lang") ?? "tr").toLowerCase();
  const mode = sp.get("mode");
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
    if (mode === "list") {
      const position = type === "tv" ? { season, episode } : {};
      let candidates = key
        ? await searchWyzieSubtitles({ tmdbId, type, ...position, lang }, key).catch(() => [])
        : [];
      if (!candidates.length) {
        const title = await (type === "tv" ? getTv(tmdbId) : getMovie(tmdbId));
        const imdbId = title?.external_ids?.imdb_id;
        if (imdbId) candidates = await searchOpenSubtitles({ imdbId, type, ...position, lang });
      }
      const origin = req.nextUrl.origin;
      const items = candidates.map((c) => ({
        id: c.id,
        label: c.label,
        language: c.language,
        source: c.source,
        hearingImpaired: c.hearingImpaired,
        vttUrl: `${origin}/api/subtitle?file=${encodeURIComponent(c.url)}`,
      }));
      return NextResponse.json(items, {
        headers: {
          ...CORS,
          "Cache-Control": "public, max-age=3600, s-maxage=3600",
        },
      });
    }

    if (!key) return error(404, "Subtitle service not configured");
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
