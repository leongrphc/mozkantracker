import { Loader2, Play } from "lucide-react";
import type { ScraperMediaItem } from "@/lib/tauri-api";
import type { TmdbCard } from "@/lib/tmdb";
import type { PlayRequest } from "./HlsPlayerModal";
import { MediaCard } from "./MediaCard";

interface SearchResultsViewProps {
  query: string;
  searching: boolean;
  tmdbResults: TmdbCard[];
  scraperResults: ScraperMediaItem[];
  onSelectMedia: (card: TmdbCard) => void;
  onPlayScraper: (req: PlayRequest) => void;
}

export function SearchResultsView({
  query,
  searching,
  tmdbResults,
  scraperResults,
  onSelectMedia,
  onPlayScraper,
}: SearchResultsViewProps) {
  return (
    <div className="mx-auto max-w-6xl px-6 py-6">
      <h1 className="font-display text-3xl text-fg">“{query}” Arama Sonuçları</h1>

      {searching && tmdbResults.length === 0 && scraperResults.length === 0 ? (
        <div className="py-16 text-center">
          <Loader2 className="mx-auto h-7 w-7 animate-spin text-accent" />
        </div>
      ) : (
        <>
          {searching && (
            <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-muted">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" /> Diğer kaynaklar taranıyor…
            </p>
          )}

          {tmdbResults.length > 0 && (
            <section className="mt-6">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
                TMDB Katalogu
              </h2>
              <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4 md:grid-cols-6">
                {tmdbResults.map((item) => (
                  <MediaCard
                    key={`${item.type}:${item.id}`}
                    item={item}
                    onSelect={onSelectMedia}
                  />
                ))}
              </div>
            </section>
          )}

          {scraperResults.length > 0 && (
            <section className="mt-10">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
                Doğrudan İzlenebilir Yerel Kaynaklar ({scraperResults.length})
              </h2>
              <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4 md:grid-cols-6">
                {scraperResults.map((item) => (
                  <button
                    key={`${item.providerId}:${item.url}`}
                    type="button"
                    onClick={() =>
                      onPlayScraper({
                        title: item.title,
                        originalTitle: item.originalTitle ?? undefined,
                        mediaType: item.mediaType === "series" ? "tv" : "movie",
                        scraperItem: item,
                      })
                    }
                    className="group flex flex-col text-left"
                  >
                    <div className="relative aspect-[2/3] overflow-hidden rounded-xl border border-line bg-surface">
                      {item.poster && (
                        <img
                          src={item.poster}
                          alt={item.title}
                          className="h-full w-full object-cover transition group-hover:scale-105"
                        />
                      )}
                      <span className="absolute right-2 top-2 rounded bg-black/75 px-1.5 py-0.5 text-[10px] text-accent">
                        {item.providerName}
                      </span>
                      <span className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition group-hover:opacity-100">
                        <Play className="h-9 w-9 fill-accent text-accent" />
                      </span>
                    </div>
                    <p className="mt-2 line-clamp-1 text-sm font-medium text-fg group-hover:text-accent">
                      {item.title}
                    </p>
                    <p className="text-xs text-muted">{item.year || "Yerel Kaynak"}</p>
                  </button>
                ))}
              </div>
            </section>
          )}

          {!searching && tmdbResults.length === 0 && scraperResults.length === 0 && (
            <p className="mt-10 text-sm text-muted">Sonuç bulunamadı.</p>
          )}
        </>
      )}
    </div>
  );
}
