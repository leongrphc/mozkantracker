/* Klasik tasarım: master'daki orijinal bileşen (Ayarlar → Arayüz tasarımı → Klasik) */
import { Film, Play, Star, Tv } from "lucide-react";
import { cardDataAttrs } from "@/lib/ios";
import { STATUS_LABEL, itemKey, useTracker } from "@/lib/tracker";
import type { TmdbCard } from "@/lib/tmdb";
import { PreviewActions } from "../PreviewActions";
import { TrailerPreview } from "../TrailerPreview";

interface MediaCardProps {
  item: TmdbCard;
  onSelect: (item: TmdbCard) => void;
  onQuickPlay?: (item: TmdbCard) => void;
  subtitle?: string;
  progressRatio?: number;
}

export function ClassicMediaCard({
  item,
  onSelect,
  onQuickPlay,
  subtitle,
  progressRatio,
}: MediaCardProps) {
  const { list } = useTracker();
  const tracked = list[itemKey(item.type, item.id)];

  return (
    <div {...cardDataAttrs(item)} className="group relative flex flex-col text-left">
      <button
        type="button"
        onClick={() => onSelect(item)}
        className="relative aspect-[2/3] w-full overflow-hidden rounded-xl border border-line bg-surface text-left transition duration-200 group-hover:border-accent/60 group-hover:shadow-lg group-hover:shadow-black/50 focus:outline-none"
      >
        {item.poster ? (
          <img
            src={item.poster}
            alt={item.title}
            loading="lazy"
            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-muted">
            {item.type === "tv" ? <Tv className="h-8 w-8" /> : <Film className="h-8 w-8" />}
            <span className="px-3 text-center text-xs">{item.title}</span>
          </div>
        )}

        <TrailerPreview type={item.type} id={item.id} title={item.title} actions={<PreviewActions item={item} />} />

        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />

        {item.rating !== undefined && item.rating > 0 && (
          <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md bg-black/75 px-1.5 py-0.5 text-[11px] font-medium text-accent backdrop-blur-sm">
            <Star className="h-3 w-3 fill-accent text-accent" />
            {item.rating.toFixed(1)}
          </span>
        )}

        {tracked && (
          <span className="absolute right-2 top-2 rounded-md bg-accent px-1.5 py-0.5 text-[10px] font-semibold text-accent-ink">
            {STATUS_LABEL[tracked.status]}
          </span>
        )}

        <span className="absolute bottom-2.5 left-2 rounded bg-black/70 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-fg/90">
          {item.type === "tv" ? "Dizi" : "Film"}
        </span>

        {tracked?.userRating !== undefined && tracked.userRating > 0 && (
          <span className="absolute bottom-2.5 right-2 inline-flex items-center gap-0.5 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-semibold text-good">
            <Star className="h-2.5 w-2.5 fill-good text-good" />
            {tracked.userRating}/10
          </span>
        )}

        {progressRatio !== undefined && progressRatio > 0 && (
          <div className="absolute inset-x-0 bottom-0 h-1 bg-white/20">
            <div
              className="h-full bg-accent"
              style={{ width: `${Math.min(100, Math.max(4, Math.round(progressRatio * 100)))}%` }}
            />
          </div>
        )}
      </button>

      {onQuickPlay && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onQuickPlay(item);
          }}
          className="absolute bottom-14 right-2 flex h-9 w-9 items-center justify-center rounded-full bg-accent text-accent-ink opacity-0 shadow-lg transition group-hover:opacity-100 hover:scale-105"
          title="Kaldığın yerden hemen oynat"
        >
          <Play className="h-4 w-4 fill-current" />
        </button>
      )}

      <button
        type="button"
        onClick={() => onSelect(item)}
        className="mt-2 px-0.5 text-left focus:outline-none"
      >
        <p className="media-card-title line-clamp-1 text-sm font-medium text-fg transition group-hover:text-accent">
          {item.title}
        </p>
        <p className="mt-0.5 truncate text-xs text-muted">{subtitle ?? (item.year || "—")}</p>
      </button>
    </div>
  );
}
