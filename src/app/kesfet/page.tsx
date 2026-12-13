import { Suspense } from "react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { PosterGrid, PosterGridSkeleton } from "@/components/poster-card";
import { SetupNotice } from "@/components/setup-notice";
import {
  discover,
  getGenres,
  getProviders,
  hasTmdbCredentials,
  img,
  type DiscoverSort,
} from "@/lib/tmdb";
import { parse, href, type SearchParams } from "@/lib/discovery";
import { AdvancedFilters } from "./advanced-filters";
import { toCard } from "@/lib/to-card";

export const metadata: Metadata = { title: "Keşfet" };

type SP = Promise<SearchParams>;

function Chip({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      prefetch={false}
      rel="nofollow"
      scroll={false}
      aria-current={active ? "true" : undefined}
      className={
        active
          ? "flex shrink-0 items-center gap-2 rounded-full bg-accent px-3 py-1.5 text-sm font-medium text-accent-ink"
          : "flex shrink-0 items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-sm text-muted hover:border-fg/60 hover:text-fg"
      }
    >
      {children}
    </Link>
  );
}

export default function DiscoverPage({ searchParams }: { searchParams: SP }) {
  return (
    <div className="px-gutter py-8">
      <h1 className="font-display text-4xl sm:text-5xl">Keşfet</h1>
      <p className="mt-1 text-sm text-muted">
        Türkiye&apos;deki platformlara ve türe göre filtrele.
      </p>
      <Suspense
        fallback={
          <div className="mt-6">
            <div className="mb-6 h-24 animate-pulse rounded-md bg-surface-2" />
            <PosterGridSkeleton />
          </div>
        }
      >
        <Results searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Results({ searchParams }: { searchParams: SP }) {
  const f = parse(await searchParams);
  if (!hasTmdbCredentials())
    return (
      <div className="mt-8">
        <SetupNotice />
      </div>
    );

  const [providers, genres, data] = await Promise.all([
    getProviders(f.tur),
    getGenres(f.tur),
    discover({
      type: f.tur,
      provider: f.platform,
      genre: f.kategori,
      startYear: f.baslangic,
      endYear: f.bitis,
      minRating: f.puan,
      minVotes: f.oy,
      maxMinutes: f.sure,
      language: f.dil,
      sort: f.sirala,
      page: f.sayfa,
    }),
  ]);
  const totalPages = Math.min(data.total_pages, 500);
  const sorts: [DiscoverSort, string][] = [
    ["popular", "Popüler"],
    ["rating", "En yüksek puan"],
    ["new", "En yeni"],
  ];

  return (
    <>
      <div className="mt-6 space-y-3">
        <div className="flex flex-wrap gap-2">
          <Chip href={href(f, { tur: "tv", platform: undefined, kategori: undefined })} active={f.tur === "tv"}>
            Diziler
          </Chip>
          <Chip href={href(f, { tur: "movie", platform: undefined, kategori: undefined })} active={f.tur === "movie"}>
            Filmler
          </Chip>
          <span className="mx-1 hidden w-px self-stretch bg-line sm:block" />
          <span className="w-full sm:hidden" aria-hidden="true" />
          {sorts.map(([k, label]) => (
            <Chip key={k} href={href(f, { sirala: k })} active={f.sirala === k}>
              {label}
            </Chip>
          ))}
        </div>

        <div className="scroll-row -mx-[var(--gutter)] flex gap-2 overflow-x-auto px-gutter pb-1">
          <Chip href={href(f, { platform: undefined })} active={!f.platform}>
            Tüm platformlar
          </Chip>
          {providers.map((p) => (
            <Chip
              key={p.provider_id}
              href={href(f, { platform: p.provider_id })}
              active={f.platform === p.provider_id}
            >
              <Image
                src={img(p.logo_path, "w92")!}
                alt=""
                width={20}
                height={20}
                className="rounded"
              />
              {p.provider_name}
            </Chip>
          ))}
        </div>

        <div className="scroll-row -mx-[var(--gutter)] flex gap-2 overflow-x-auto px-gutter pb-1">
          <Chip href={href(f, { kategori: undefined })} active={!f.kategori}>
            Tüm türler
          </Chip>
          {genres.map((g) => (
            <Chip key={g.id} href={href(f, { kategori: g.id })} active={f.kategori === g.id}>
              {g.name}
            </Chip>
          ))}
        </div>
      </div>

      <AdvancedFilters key={href(f, {})} filters={f} total={data.total_results} />
      <div className="mt-5">
        {data.results.length ? (
          <PosterGrid items={data.results.map(toCard)} />
        ) : (
          <p className="rounded-md border border-line bg-surface p-8 text-center text-muted">
            Bu filtrelerle sonuç yok.{" "}
            <Link href={`/kesfet?tur=${f.tur}`} className="text-fg underline">Filtreleri temizle</Link>
          </p>
        )}
      </div>

      {totalPages > 1 ? (
        <nav className="mt-10 flex items-center justify-center gap-3 text-sm">
          {f.sayfa > 1 ? (
            <Link
              href={href(f, { sayfa: f.sayfa - 1 })}
              prefetch={false}
              rel="nofollow"
              className="rounded-lg border border-line px-4 py-2 hover:border-fg/60"
            >
              ← Önceki
            </Link>
          ) : null}
          <span className="tabular-nums text-muted">
            {f.sayfa} / {totalPages}
          </span>
          {f.sayfa < totalPages ? (
            <Link
              href={href(f, { sayfa: f.sayfa + 1 })}
              prefetch={false}
              rel="nofollow"
              className="rounded-lg border border-line px-4 py-2 hover:border-fg/60"
            >
              Sonraki →
            </Link>
          ) : null}
        </nav>
      ) : null}
    </>
  );
}
