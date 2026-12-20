"use client";

import Image from "next/image";
import type { ComponentProps } from "react";
import Link from "next/link";
import { PlayIcon } from "@/components/billboard";
import * as Classic from "@/components/classic/continue-watching";
import { Design } from "@/components/design";
import { MediaRow } from "@/components/media-row";
import { epKey, setEpisodes, useTracker } from "@/lib/tracker";
import { freshEpisode } from "../../shared/episodes";
import { showHref, useShowProgress, type ShowRow } from "@/lib/use-progress";

function CinemaNextUpCard({
  row,
  className = "",
}: {
  row: ShowRow;
  className?: string;
}) {
  const { item, nextUp, remaining, progress } = row;
  if (!nextUp) return null;
  const total = progress.aired.length;
  const pct = total ? Math.round(((total - remaining) / total) * 100) : 0;
  const playHref = `/izle/${item.type}/${item.id}?s=${nextUp.season}&e=${nextUp.episode}`;

  return (
    <div
      className={`group relative flex overflow-hidden rounded-md bg-surface shadow-lg ring-1 ring-white/5 transition hover:ring-white/25 ${className}`}
    >
      <Link
        href={showHref(item)}
        prefetch={false}
        className="relative aspect-[2/3] w-20 shrink-0 bg-surface-2 sm:w-24"
        aria-label={item.title}
      >
        {item.poster ? (
          <Image src={item.poster} alt="" fill sizes="96px" className="object-cover" />
        ) : null}
      </Link>
      <div className="flex min-w-0 flex-1 flex-col p-3">
        <Link href={showHref(item)} prefetch={false} className="truncate font-bold hover:underline">
          {item.title}
        </Link>
        <p className="text-sm text-fg/70">
          S{nextUp.season}:B{nextUp.episode} · {remaining} bölüm kaldı
        </p>
        <div className="mt-auto flex items-center gap-2 pt-2">
          <Link
            href={playHref}
            prefetch={false}
            aria-label={`Oynat: S${nextUp.season} B${nextUp.episode}`}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-fg text-black transition hover:bg-fg/75"
          >
            <PlayIcon className="h-4 w-4" />
          </Link>
          <button
            type="button"
            onClick={() => setEpisodes(item, [epKey(nextUp.season, nextUp.episode)], true)}
            aria-label="İzledim olarak işaretle"
            title="İzledim"
            className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-fg/50 text-sm text-fg transition hover:border-fg"
          >
            ✓
          </button>
        </div>
      </div>
      <div className="absolute inset-x-0 bottom-0 h-[3px] bg-fg/20" aria-hidden="true">
        <div className="h-full bg-accent" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function ContinueWatching() {
  const { rows, loading, empty } = useShowProgress(["watching"]);
  const { watched } = useTracker();
  // Yeni çıkan bölüme yetişmiş diziler "Bu hafta yeni bölüm" rafında.
  const visible = rows.filter(
    (r) => r.nextUp && !freshEpisode(r.item.status, r.progress.recent, watched[`${r.item.type}:${r.item.id}`] ?? [], r.nextUp),
  );
  if (empty || (!loading && visible.length === 0)) return null;

  if (loading && visible.length === 0) {
    return (
      <div className="px-gutter py-4">
        <div className="mb-3 h-6 w-56 animate-pulse rounded bg-surface-2" />
        <div className="flex gap-2 overflow-hidden">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-32 w-80 shrink-0 animate-pulse rounded-md bg-surface-2" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <MediaRow
      title="İzlemeye devam et"
      href="/takvim"
      hrefLabel="Takvim"
      itemClassName="w-[78vw] sm:w-[46vw] md:w-[34vw] lg:w-[26vw] xl:w-[22vw]"
    >
      {visible.map((r) => (
        <CinemaNextUpCard key={`${r.item.type}-${r.item.id}`} row={r} />
      ))}
    </MediaRow>
  );
}

/** Takvim sayfasında da kullanılır: tasarıma göre seçilir. */
export function NextUpCard(props: ComponentProps<typeof CinemaNextUpCard>) {
  return <Design cinema={<CinemaNextUpCard {...props} />} classic={<Classic.NextUpCard {...props} />} />;
}
