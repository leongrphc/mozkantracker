import { NextResponse, type NextRequest } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { getTvSchedule, hasTmdbCredentials } from "@/lib/tmdb";
import { MAX_PROGRESS_KEYS, type ShowProgress } from "@/lib/progress";
import { tvmShow } from "@/lib/tvmaze";
import { airedSeasons, airedWithinDays, recentEpisode, todayInTurkey } from "../../../../shared/episodes";

async function tmdbProgress(id: number): Promise<Omit<ShowProgress, "key"> | null> {
  const t = await getTvSchedule(id);
  if (!t) return null;
  const next = t.next_episode_to_air;
  const aired: string[] = [];
  for (const { season, count } of airedSeasons(t)) {
    for (let e = 1; e <= count; e++) aired.push(`s${season}e${e}`);
  }
  return {
    aired,
    next:
      next && next.air_date
        ? {
            season: next.season_number,
            episode: next.episode_number,
            name: next.name,
            date: next.air_date,
          }
        : null,
    recent: recentEpisode(t),
    status: t.status === "Ended" || t.status === "Canceled" ? "ended" : "running",
  };
}

async function tvmProgress(id: number): Promise<Omit<ShowProgress, "key"> | null> {
  const s = await tvmShow(id);
  if (!s) return null;
  const today = todayInTurkey();
  const eps = s._embedded.episodes.filter((e) => e.number != null && e.season > 0);
  const aired = eps.filter((e) => e.airdate && e.airdate <= today);
  const upcoming = eps.find((e) => e.airdate && e.airdate > today);
  const last = aired.at(-1);
  return {
    aired: aired.map((e) => `s${e.season}e${e.number}`),
    next: upcoming
      ? {
          season: upcoming.season,
          episode: upcoming.number!,
          name: upcoming.name,
          date: upcoming.airdate!,
        }
      : null,
    recent:
      last && airedWithinDays(last.airdate, 7, today)
        ? { season: last.season, episode: last.number!, date: last.airdate! }
        : null,
    status: s.status === "Ended" ? "ended" : "running",
  };
}

export async function GET(req: NextRequest) {
  const limit = await rateLimit(req, "progress", 20, 60_000);
  if (!limit.ok) {
    return NextResponse.json(
      { error: "rate_limited" },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfter) },
      },
    );
  }

  const requested = (req.nextUrl.searchParams.get("keys") ?? "")
    .split(",")
    .filter((k) => /^(tv|tvm):\d+$/.test(k));
  const keys = [...new Set(requested)];
  if (keys.length > MAX_PROGRESS_KEYS) {
    return NextResponse.json({ error: "too_many_keys", max: MAX_PROGRESS_KEYS }, { status: 400 });
  }

  const tmdbOk = hasTmdbCredentials();
  const results: ShowProgress[] = [];
  const queue = [...keys];
  async function worker() {
    while (queue.length && !req.signal.aborted) {
      const key = queue.shift()!;
      const [type, raw] = key.split(":");
      const id = Number(raw);
      try {
        const p =
          type === "tvm"
            ? await tvmProgress(id)
            : tmdbOk
              ? await tmdbProgress(id)
              : null;
        if (p) results.push({ key, ...p });
      } catch {
        // Return the successful shows and let the client retry missing keys.
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, keys.length) }, worker));

  return NextResponse.json(results, {
    headers: {
      "Cache-Control": results.length === keys.length ? "private, max-age=300" : "no-store",
    },
  });
}
