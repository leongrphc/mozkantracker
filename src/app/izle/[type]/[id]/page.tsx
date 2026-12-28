import { Suspense } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Player } from "@/components/player";
import { SetupNotice } from "@/components/setup-notice";
import { playerSources, withExtraSource } from "@/lib/player";
import { resolveDizipal } from "@/lib/dizipal";
import { subtitleProxyUrl } from "@/lib/subtitles";
import {
  formatDate,
  formatRuntime,
  getMovie,
  getSeason,
  getTv,
  hasTmdbCredentials,
  img,
  resolveTmdbId,
  yearOf,
} from "@/lib/tmdb";
import { stripHtml, tvmCard, tvmImg, tvmShow } from "@/lib/tvmaze";
import type { Card } from "@/lib/tracker";
import { nextAired, todayInTurkey } from "../../../../../shared/episodes";

type Params = Promise<{ type: string; id: string }>;
type SP = Promise<Record<string, string | string[] | undefined>>;

function one(v?: string | string[]) {
  return Array.isArray(v) ? v[0] : v;
}

function parseId(raw: string) {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function parsePosition(sp: Awaited<SP>) {
  const s = Number(one(sp.s));
  const e = Number(one(sp.e));
  return {
    season: Number.isInteger(s) && s > 0 ? s : 1,
    episode: Number.isInteger(e) && e > 0 ? e : 1,
  };
}

/** Altyazı proxy'si için mutlak kök adresi. */
async function siteOrigin() {
  const configured =
    process.env.NEXT_PUBLIC_SITE_URL ??
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : null);
  if (configured) return configured.replace(/\/$/, "");

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) return null;
  const proto =
    h.get("x-forwarded-proto") ??
    (host.includes("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const p = await params;
  const id = parseId(p.id);
  // Dizipal HLS akışı CDN'de yabancı Referer'ı engelliyor; sayfadaki medya
  // istekleri referer göndermez. Kaynak iframe'leri kendi referrerPolicy
  // özniteliklerini taşıdığı için etkilenmez.
  const meta = (title: string): Metadata => ({ title, referrer: "no-referrer" });
  if (!id) return meta("Oynatıcı");

  if (p.type === "movie") {
    if (!hasTmdbCredentials()) return meta("Film izle");
    const m = await getMovie(id);
    return meta(m ? `${m.title} izle` : "Bulunamadı");
  }
  if (p.type === "tv") {
    if (!hasTmdbCredentials()) return meta("Dizi izle");
    const t = await getTv(id);
    return meta(t ? `${t.name} izle` : "Bulunamadı");
  }
  if (p.type === "tvm") {
    const s = await tvmShow(id);
    return meta(s ? `${s.name} izle` : "Bulunamadı");
  }
  return meta("Oynatıcı");
}

export default function WatchPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SP;
}) {
  return (
    <Suspense fallback={<PlayerSkeleton />}>
      <Watch params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Watch({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SP;
}) {
  const p = await params;
  const id = parseId(p.id);
  if (!id) notFound();
  const { season, episode } = parsePosition(await searchParams);
  const origin = await siteOrigin();

  if (p.type === "movie") {
    if (!hasTmdbCredentials()) return <Notice><SetupNotice /></Notice>;
    const m = await getMovie(id);
    if (!m) notFound();
    const sources = withExtraSource(
      playerSources({
        tmdbId: m.id,
        type: "movie",
        subtitleUrl: subtitleProxyUrl({
          tmdbId: m.id,
          type: "movie",
          origin,
        }),
      }),
      await resolveDizipal({
        type: "movie",
        title: m.title,
        originalTitle: m.original_title,
        year: yearOf(m.release_date),
      }),
    );
    return (
      <Player
        sources={sources}
        playbackId={`movie:${m.id}`}
        media={{ tmdbId: m.id, type: "movie" }}
        title={m.title}
        subtitle={[yearOf(m.release_date), "Film", formatRuntime(m.runtime)]
          .filter(Boolean)
          .join(" · ")}
        overview={m.overview || undefined}
        backHref={`/movie/${m.id}`}
        poster={img(m.poster_path, "w342")}
        nextHref={null}
        nextLabel={null}
        watch={null}
      />
    );
  }

  if (p.type === "tv") {
    if (!hasTmdbCredentials()) return <Notice><SetupNotice /></Notice>;
    const [t, s] = await Promise.all([getTv(id), getSeason(id, season)]);
    if (!t || !s) notFound();

    const eps = s.episodes
      .filter((e) => e.episode_number > 0)
      .sort((a, b) => a.episode_number - b.episode_number);
    const idx = eps.findIndex((e) => e.episode_number === episode);
    if (idx === -1) notFound();
    const current = eps[idx];
    const candidate = nextAired(t, { season, episode });
    let following = eps.at(idx + 1);
    if (!following && candidate && candidate.season > season) {
      // A failed lookup for the following season must not block the current player.
      const subsequent = await getSeason(id, candidate.season).catch(() => null);
      following = subsequent?.episodes.filter((ep) => ep.episode_number > 0)
        .sort((a, b) => a.episode_number - b.episode_number)[0];
    }
    const nextEp = following?.air_date && following.air_date <= todayInTurkey() ? following : null;
    const sources = withExtraSource(
      playerSources({
        tmdbId: t.id,
        type: "tv",
        season,
        episode,
        subtitleUrl: subtitleProxyUrl({
          tmdbId: t.id,
          type: "tv",
          season,
          episode,
          origin,
        }),
      }),
      await resolveDizipal({
        type: "tv",
        title: t.name,
        originalTitle: t.original_name,
        year: yearOf(t.first_air_date),
        season,
        episode,
      }),
    );

    const card: Card = {
      id: t.id,
      type: "tv",
      title: t.name,
      year: yearOf(t.first_air_date),
      poster: img(t.poster_path, "w342"),
      rating: t.vote_average || undefined,
      totalEpisodes: t.seasons
        .filter((x) => x.season_number > 0)
        .reduce((n, x) => n + x.episode_count, 0),
      genres: t.genres.map((genre) => genre.name),
      runtime: t.episode_run_time[0] ?? undefined,
    };

    return (
      <Player
        key={`tv:${id}:${season}:${episode}`}
        sources={sources}
        playbackId={`tv:${t.id}:s${season}e${episode}`}
        media={{ tmdbId: t.id, type: "tv", season, episode }}
        title={current.name || `${t.name} · ${season}. Sezon`}
        subtitle={[
          t.name,
          `S${season} B${episode}`,
          formatDate(current.air_date),
          formatRuntime(current.runtime),
        ]
          .filter(Boolean)
          .join(" · ")}
        overview={current.overview || undefined}
        backHref={`/tv/${t.id}/season/${season}#e${episode}`}
        poster={img(current.still_path, "w300") ?? img(t.poster_path, "w342")}
        nextHref={
          nextEp
            ? `/izle/tv/${t.id}?s=${nextEp.season_number}&e=${nextEp.episode_number}`
            : null
        }
        nextLabel={
          nextEp
            ? `S${nextEp.season_number} B${nextEp.episode_number} · ${nextEp.name}`
            : null
        }
        watch={{ card, epKey: `s${season}e${episode}` }}
      />
    );
  }

  if (p.type === "tvm") {
    const show = await tvmShow(id);
    if (!show) notFound();

    const eps = show._embedded.episodes
      .filter((e) => e.number != null && e.season > 0)
      .sort((a, b) => a.season - b.season || a.number! - b.number!);
    const idx = eps.findIndex(
      (e) => e.season === season && e.number === episode,
    );
    if (idx === -1) notFound();
    const current = eps[idx];
    const following = eps[idx + 1];
    const nextEp = following?.airdate && following.airdate <= todayInTurkey() ? following : null;

    const tmdbId = await resolveTmdbId({
      title: show.name,
      year: show.premiered?.slice(0, 4),
      type: "tv",
    });
    if (!tmdbId) {
      return (
        <Notice>
          <p className="text-lg">Bu dizi için oynatıcı bulunamadı.</p>
          <p className="mt-2 text-sm text-muted">
            &quot;{show.name}&quot; TMDB kataloğunda eşleşmedi. TMDB anahtarı
            tanımlıysa yeniden deneyin.
          </p>
          <Link
            href={`/tvm/${show.id}/season/${season}`}
            prefetch={false}
            className="mt-4 inline-block text-accent underline"
          >
            Bölümlere dön
          </Link>
        </Notice>
      );
    }

    const card: Card = {
      ...tvmCard(show),
      totalEpisodes: eps.length,
      runtime: show.averageRuntime ?? show.runtime ?? undefined,
    };
    const sources = withExtraSource(
      playerSources({
        tmdbId,
        type: "tv",
        season,
        episode,
        subtitleUrl: subtitleProxyUrl({
          tmdbId,
          type: "tv",
          season,
          episode,
          origin,
        }),
      }),
      await resolveDizipal({
        type: "tv",
        title: show.name,
        year: show.premiered?.slice(0, 4),
        season,
        episode,
      }),
    );

    return (
      <Player
        key={`tvm:${id}:${season}:${episode}`}
        sources={sources}
        playbackId={`tvm:${show.id}:s${season}e${episode}`}
        media={{ tmdbId, type: "tv", season, episode }}
        title={current.name || `${show.name} · ${season}. Sezon`}
        subtitle={[
          show.name,
          `S${season} B${episode}`,
          current.airdate ? formatDate(current.airdate) : null,
          formatRuntime(current.runtime),
        ]
          .filter(Boolean)
          .join(" · ")}
        overview={stripHtml(current.summary) || undefined}
        backHref={`/tvm/${show.id}/season/${season}#e${episode}`}
        poster={tvmImg(current.image, true) ?? tvmImg(show.image, true)}
        nextHref={
          nextEp
            ? `/izle/tvm/${show.id}?s=${nextEp.season}&e=${nextEp.number}`
            : null
        }
        nextLabel={
          nextEp ? `S${nextEp.season} B${nextEp.number} · ${nextEp.name}` : null
        }
        watch={{ card, epKey: `s${season}e${episode}` }}
      />
    );
  }

  notFound();
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl px-4 py-12">
      <div className="rounded-md border border-line bg-surface/60 p-6">
        {children}
      </div>
    </div>
  );
}

function PlayerSkeleton() {
  return (
    <div className="px-gutter py-6 sm:py-8">
      <div className="h-4 w-16 animate-pulse rounded bg-surface-2" />
      <div className="mt-3 aspect-video w-full animate-pulse rounded-md bg-surface-2" />
      <div className="mt-5 space-y-3">
        <div className="h-8 w-1/2 animate-pulse rounded bg-surface-2" />
        <div className="h-4 w-1/3 animate-pulse rounded bg-surface-2" />
      </div>
    </div>
  );
}
