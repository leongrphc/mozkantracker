import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

export interface BillboardData {
  id: number;
  type: "movie" | "tv";
  title: string;
  overview?: string;
  backdrop: string | null;
  year?: string;
  rating?: number;
}

export function PlayIcon({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M6 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L7.5 3.64A1 1 0 0 0 6 4.5Z" />
    </svg>
  );
}

export function InfoIcon({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className={className}>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M12 11v6M12 7.5v.01" strokeLinecap="round" />
    </svg>
  );
}

const btn =
  "inline-flex items-center gap-2 rounded px-5 py-2 text-base font-bold transition sm:px-7 sm:py-2.5 sm:text-lg";

export function PrimaryButton({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} prefetch={false} className={`${btn} bg-fg text-black hover:bg-fg/75`}>
      <PlayIcon />
      {children}
    </Link>
  );
}

export function SecondaryButton({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      prefetch={false}
      className={`${btn} bg-[rgba(109,109,110,0.7)] text-fg hover:bg-[rgba(109,109,110,0.45)]`}
    >
      <InfoIcon />
      {children}
    </Link>
  );
}

/** Ana sayfanın tepesindeki büyük, tam genişlikte vitrin. */
export function Billboard({ item, eyebrow }: { item: BillboardData; eyebrow?: string }) {
  const playHref =
    item.type === "movie" ? `/izle/movie/${item.id}` : `/izle/tv/${item.id}?s=1&e=1`;
  return (
    <section className="relative isolate -mt-16 flex min-h-[78vh] items-end overflow-hidden sm:min-h-[56.25vw] sm:max-h-[92vh]">
      {item.backdrop ? (
        <Image
          src={item.backdrop}
          alt=""
          fill
          priority
          sizes="100vw"
          className="-z-20 object-cover object-[center_20%]"
        />
      ) : (
        <div className="absolute inset-0 -z-20 bg-surface-2" />
      )}
      {/* soldan okunabilirlik, alttan raflara yumuşak geçiş */}
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/85 via-black/35 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 -z-10 h-2/5 bg-gradient-to-t from-bg via-bg/60 to-transparent" />

      <div className="px-gutter w-full pb-[12vh] sm:pb-[14%]">
        <div className="max-w-xl lg:max-w-2xl">
          {eyebrow ? (
            <p className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.25em] text-fg/90 sm:text-sm">
              <span className="inline-block h-4 w-1 bg-accent" aria-hidden="true" />
              {eyebrow}
            </p>
          ) : null}
          <h1 className="text-4xl font-black leading-[0.95] tracking-tight drop-shadow-[0_2px_12px_rgba(0,0,0,0.6)] sm:text-6xl lg:text-7xl">
            {item.title}
          </h1>
          <p className="mt-4 flex flex-wrap items-center gap-x-3 text-sm font-medium text-fg/85">
            {item.rating ? (
              <span className="font-bold text-good">%{Math.round(item.rating * 10)} puan</span>
            ) : null}
            {item.year ? <span>{item.year}</span> : null}
            <span className="rounded-sm border border-fg/50 px-1.5 text-xs leading-5">
              {item.type === "movie" ? "Film" : "Dizi"}
            </span>
          </p>
          {item.overview ? (
            <p className="mt-4 line-clamp-3 text-base leading-snug text-fg/90 drop-shadow sm:text-lg lg:text-xl">
              {item.overview}
            </p>
          ) : null}
          <div className="mt-6 flex flex-wrap gap-3">
            <PrimaryButton href={playHref}>Oynat</PrimaryButton>
            <SecondaryButton href={`/${item.type}/${item.id}`}>Daha Fazla Bilgi</SecondaryButton>
          </div>
        </div>
      </div>
    </section>
  );
}

export function BillboardSkeleton() {
  return (
    <section className="relative -mt-16 flex min-h-[78vh] items-end bg-surface sm:min-h-[56.25vw] sm:max-h-[92vh]">
      <div className="px-gutter w-full space-y-4 pb-[14%]">
        <div className="h-16 w-2/3 max-w-lg animate-pulse rounded bg-surface-2" />
        <div className="h-20 w-full max-w-xl animate-pulse rounded bg-surface-2" />
        <div className="flex gap-3">
          <div className="h-12 w-32 animate-pulse rounded bg-surface-2" />
          <div className="h-12 w-48 animate-pulse rounded bg-surface-2" />
        </div>
      </div>
    </section>
  );
}
