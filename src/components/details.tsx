import Image from "next/image";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import * as Classic from "@/components/classic/details";
import { Design } from "@/components/design";
import { PlayIcon } from "@/components/billboard";
import { MediaRow } from "@/components/media-row";
import { LandscapeCard, type PosterCardData } from "@/components/poster-card";
import { SeasonCount } from "@/components/tracker-controls";
import {
  img,
  type Provider,
  type Video,
  type WatchProviders,
} from "@/lib/tmdb";
import type { Card } from "@/lib/tracker";

export interface NormalizedCast {
  key: string;
  name: string;
  character: string;
  photo: string | null;
}

export interface NormalizedSeason {
  key: number;
  number: number;
  name: string;
  episodeCount: number;
  year: string;
  poster: string | null;
  href: string;
}

/** backdrop ve poster tam URL olarak verilir (TMDB ya da TVmaze); backdrop yoksa afiş bulanık zemin olur. */
function CinemaDetailHero({
  backdrop,
  poster,
  title,
  originalTitle,
  meta,
  tagline,
  children,
}: {
  backdrop: string | null;
  poster: string | null;
  title: string;
  originalTitle?: string;
  meta: (string | null | undefined | false)[];
  tagline?: string;
  children?: ReactNode;
}) {
  return (
    <section className="relative isolate -mt-16 flex min-h-[70vh] items-end overflow-hidden sm:min-h-[min(56.25vw,88vh)]">
      {backdrop || poster ? (
        <Image
          src={(backdrop ?? poster)!}
          alt=""
          fill
          priority
          sizes="100vw"
          className={`-z-20 object-cover object-[center_20%] ${backdrop ? "" : "scale-110 blur-2xl"}`}
        />
      ) : (
        <div className="absolute inset-0 -z-20 bg-surface" />
      )}
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/90 via-black/55 to-black/10" />
      <div className="absolute inset-x-0 bottom-0 -z-10 h-1/2 bg-gradient-to-t from-bg via-bg/70 to-transparent" />
      <div className="px-gutter flex w-full flex-col gap-6 pb-10 pt-28 sm:flex-row sm:items-end sm:gap-10 sm:pb-16">
        <div className="min-w-0 max-w-3xl flex-1">
          <h1 className="text-4xl font-black leading-[0.95] tracking-tight drop-shadow-[0_2px_12px_rgba(0,0,0,0.6)] sm:text-6xl">
            {title}
          </h1>
          {originalTitle && originalTitle !== title ? (
            <p className="mt-2 text-fg/60">{originalTitle}</p>
          ) : null}
          <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-medium text-fg/80">
            {meta.filter(Boolean).map((m, i) => (
              <span
                key={i}
                className={
                  typeof m === "string" && m.startsWith("★")
                    ? "font-bold text-good"
                    : i === 0
                      ? "rounded-sm border border-fg/50 px-1.5 text-xs leading-5"
                      : ""
                }
              >
                {m}
              </span>
            ))}
          </p>
          {tagline ? (
            <p className="mt-4 text-lg font-semibold italic text-fg/90">
              {tagline}
            </p>
          ) : null}
          {children}
        </div>
      </div>
    </section>
  );
}

function CinemaPlayLink({
  href,
  children = "İzle",
}: {
  href: string;
  children?: ReactNode;
}) {
  return (
    <Link
      href={href}
      prefetch={false}
      className="inline-flex items-center gap-2 rounded bg-fg px-6 py-2.5 text-base font-bold text-black transition hover:bg-fg/75 sm:px-8 sm:text-lg"
    >
      <PlayIcon />
      {children}
    </Link>
  );
}

function CinemaSection({
  title,
  children,
  aside,
}: {
  title: string;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <section className="px-gutter py-6 sm:py-8">
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h2 className="text-lg font-bold sm:text-xl lg:text-2xl">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

function ProviderRow({ label, items }: { label: string; items?: Provider[] }) {
  if (!items?.length) return null;
  const sorted = [...items].sort((a, b) => a.display_priority - b.display_priority);
  return (
    <div>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">
        {label}
      </p>
      <ul className="flex flex-wrap gap-3">
        {sorted.map((p) => (
          <li
            key={p.provider_id}
            className="flex items-center gap-2 rounded-md bg-surface-2/70 py-1.5 pl-1.5 pr-3 ring-1 ring-white/5"
          >
            <Image
              src={img(p.logo_path, "w92")!}
              alt=""
              width={32}
              height={32}
              className="rounded"
            />
            <span className="text-sm">{p.provider_name}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function CinemaWhereToWatch({
  providers,
  title,
}: {
  providers: WatchProviders | null;
  title: string;
}) {
  const has =
    providers &&
    (providers.flatrate?.length ||
      providers.free?.length ||
      providers.ads?.length ||
      providers.rent?.length ||
      providers.buy?.length);

  return (
    <CinemaSection
      title="Nerede izlenir?"
      aside={<span className="text-xs text-muted">Türkiye · JustWatch verisi</span>}
    >
      {has ? (
        <div className="max-w-4xl space-y-5 rounded-md bg-surface p-5">
          <ProviderRow label="Abonelikle" items={providers.flatrate} />
          <ProviderRow label="Ücretsiz" items={providers.free} />
          <ProviderRow label="Reklamlı ücretsiz" items={providers.ads} />
          <ProviderRow label="Kirala" items={providers.rent} />
          <ProviderRow label="Satın al" items={providers.buy} />
          {providers.link ? (
            <a
              href={providers.link}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded bg-accent px-5 py-2.5 text-sm font-bold text-accent-ink transition hover:bg-[#f6121d]"
            >
              Platform bağlantılarını aç ↗
            </a>
          ) : null}
        </div>
      ) : (
        <div className="max-w-4xl rounded-md bg-surface p-5 text-sm text-muted">
          <p>
            Şu an Türkiye&apos;de yasal bir platformda bulunamadı. Sinemada
            gösterimde olabilir ya da henüz yayına girmemiş olabilir.
          </p>
          <a
            href={`https://www.justwatch.com/tr/arama?q=${encodeURIComponent(title)}`}
            target="_blank"
            rel="noreferrer"
            className="mt-3 inline-block font-semibold text-fg underline"
          >
            JustWatch&apos;ta ara ↗
          </a>
        </div>
      )}
    </CinemaSection>
  );
}

function CinemaTrailer({ video }: { video: Video | null }) {
  if (!video) return null;
  return (
    <CinemaSection title="Fragman">
      <div className="aspect-video max-w-5xl overflow-hidden rounded-md bg-black shadow-2xl">
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${video.key}?rel=0`}
          title={video.name}
          loading="lazy"
          allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          allowFullScreen
          className="h-full w-full"
        />
      </div>
    </CinemaSection>
  );
}

function CinemaCastRow({ cast }: { cast: NormalizedCast[] }) {
  const list = cast.slice(0, 15);
  if (!list.length) return null;
  return (
    <CinemaSection title="Oyuncular">
      <ul className="scroll-row -mx-[var(--gutter)] flex gap-3 overflow-x-auto px-gutter pb-2">
        {list.map((c) => (
          <li key={c.key} className="w-24 shrink-0 text-center sm:w-28">
            <div className="relative mx-auto aspect-square w-full overflow-hidden rounded-full bg-surface-2 ring-1 ring-white/10">
              {c.photo ? (
                <Image src={c.photo} alt="" fill sizes="112px" className="object-cover" />
              ) : null}
            </div>
            <p className="mt-2 text-sm font-medium leading-tight">{c.name}</p>
            <p className="line-clamp-2 text-xs text-muted">{c.character}</p>
          </li>
        ))}
      </ul>
    </CinemaSection>
  );
}

function CinemaSeasonGrid({
  card,
  seasons,
}: {
  card: Card;
  seasons: NormalizedSeason[];
}) {
  if (!seasons.length) return null;
  return (
    <CinemaSection title="Sezonlar">
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {seasons.map((s) => (
          <li key={s.key}>
            <Link
              href={s.href}
              prefetch={false}
              className="flex gap-4 rounded-md bg-surface p-3 ring-1 ring-white/5 transition hover:bg-surface-2 hover:ring-white/25"
            >
              <div className="relative aspect-[2/3] w-16 shrink-0 overflow-hidden rounded bg-surface-2">
                {s.poster ? (
                  <Image src={s.poster} alt="" fill sizes="64px" className="object-cover" />
                ) : null}
              </div>
              <div className="min-w-0 py-1">
                <p className="font-bold">{s.name}</p>
                <p className="text-sm text-muted">
                  {s.episodeCount} bölüm
                  {s.year ? ` · ${s.year}` : ""}
                </p>
                <p className="mt-1 text-xs">
                  <SeasonCount card={card} season={s.number} total={s.episodeCount} />
                </p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </CinemaSection>
  );
}

function CinemaNextEpisodes({
  items,
}: {
  items: { label: string; href: string; code: string; name: string; date: string }[];
}) {
  if (!items.length) return null;
  return (
    <div className="mt-5 grid max-w-2xl gap-2 sm:grid-cols-2">
      {items.map((i) => (
        <Link
          key={i.label}
          href={i.href}
          prefetch={false}
          className="block rounded-md bg-black/50 px-4 py-3 ring-1 ring-white/15 backdrop-blur transition hover:bg-black/70 hover:ring-white/40"
        >
          <p className="text-xs font-semibold uppercase tracking-wider text-fg/60">{i.label}</p>
          <p className="mt-0.5 text-sm">
            <span className="font-bold text-fg">{i.code}</span> {i.name} ·{" "}
            <span className="text-muted">{i.date}</span>
          </p>
        </Link>
      ))}
    </div>
  );
}

function CinemaCardRow({
  title,
  items,
}: {
  title: string;
  items: PosterCardData[];
}) {
  if (!items.length) return null;
  return (
    <MediaRow title={title}>
      {items.map((i) => (
        <LandscapeCard key={`${i.type}-${i.id}`} item={i} />
      ))}
    </MediaRow>
  );
}

function CinemaDetailSkeleton() {
  return (
    <div className="-mt-16 flex min-h-[70vh] items-end bg-surface">
      <div className="px-gutter w-full space-y-4 pb-16">
        <div className="h-14 w-2/3 max-w-xl animate-pulse rounded bg-surface-2" />
        <div className="h-4 w-1/3 max-w-xs animate-pulse rounded bg-surface-2" />
        <div className="h-20 w-full max-w-2xl animate-pulse rounded bg-surface-2" />
        <div className="h-12 w-40 animate-pulse rounded bg-surface-2" />
      </div>
    </div>
  );
}

/* ---------- tasarıma göre seçilen ortak bileşenler ---------- */

export function DetailHero(props: ComponentProps<typeof CinemaDetailHero>) {
  return <Design cinema={<CinemaDetailHero {...props} />} classic={<Classic.DetailHero {...props} />} />;
}

export function PlayLink(props: ComponentProps<typeof CinemaPlayLink>) {
  return <Design cinema={<CinemaPlayLink {...props} />} classic={<Classic.PlayLink {...props} />} />;
}

export function Section(props: ComponentProps<typeof CinemaSection>) {
  return <Design cinema={<CinemaSection {...props} />} classic={<Classic.Section {...props} />} />;
}

export function WhereToWatch(props: ComponentProps<typeof CinemaWhereToWatch>) {
  return <Design cinema={<CinemaWhereToWatch {...props} />} classic={<Classic.WhereToWatch {...props} />} />;
}

export function Trailer(props: ComponentProps<typeof CinemaTrailer>) {
  return <Design cinema={<CinemaTrailer {...props} />} classic={<Classic.Trailer {...props} />} />;
}

export function CastRow(props: ComponentProps<typeof CinemaCastRow>) {
  return <Design cinema={<CinemaCastRow {...props} />} classic={<Classic.CastRow {...props} />} />;
}

export function SeasonGrid(props: ComponentProps<typeof CinemaSeasonGrid>) {
  return <Design cinema={<CinemaSeasonGrid {...props} />} classic={<Classic.SeasonGrid {...props} />} />;
}

export function NextEpisodes(props: ComponentProps<typeof CinemaNextEpisodes>) {
  return <Design cinema={<CinemaNextEpisodes {...props} />} classic={<Classic.NextEpisodes {...props} />} />;
}

export function CardRow(props: ComponentProps<typeof CinemaCardRow>) {
  return <Design cinema={<CinemaCardRow {...props} />} classic={<Classic.CardRow {...props} />} />;
}

export function DetailSkeleton() {
  return <Design cinema={<CinemaDetailSkeleton />} classic={<Classic.DetailSkeleton />} />;
}
