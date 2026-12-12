/* Klasik tasarım: master'daki orijinal bileşen (Ayarlar → Arayüz tasarımı → Klasik) */
import { Info, Play, Star } from "lucide-react";
import { useEffect, useState } from "react";
import type { TmdbCard } from "@/lib/tmdb";

interface HeroBannerProps {
  items: TmdbCard[];
  onSelect: (item: TmdbCard) => void;
  onPlay: (item: TmdbCard) => void;
}

export function ClassicHeroBanner({ items, onSelect, onPlay }: HeroBannerProps) {
  const featured = items.filter((i) => i.backdrop && i.overview).slice(0, 5);
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    if (featured.length <= 1) return;
    const t = window.setInterval(() => {
      setIdx((i) => (i + 1) % featured.length);
    }, 9000);
    return () => window.clearInterval(t);
  }, [featured.length]);

  const current = featured[idx];
  if (!current) return null;

  return (
    <section className="relative overflow-hidden rounded-2xl border border-line bg-surface">
      <img
        src={current.backdrop!}
        alt={current.title}
        className="h-[340px] w-full object-cover opacity-55 transition-all duration-700"
      />
      <div className="absolute inset-0 bg-gradient-to-r from-bg via-bg/80 to-transparent" />
      <div className="absolute inset-0 bg-gradient-to-t from-bg via-transparent to-transparent" />

      <div className="absolute inset-0 flex flex-col justify-end p-7 sm:max-w-2xl">
        <div className="flex items-center gap-2 text-xs text-muted">
          <span className="rounded bg-accent/20 px-2 py-0.5 font-medium text-accent">
            Öne Çıkan {current.type === "tv" ? "Dizi" : "Film"}
          </span>
          {current.year && <span>{current.year}</span>}
          {current.rating ? (
            <span className="inline-flex items-center gap-1 font-medium text-accent">
              <Star className="h-3.5 w-3.5 fill-accent" />
              {current.rating.toFixed(1)}
            </span>
          ) : null}
        </div>

        <h1 className="mt-2 font-display text-4xl leading-tight text-fg sm:text-5xl">
          {current.title}
        </h1>
        <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-fg/80">
          {current.overview}
        </p>

        <div className="mt-5 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onPlay(current)}
            className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink transition hover:brightness-110"
          >
            <Play className="h-4 w-4 fill-current" />
            Şimdi İzle
          </button>
          <button
            type="button"
            onClick={() => onSelect(current)}
            className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface/80 px-4 py-2.5 text-sm font-medium text-fg backdrop-blur transition hover:border-accent/60"
          >
            <Info className="h-4 w-4" />
            Detaylar
          </button>
        </div>
      </div>

      {featured.length > 1 && (
        <div className="absolute bottom-4 right-5 flex items-center gap-1.5">
          {featured.map((f, i) => (
            <button
              key={`${f.type}:${f.id}`}
              type="button"
              onClick={() => setIdx(i)}
              aria-label={f.title}
              className={`h-1.5 rounded-full transition-all ${
                i === idx ? "w-6 bg-accent" : "w-1.5 bg-white/30 hover:bg-white/60"
              }`}
            />
          ))}
        </div>
      )}
    </section>
  );
}
