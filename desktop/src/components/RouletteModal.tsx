import { Clock, Dices, ExternalLink, Film, Play, Sparkles, Star, Tv, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  availableRouletteGenres,
  filterRoulettePool,
  pickRandomItem,
  type RouletteFilter,
} from "@/lib/roulette";
import { cardFromTracked } from "@/lib/stats";
import type { TmdbCard } from "@/lib/tmdb";
import { itemKey, type TrackedItem, useTracker } from "@/lib/tracker";
import type { PlayRequest } from "./HlsPlayerModal";

interface RouletteModalProps {
  onClose: () => void;
  onSelectMedia: (card: TmdbCard) => void;
  onPlay?: (req: PlayRequest) => void;
}

export function RouletteModal({ onClose, onSelectMedia, onPlay }: RouletteModalProps) {
  const tracker = useTracker();
  const allItems = useMemo(() => Object.values(tracker.list), [tracker.list]);
  const genres = useMemo(() => availableRouletteGenres(allItems), [allItems]);

  const [filter, setFilter] = useState<RouletteFilter>({
    scope: "plan",
    mediaType: "all",
    genre: "",
    maxMinutes: null,
  });

  const pool = useMemo(() => filterRoulettePool(allItems, filter), [allItems, filter]);

  const [spinning, setSpinning] = useState(false);
  const [winner, setWinner] = useState<TrackedItem | null>(null);
  const [preview, setPreview] = useState<TrackedItem | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const spin = () => {
    if (!pool.length || spinning) return;
    if (timerRef.current) window.clearTimeout(timerRef.current);

    const lastKey = winner ? itemKey(winner.type, winner.id) : undefined;
    const chosen = pickRandomItem(pool, lastKey);
    if (!chosen) return;

    if (pool.length === 1) {
      setPreview(chosen);
      setWinner(chosen);
      return;
    }

    setSpinning(true);
    setWinner(null);
    let step = 0;
    const totalSteps = 14;

    const tick = () => {
      step += 1;
      if (step >= totalSteps) {
        setPreview(chosen);
        setWinner(chosen);
        setSpinning(false);
        return;
      }
      setPreview(pool[step % pool.length]);
      const delay = 45 + Math.round(step * step * 1.4);
      timerRef.current = window.setTimeout(tick, delay);
    };
    tick();
  };

  const shown = winner ?? preview;

  return (
    <div data-sheet
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div data-sheet-panel
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-md border border-line bg-bg p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-display text-3xl text-fg">
              <Dices className="h-6 w-6 text-accent" /> Ne İzlesem?
            </h2>
            <p className="mt-1 text-xs text-muted">
              Listendeki yapımları filtrele, kararsız kaldığında çark senin için seçsin.
            </p>
          </div>
          <button
            data-sheet-close
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted hover:bg-surface hover:text-fg"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Filtreler */}
        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <select
            value={filter.scope}
            onChange={(e) =>
              setFilter((f) => ({ ...f, scope: e.target.value as RouletteFilter["scope"] }))
            }
            className="rounded-md border border-line bg-surface px-2.5 py-2 text-xs text-fg focus:border-accent focus:outline-none"
          >
            <option value="plan">İzleyeceğim</option>
            <option value="unwatched">Bitirmediklerim</option>
            <option value="all">Tüm Listem</option>
          </select>

          <select
            value={filter.mediaType}
            onChange={(e) =>
              setFilter((f) => ({
                ...f,
                mediaType: e.target.value as RouletteFilter["mediaType"],
              }))
            }
            className="rounded-md border border-line bg-surface px-2.5 py-2 text-xs text-fg focus:border-accent focus:outline-none"
          >
            <option value="all">Film & Dizi</option>
            <option value="movie">Sadece Film</option>
            <option value="tv">Sadece Dizi</option>
          </select>

          <select
            value={filter.genre}
            onChange={(e) => setFilter((f) => ({ ...f, genre: e.target.value }))}
            className="rounded-md border border-line bg-surface px-2.5 py-2 text-xs text-fg focus:border-accent focus:outline-none"
          >
            <option value="">Tüm Türler</option>
            {genres.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>

          <select
            value={filter.maxMinutes ?? ""}
            onChange={(e) =>
              setFilter((f) => ({
                ...f,
                maxMinutes: e.target.value ? Number(e.target.value) : null,
              }))
            }
            className="rounded-md border border-line bg-surface px-2.5 py-2 text-xs text-fg focus:border-accent focus:outline-none"
          >
            <option value="">Süre Farketmez</option>
            <option value="90">≤ 90 dk</option>
            <option value="120">≤ 120 dk</option>
            <option value="150">≤ 150 dk</option>
          </select>
        </div>

        {/* Seçilen Önizleme Kartı */}
        <div
          className={`mt-5 rounded-md border p-4 transition ${
            winner
              ? "border-accent bg-accent/10"
              : "border-line bg-surface"
          }`}
        >
          {pool.length === 0 ? (
            <p className="py-10 text-center text-xs text-muted">
              Bu filtrelere uyan yapım bulunamadı. Filtreleri genişletmeyi deneyebilirsin.
            </p>
          ) : !shown ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <Sparkles className="h-8 w-8 text-accent/80" />
              <p className="mt-2 text-sm text-fg">
                Havuzda <span className="font-semibold text-accent">{pool.length}</span> aday var.
              </p>
              <p className="mt-1 text-xs text-muted">Başlamak için Çarkı Çevir’e bas.</p>
            </div>
          ) : (
            <div className="flex items-center gap-4">
              {shown.poster ? (
                <img
                  src={shown.poster}
                  alt={shown.title}
                  className="h-32 w-22 shrink-0 rounded-md border border-line object-cover shadow-lg"
                />
              ) : (
                <div className="flex h-32 w-22 shrink-0 items-center justify-center rounded-md border border-line bg-surface-2 text-muted">
                  {shown.type === "tv" ? <Tv className="h-7 w-7" /> : <Film className="h-7 w-7" />}
                </div>
              )}

              <div className="min-w-0 flex-1">
                {winner && (
                  <p className="font-mono text-[10px] uppercase tracking-wider text-accent">
                    Seçilen Yapım
                  </p>
                )}
                <h3 className="mt-0.5 truncate font-display text-2xl text-fg">{shown.title}</h3>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                  <span>{shown.type === "tv" ? "Dizi" : "Film"}</span>
                  {shown.year && <span>· {shown.year}</span>}
                  {shown.runtime && (
                    <span className="inline-flex items-center gap-1">
                      · <Clock className="h-3 w-3" /> {shown.runtime} dk
                    </span>
                  )}
                  {shown.rating && shown.rating > 0 && (
                    <span className="inline-flex items-center gap-1 text-accent">
                      · <Star className="h-3 w-3 fill-accent" /> {shown.rating.toFixed(1)}
                    </span>
                  )}
                </div>
                {shown.genres && shown.genres.length > 0 && (
                  <p className="mt-2 truncate text-[11px] text-muted">
                    {shown.genres.join(" · ")}
                  </p>
                )}
                {shown.note && (
                  <p className="mt-1.5 line-clamp-2 text-xs text-fg/80">{shown.note}</p>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted">{pool.length} uygun yapım</span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!pool.length || spinning}
              onClick={spin}
              className="inline-flex items-center gap-1.5 rounded-md bg-accent px-4 py-2 text-xs font-semibold text-accent-ink hover:brightness-110 disabled:opacity-50"
            >
              <Dices className={`h-4 w-4 ${spinning ? "animate-spin" : ""}`} />
              {spinning ? "Seçiliyor…" : winner ? "Tekrar Çevir" : "Çarkı Çevir"}
            </button>

            {winner && !spinning && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onSelectMedia(cardFromTracked(winner));
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-3.5 py-2 text-xs text-fg hover:border-accent"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> Detaya Git
                </button>
                {onPlay && (
                  <button
                    type="button"
                    onClick={() => {
                      const prog = tracker.progress[itemKey(winner.type, winner.id)];
                      onPlay({
                        title: winner.title,
                        originalTitle: winner.originalTitle,
                        tmdbId: winner.id,
                        mediaType: winner.type,
                        season: winner.type === "tv" ? (prog?.season ?? 1) : undefined,
                        episode: winner.type === "tv" ? (prog?.episode ?? 1) : undefined,
                        poster: winner.poster,
                        runtime: winner.runtime,
                        resumeAt: prog?.position,
                      });
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-accent/50 bg-accent/15 px-3.5 py-2 text-xs font-semibold text-accent hover:bg-accent hover:text-accent-ink"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" /> Hemen İzle
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
