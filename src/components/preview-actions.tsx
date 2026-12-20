"use client";

import Link from "next/link";
import type { PosterCardData } from "@/components/poster-card";
import { itemKey, requestRemoval, setStatus, useTracker } from "@/lib/tracker";

const round =
  "flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 bg-black/40 text-fg transition focus-visible:outline-2 focus-visible:outline-offset-2";

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

const PLUS = "M12 5v14M5 12h14";
const CHECK = "M5 12.5l4.5 4.5L19 7.5";
const EYE = "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6z";

/**
 * Fragman önizlemesinin altındaki düğmeler: detaya girmeden oynat, listeye ekle,
 * filmi izledim say. Dizinin tamamını tek tıkla izlendi saymak çok iddialı
 * olduğundan dizilerde "İzledim" yok; bölümler detay sayfasından işaretlenir.
 */
export function PreviewActions({ item }: { item: PosterCardData }) {
  const { list, watched } = useTracker();
  const key = itemKey(item.type, item.id);
  const tracked = list[key];
  const started = (watched[key]?.length ?? 0) > 0;
  // Yarım kalmış dizide hangi bölümün sırada olduğunu detay sayfası bilir.
  const playHref =
    item.type === "movie"
      ? `/izle/movie/${item.id}`
      : item.type === "tv" && !started
        ? `/izle/tv/${item.id}?s=1&e=1`
        : `/${item.type}/${item.id}`;
  const card = { id: item.id, type: item.type, title: item.title, year: item.year, poster: item.poster, backdrop: item.backdrop, rating: item.rating };
  const done = tracked?.status === "done";

  return (
    <>
      <Link
        href={playHref}
        prefetch={false}
        className="flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-fg pl-3 pr-4 text-sm font-bold text-black transition hover:bg-fg/80 focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden="true">
          <path d="M7 4.5v15l12-7.5z" />
        </svg>
        {started ? "Devam et" : "Oynat"}
      </Link>
      <button
        type="button"
        onClick={() => (tracked ? requestRemoval(card) : setStatus(card, "plan"))}
        aria-label={tracked ? `${item.title}: listemden çıkar` : `${item.title}: listeme ekle`}
        title={tracked ? "Listemden çıkar" : "Listeme ekle"}
        className={`${round} ${tracked ? "border-fg" : "border-white/50 hover:border-fg"}`}
      >
        <Icon d={tracked ? CHECK : PLUS} />
      </button>
      {item.type === "movie" && (
        <button
          type="button"
          disabled={done}
          onClick={() => setStatus(card, "done")}
          aria-label={done ? `${item.title}: izlendi` : `${item.title}: izledim olarak işaretle`}
          title={done ? "İzlendi" : "İzledim"}
          className={`${round} ${done ? "border-accent text-accent" : "border-white/50 hover:border-fg"}`}
        >
          <Icon d={EYE} />
        </button>
      )}
    </>
  );
}
