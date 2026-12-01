import { Loader2 } from "lucide-react";
import { useT } from "@/lib/i18n";
import { mediaGridClass, useCardDensity } from "@/lib/theme";
import {
  TMDB_GENRES,
  TURKEY_PLATFORMS,
  type TmdbCard,
  type TmdbMediaType,
} from "@/lib/tmdb";
import { MediaCard } from "./MediaCard";

interface DiscoverViewProps {
  tmdbReady: boolean;
  onOpenSettings: () => void;
  discType: TmdbMediaType;
  onChangeType: (type: TmdbMediaType) => void;
  discProvider: number | undefined;
  onChangeProvider: (id: number | undefined) => void;
  discGenre: number | undefined;
  onChangeGenre: (id: number | undefined) => void;
  discSort: string;
  onChangeSort: (sort: string) => void;
  discItems: TmdbCard[];
  discPage: number;
  loading: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  onSelectMedia: (card: TmdbCard) => void;
}

export function DiscoverView({
  tmdbReady,
  onOpenSettings,
  discType,
  onChangeType,
  discProvider,
  onChangeProvider,
  discGenre,
  onChangeGenre,
  discSort,
  onChangeSort,
  discItems,
  discPage,
  loading,
  loadingMore,
  onLoadMore,
  onSelectMedia,
}: DiscoverViewProps) {
  const t = useT();
  const density = useCardDensity();
  return (
    <div className="mx-auto max-w-6xl px-6 py-6">
      <h1 className="font-display text-4xl text-fg">{t.discoverTitle}</h1>
      {!tmdbReady ? (
        <div className="mt-6 rounded-2xl border border-line bg-surface p-6 text-sm text-muted">
          Keşfet ve Türkiye platform filtreleri için{" "}
          <button
            type="button"
            onClick={onOpenSettings}
            className="text-accent underline"
          >
            Ayarlar’dan TMDB anahtarınızı
          </button>{" "}
          ekleyin.
        </div>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <div className="flex rounded-xl border border-line bg-surface p-1">
              {(["movie", "tv"] as TmdbMediaType[]).map((typeOpt) => (
                <button
                  key={typeOpt}
                  type="button"
                  onClick={() => onChangeType(typeOpt)}
                  className={`rounded-lg px-3 py-1 text-xs font-medium ${
                    discType === typeOpt
                      ? "bg-accent text-accent-ink"
                      : "text-muted hover:text-fg"
                  }`}
                >
                  {typeOpt === "movie" ? t.movies : t.series}
                </button>
              ))}
            </div>

            <select
              value={discProvider ?? ""}
              onChange={(e) =>
                onChangeProvider(e.target.value ? Number(e.target.value) : undefined)
              }
              className="rounded-xl border border-line bg-surface px-3 py-2 text-xs text-fg"
            >
              <option value="">{t.allPlatforms}</option>
              {TURKEY_PLATFORMS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>

            <select
              value={discGenre ?? ""}
              onChange={(e) =>
                onChangeGenre(e.target.value ? Number(e.target.value) : undefined)
              }
              className="rounded-xl border border-line bg-surface px-3 py-2 text-xs text-fg"
            >
              <option value="">{t.allGenres}</option>
              {TMDB_GENRES.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>

            <select
              value={discSort}
              onChange={(e) => onChangeSort(e.target.value)}
              className="rounded-xl border border-line bg-surface px-3 py-2 text-xs text-fg"
            >
              <option value="popularity.desc">{t.sortPopular}</option>
              <option value="vote_average.desc">{t.sortTop}</option>
              <option value="newest">{t.sortNewest}</option>
            </select>
          </div>

          {loading ? (
            <div className="py-16 text-center">
              <Loader2 className="mx-auto h-7 w-7 animate-spin text-accent" />
            </div>
          ) : (
            <>
              <div className={`mt-6 ${mediaGridClass(density)}`}>
                {discItems.map((item) => (
                  <MediaCard
                    key={`${item.type}:${item.id}`}
                    item={item}
                    onSelect={onSelectMedia}
                  />
                ))}
              </div>
              {discItems.length > 0 && (
                <div className="mt-8 flex justify-center">
                  <button
                    type="button"
                    onClick={onLoadMore}
                    disabled={loadingMore}
                    className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-6 py-2.5 text-xs font-medium text-fg transition hover:border-accent disabled:opacity-60"
                  >
                    {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {t.loadMore} ({discPage + 1})
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
