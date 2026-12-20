import { Suspense } from "react";
import { Billboard, BillboardSkeleton } from "@/components/billboard";
import { ClassicHome } from "@/components/classic/home";
import { Design } from "@/components/design";
import { ContinueWatching } from "@/components/continue-watching";
import { MediaRow } from "@/components/media-row";
import { ForYouRow, NewEpisodesRow } from "@/components/personal-rows";
import {
  CinemaPosterCard as PosterCard,
  LandscapeCard,
  RankedCard,
  type PosterCardData,
} from "@/components/poster-card";
import { SearchBox } from "@/components/search-box";
import { LiteModeBanner } from "@/components/setup-notice";
import {
  discover,
  getTrending,
  hasTmdbCredentials,
  img,
  titleOf,
  yearOf,
  type SearchItem,
} from "@/lib/tmdb";
import { toCard } from "@/lib/to-card";
import { tvmCard, tvmToday } from "@/lib/tvmaze";

export const revalidate = 900;

export default function Home() {
  return (
    <Design
      cinema={
        <Suspense fallback={<HomeSkeleton />}>
          <HomeContent />
        </Suspense>
      }
      classic={<ClassicHome />}
    />
  );
}

function HomeSkeleton() {
  return (
    <>
      <BillboardSkeleton />
      <div className="px-gutter relative z-10 -mt-24 space-y-10 pb-10">
        {[0, 1].map((r) => (
          <div key={r}>
            <div className="mb-3 h-6 w-48 animate-pulse rounded bg-surface-2" />
            <div className="flex gap-2 overflow-hidden">
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} className="aspect-video w-[42vw] shrink-0 animate-pulse rounded-md bg-surface-2 sm:w-[30vw] md:w-[23vw] xl:w-[18.5vw]" />
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function landscapeRow(items: PosterCardData[]) {
  return items.map((i) => <LandscapeCard key={`${i.type}-${i.id}`} item={i} />);
}

function pickFeatured(items: SearchItem[]) {
  return items.find((i) => i.backdrop_path && i.overview) ?? items[0];
}

async function HomeContent() {
  if (!hasTmdbCredentials()) return <LiteHome />;

  const [day, week, tv, movies, topTv] = await Promise.all([
    getTrending("day"),
    getTrending("week"),
    discover({ type: "tv", sort: "popular", page: 1 }),
    discover({ type: "movie", sort: "popular", page: 1 }),
    discover({ type: "tv", sort: "rating", page: 1 }),
  ]);
  const featured = pickFeatured(day);
  const top10 = day.slice(0, 10).map(toCard);

  return (
    <>
      {featured ? (
        <Billboard
          eyebrow="Bugün gündemde"
          item={{
            id: featured.id,
            type: featured.media_type === "tv" ? "tv" : "movie",
            title: titleOf(featured),
            overview: featured.overview,
            backdrop: img(featured.backdrop_path, "original"),
            year: yearOf(featured.release_date ?? featured.first_air_date),
            rating: featured.vote_average || undefined,
          }}
        />
      ) : null}

      {/* raflar vitrinin alt kısmına biner */}
      <div className="relative z-10 -mt-[6vw] space-y-2 sm:space-y-4">
        <NewEpisodesRow />
        <ContinueWatching />
        <ForYouRow />
        <MediaRow
          title="Bugün Türkiye'de İlk 10"
          itemClassName="w-auto"
        >
          {top10.map((i, n) => (
            <RankedCard key={`${i.type}-${i.id}`} item={i} rank={n + 1} />
          ))}
        </MediaRow>
        <MediaRow title="Bu hafta popüler" href="/kesfet">
          {landscapeRow(week.slice(0, 20).map(toCard))}
        </MediaRow>
        <MediaRow title="Popüler diziler" href="/kesfet?tur=tv">
          {landscapeRow(tv.results.map(toCard))}
        </MediaRow>
        <MediaRow
          title="Popüler filmler"
          href="/kesfet?tur=movie"
          itemClassName="w-[30vw] sm:w-[22vw] md:w-[16vw] xl:w-[13.5vw]"
        >
          {movies.results.map(toCard).map((i) => (
            <PosterCard key={`${i.type}-${i.id}`} item={i} />
          ))}
        </MediaRow>
        <MediaRow title="Eleştirmenlerin gözdesi diziler" href="/kesfet?tur=tv&sirala=rating">
          {landscapeRow(topTv.results.map(toCard))}
        </MediaRow>
      </div>
    </>
  );
}

/** TMDB anahtarı yokken: TVmaze ile bugünün yeni bölümleri. */
async function LiteHome() {
  const today = new Date().toISOString().slice(0, 10);
  const shows = await tvmToday(today);
  return (
    <>
      <section className="px-gutter py-14 sm:py-20">
        <h1 className="max-w-3xl text-4xl font-black leading-[0.95] tracking-tight sm:text-6xl">
          Ne izlesem, <span className="text-accent">nerede izlesem?</span>
        </h1>
        <p className="mt-4 max-w-xl text-lg text-fg/80">
          Bir dizi ya da film adı yaz. Hangi platformda olduğunu, fragmanını ve
          bölümlerini gör.
        </p>
        <div className="mt-8 max-w-2xl">
          <SearchBox />
        </div>
        <div className="mt-8 max-w-2xl">
          <LiteModeBanner />
        </div>
      </section>
      <ContinueWatching />
      <MediaRow
        title="Bugün yeni bölümü çıkanlar"
        itemClassName="w-[30vw] sm:w-[22vw] md:w-[16vw] xl:w-[13.5vw]"
      >
        {shows.slice(0, 24).map(tvmCard).map((i) => (
          <PosterCard key={`${i.type}-${i.id}`} item={i} />
        ))}
      </MediaRow>
    </>
  );
}
