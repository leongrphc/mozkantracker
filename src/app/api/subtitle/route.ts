import { NextResponse, type NextRequest } from "next/server";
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
  const key = process.env.WYZIE_KEY;
  if (!key) return error(404, "Subtitle service not configured");

  const sp = req.nextUrl.searchParams;
  const tmdbId = Number(sp.get("tmdb"));
  const type = sp.get("type") === "tv" ? "tv" : "movie";
  const lang = (sp.get("lang") ?? "tr").slice(0, 12);
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) return error(400, "Invalid id");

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
