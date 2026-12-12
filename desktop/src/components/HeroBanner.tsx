import { Info, Play } from "lucide-react";
import { useEffect, useState } from "react";
import type { TmdbCard } from "@/lib/tmdb";

interface HeroBannerProps {
  items: TmdbCard[];
  onSelect: (item: TmdbCard) => void;
  onPlay: (item: TmdbCard) => void;
}

/** Raflardaki w780 görselini vitrin için büyük boyuta çevirir. */
function largeBackdrop(url: string) {
  return url.replace("/w780/", "/w1280/");
}

/** Ana sayfanın tepesinde, gezinme çubuğunun altına uzanan tam genişlikte vitrin. */
export function HeroBanner({ items, onSelect, onPlay }: HeroBannerProps) {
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
    <section className="relative isolate -mt-16 flex min-h-[80vh] items-end overflow-hidden">
      {featured.map((f, i) => (
        <img
          key={`${f.type}:${f.id}`}
          src={largeBackdrop(f.backdrop!)}
          alt=""
          className={`absolute inset-0 -z-20 h-full w-full object-cover object-[center_20%] transition-opacity duration-1000 ${
            i === idx ? "opacity-100" : "opacity-0"
          }`}
        />
      ))}
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/85 via-black/35 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 -z-10 h-2/5 bg-gradient-to-t from-bg via-bg/60 to-transparent" />

      <div className="px-gutter w-full pb-[14vh]">
        <div key={`${current.type}:${current.id}`} className="max-w-xl animate-[fadeUp_.6s_ease-out] lg:max-w-2xl">
          <p className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.25em] text-fg/90 sm:text-sm">
            <span className="inline-block h-4 w-1 bg-accent" aria-hidden="true" />
            Öne çıkan {current.type === "tv" ? "dizi" : "film"}
          </p>
          <h1 className="text-5xl font-black leading-[0.95] tracking-tight text-fg drop-shadow-[0_2px_12px_rgba(0,0,0,0.6)] lg:text-7xl">
            {current.title}
          </h1>
          <p className="mt-4 flex flex-wrap items-center gap-x-3 text-sm font-medium text-fg/85">
            {current.rating ? (
              <span className="font-bold text-good">%{Math.round(current.rating * 10)} puan</span>
            ) : null}
            {current.year && <span>{current.year}</span>}
            <span className="rounded-sm border border-fg/50 px-1.5 text-xs leading-5">
              {current.type === "tv" ? "Dizi" : "Film"}
            </span>
          </p>
          <p className="mt-4 line-clamp-3 text-lg leading-snug text-fg/90 drop-shadow lg:text-xl">
            {current.overview}
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onPlay(current)}
              className="inline-flex items-center gap-2 rounded bg-fg px-7 py-2.5 text-lg font-bold text-black transition hover:bg-fg/75"
            >
              <Play className="h-6 w-6 fill-current" />
              Oynat
            </button>
            <button
              type="button"
              onClick={() => onSelect(current)}
              className="inline-flex items-center gap-2 rounded bg-[rgba(109,109,110,0.7)] px-7 py-2.5 text-lg font-bold text-fg transition hover:bg-[rgba(109,109,110,0.45)]"
            >
              <Info className="h-6 w-6" />
              Daha Fazla Bilgi
            </button>
          </div>
        </div>
      </div>

      {featured.length > 1 && (
        <div className="absolute bottom-[14vh] right-[var(--gutter)] flex items-center gap-1.5">
          {featured.map((f, i) => (
            <button
              key={`${f.type}:${f.id}`}
              type="button"
              onClick={() => setIdx(i)}
              aria-label={f.title}
              className={`h-1 rounded-full transition-all ${
                i === idx ? "w-7 bg-fg" : "w-3 bg-white/35 hover:bg-white/70"
              }`}
            />
          ))}
        </div>
      )}
    </section>
  );
}
