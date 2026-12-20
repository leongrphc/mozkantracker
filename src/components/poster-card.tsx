import Image from "next/image";
import Link from "next/link";
import * as Classic from "@/components/classic/poster-card";
import { Design } from "@/components/design";
import { PreviewActions } from "@/components/preview-actions";
import { TrailerPreview } from "@/components/trailer-preview";

/** movie / tv: TMDB, tvm: TVmaze (anahtarsız yedek) */
export type MediaKind = "movie" | "tv" | "tvm";

export interface PosterCardData {
  id: number;
  type: MediaKind;
  title: string;
  year?: string;
  poster: string | null;
  /** yatay kart için geniş görsel (yoksa afiş kullanılır) */
  backdrop?: string | null;
  rating?: number;
}

function kindLabel(type: MediaKind) {
  return type === "movie" ? "Film" : "Dizi";
}

function Rating({ value }: { value?: number }) {
  if (!value) return null;
  return (
    <span className="font-semibold tabular-nums text-good">
      %{Math.round(value * 10)} puan
    </span>
  );
}

/** Dikey afiş kartı (sinema tasarımı). */
export function CinemaPosterCard({ item }: { item: PosterCardData }) {
  return (
    <Link
      href={`/${item.type}/${item.id}`}
      prefetch={false}
      className="group block rounded-md focus-visible:outline-offset-4"
    >
      <div className="relative aspect-[2/3] overflow-hidden rounded-md bg-surface-2 shadow-lg ring-1 ring-white/5 transition duration-300 group-hover:z-10 group-hover:scale-[1.04] group-hover:shadow-black/80 group-hover:ring-white/30">
        {item.poster ? (
          <Image
            src={item.poster}
            alt=""
            fill
            sizes="(min-width: 1024px) 200px, (min-width: 640px) 25vw, 45vw"
            className="object-cover"
          />
        ) : (
          <div className="flex h-full items-center justify-center p-3 text-center text-lg font-bold text-muted">
            {item.title}
          </div>
        )}
        <TrailerPreview type={item.type} id={item.id} title={item.title} actions={<PreviewActions item={item} />} />
        <div className="absolute inset-x-0 bottom-0 z-[2] translate-y-full bg-gradient-to-t from-black via-black/90 to-transparent p-3 pt-8 text-xs transition-transform duration-300 group-hover:translate-y-0">
          <p className="line-clamp-2 text-sm font-semibold leading-snug">{item.title}</p>
          <p className="mt-1 flex flex-wrap gap-x-2 text-fg/70">
            <Rating value={item.rating} />
            {item.year ? <span>{item.year}</span> : null}
            <span className="rounded-sm border border-fg/40 px-1 text-[10px] uppercase leading-4">
              {kindLabel(item.type)}
            </span>
          </p>
        </div>
      </div>
    </Link>
  );
}

/** Yatay (16:9) kart: ana raflar ve öneriler için. */
export function LandscapeCard({ item }: { item: PosterCardData }) {
  const src = item.backdrop ?? item.poster;
  return (
    <Link
      href={`/${item.type}/${item.id}`}
      prefetch={false}
      className="group block rounded-md focus-visible:outline-offset-4"
    >
      <div className="relative aspect-video overflow-hidden rounded-md bg-surface-2 shadow-lg transition duration-300 group-hover:scale-[1.06] group-hover:shadow-2xl group-hover:shadow-black/80 group-focus-visible:scale-[1.06]">
        {src ? (
          <Image
            src={src}
            alt=""
            fill
            sizes="(min-width: 1280px) 22vw, (min-width: 768px) 30vw, 70vw"
            className={`object-cover ${item.backdrop ? "" : "object-top"}`}
          />
        ) : null}
        <TrailerPreview type={item.type} id={item.id} title={item.title} actions={<PreviewActions item={item} />} />
        <div className="absolute inset-0 z-[2] bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 z-[2] p-3">
          <p className="line-clamp-1 text-sm font-bold drop-shadow sm:text-base">{item.title}</p>
          <p className="mt-0.5 flex max-h-0 flex-wrap gap-x-2 overflow-hidden text-xs text-fg/75 opacity-0 transition-all duration-300 group-hover:max-h-6 group-hover:opacity-100 group-focus-visible:max-h-6 group-focus-visible:opacity-100">
            <Rating value={item.rating} />
            {item.year ? <span>{item.year}</span> : null}
            <span>{kindLabel(item.type)}</span>
          </p>
        </div>
      </div>
    </Link>
  );
}

/** İlk 10 kartı: büyük sıra numarası + afiş. */
export function RankedCard({ item, rank }: { item: PosterCardData; rank: number }) {
  return (
    <Link
      href={`/${item.type}/${item.id}`}
      prefetch={false}
      aria-label={`${rank}. ${item.title}`}
      className="group flex items-end rounded-md focus-visible:outline-offset-4"
    >
      <span
        aria-hidden="true"
        className="rank-number -mr-[0.12em] select-none text-[9rem] sm:text-[11rem]"
      >
        {rank}
      </span>
      <div className="relative aspect-[2/3] w-28 shrink-0 overflow-hidden rounded-md bg-surface-2 shadow-xl transition duration-300 group-hover:scale-[1.05] sm:w-36">
        {item.poster ? (
          <Image src={item.poster} alt="" fill sizes="144px" className="object-cover" />
        ) : null}
      </div>
    </Link>
  );
}

function CinemaPosterGrid({ items }: { items: PosterCardData[] }) {
  return (
    <div className="grid grid-cols-2 gap-x-2 gap-y-6 sm:grid-cols-4 sm:gap-x-3 lg:grid-cols-6">
      {items.map((i) => (
        <CinemaPosterCard key={`${i.type}-${i.id}`} item={i} />
      ))}
    </div>
  );
}

function CinemaPosterGridSkeleton({ count = 12 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-x-2 gap-y-6 sm:grid-cols-4 sm:gap-x-3 lg:grid-cols-6">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="aspect-[2/3] animate-pulse rounded-md bg-surface-2" />
      ))}
    </div>
  );
}

/* ---------- tasarıma göre seçilen ortak bileşenler ---------- */

export function PosterCard({ item }: { item: PosterCardData }) {
  return <Design cinema={<CinemaPosterCard item={item} />} classic={<Classic.PosterCard item={item} />} />;
}

export function PosterGrid({ items }: { items: PosterCardData[] }) {
  return <Design cinema={<CinemaPosterGrid items={items} />} classic={<Classic.PosterGrid items={items} />} />;
}

export function PosterGridSkeleton({ count = 12 }: { count?: number }) {
  return (
    <Design
      cinema={<CinemaPosterGridSkeleton count={count} />}
      classic={<Classic.PosterGridSkeleton count={count} />}
    />
  );
}
