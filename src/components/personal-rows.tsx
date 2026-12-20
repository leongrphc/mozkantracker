"use client";

import Image from "next/image";
import Link from "next/link";
import { PlayIcon } from "@/components/billboard";
import { MediaRow } from "@/components/media-row";
import { PosterCard } from "@/components/poster-card";
import { itemKey, useTracker } from "@/lib/tracker";
import { useRecommendations } from "@/lib/use-recommendations";
import { showHref, useShowProgress } from "@/lib/use-progress";
import { daysSince, freshEpisode } from "../../shared/episodes";

function airedLabel(date: string) {
  const days = daysSince(date);
  return days <= 0 ? "Bugün çıktı" : days === 1 ? "Dün çıktı" : `${days} gün önce çıktı`;
}

/**
 * Ana sayfa: takip ettiğin dizilerin bu hafta çıkan, henüz izlemediğin bölümleri.
 * İzlediğin ve bitirdiğin dizilerin ilerlemesi tek toplu istekle gelir
 * (/api/progress, 5 dk önbellekli).
 */
export function NewEpisodesRow() {
  const { rows } = useShowProgress(["watching", "done"]);
  const { watched } = useTracker();
  const fresh = rows.flatMap((row) => {
    const ep = freshEpisode(row.item.status, row.progress.recent, watched[itemKey(row.item.type, row.item.id)] ?? [], row.nextUp);
    return ep ? [{ row, ep }] : [];
  });
  if (!fresh.length) return null;

  return (
    <MediaRow
      title="Bu hafta yeni bölüm"
      href="/takvim"
      hrefLabel="Takvim"
      itemClassName="w-[78vw] sm:w-[46vw] md:w-[34vw] lg:w-[26vw] xl:w-[22vw]"
    >
      {fresh.map(({ row: { item }, ep }) => (
        <div
          key={`${item.type}-${item.id}`}
          className="group relative flex overflow-hidden rounded-md bg-surface shadow-lg ring-1 ring-white/5 transition hover:ring-white/25"
        >
          <Link
            href={showHref(item)}
            prefetch={false}
            className="relative aspect-[2/3] w-20 shrink-0 bg-surface-2 sm:w-24"
            aria-label={item.title}
          >
            {item.poster ? <Image src={item.poster} alt="" fill sizes="96px" className="object-cover" /> : null}
          </Link>
          <div className="flex min-w-0 flex-1 flex-col p-3">
            <Link href={showHref(item)} prefetch={false} className="truncate font-bold hover:underline">
              {item.title}
            </Link>
            <p className="text-sm text-fg/70">
              S{ep.season}:B{ep.episode} · {airedLabel(ep.date)}
            </p>
            <div className="mt-auto flex items-center gap-2 pt-2">
              <Link
                href={`/izle/${item.type}/${item.id}?s=${ep.season}&e=${ep.episode}`}
                prefetch={false}
                aria-label={`Oynat: ${item.title} S${ep.season} B${ep.episode}`}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-fg text-black transition hover:bg-fg/75"
              >
                <PlayIcon className="h-4 w-4" />
              </Link>
              <span className="rounded-sm bg-accent px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-accent-ink">
                Yeni bölüm
              </span>
            </div>
          </div>
        </div>
      ))}
    </MediaRow>
  );
}

/**
 * Ana sayfa: favorilerin ve 8+ puan verdiklerine benzeyenler. Tohum yoksa ya da
 * benzer bulunamazsa raf hiç çizilmez (ana sayfada popüler raflar zaten var).
 */
export function ForYouRow() {
  const { seeds, selection } = useRecommendations({ fallback: false });
  const picks = selection?.picks ?? [];
  if (!seeds.length || !picks.length) return null;
  const title = seeds.length === 1 ? `${seeds[0].title} sevenlere` : "Beğenilerine göre";

  return (
    <MediaRow
      title={title}
      href="/listem"
      hrefLabel="Listem"
      itemClassName="w-[30vw] sm:w-[22vw] md:w-[16vw] xl:w-[13.5vw]"
    >
      {picks.map(({ item }) => (
        <PosterCard key={`${item.type}-${item.id}`} item={item} />
      ))}
    </MediaRow>
  );
}
