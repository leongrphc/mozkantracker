import { Check, Film, Play, Tv } from "lucide-react";
import { cardDataAttrs } from "@/lib/ios";
import { useAppDesign } from "@/lib/theme";
import { STATUS_LABEL, itemKey, useTracker } from "@/lib/tracker";
import { ClassicMediaCard } from "./classic/MediaCard";
import { PreviewActions } from "./PreviewActions";
import { TrailerPreview } from "./TrailerPreview";
import type { TmdbCard } from "@/lib/tmdb";

interface MediaCardProps {
  item: TmdbCard;
  onSelect: (item: TmdbCard) => void;
  onQuickPlay?: (item: TmdbCard) => void;
  subtitle?: string;
  progressRatio?: number;
  /** poster: dikey afiş (ızgaralar), landscape: 16:9 geniş kart (raflar) */
  variant?: "poster" | "landscape";
}

function kindLabel(item: TmdbCard) {
  return item.type === "tv" ? "Dizi" : "Film";
}

function Match({ rating }: { rating?: number }) {
  if (!rating) return null;
  return <span className="shrink-0 font-bold tabular-nums text-good">%{Math.round(rating * 10)} puan</span>;
}

function ProgressBar({ ratio }: { ratio?: number }) {
  if (ratio === undefined || ratio <= 0) return null;
  return (
    <div className="absolute inset-x-0 bottom-0 h-[3px] bg-white/25">
      <div
        className="h-full bg-accent"
        style={{ width: `${Math.min(100, Math.max(4, Math.round(ratio * 100)))}%` }}
      />
    </div>
  );
}

function QuickPlay({ item, onQuickPlay, className }: { item: TmdbCard; onQuickPlay?: (item: TmdbCard) => void; className: string }) {
  if (!onQuickPlay) return null;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onQuickPlay(item);
      }}
      className={`absolute z-10 flex h-9 w-9 items-center justify-center rounded-full bg-fg text-black opacity-0 shadow-lg transition hover:bg-fg/80 group-hover:opacity-100 ${className}`}
      title="Kaldığın yerden hemen oynat"
      aria-label={`${item.title} oynat`}
    >
      <Play className="h-4 w-4 fill-current" />
    </button>
  );
}

/** Tasarıma göre kart: Klasik'te orijinal kart, Sinema'da yeni kart. */
export function MediaCard(props: MediaCardProps) {
  const design = useAppDesign();
  if (design === "classic") {
    const { variant: _variant, ...rest } = props;
    void _variant;
    return <ClassicMediaCard {...rest} />;
  }
  return <CinemaMediaCard {...props} />;
}

function CinemaMediaCard({
  item,
  onSelect,
  onQuickPlay,
  subtitle,
  progressRatio,
  variant = "poster",
}: MediaCardProps) {
  const { list } = useTracker();
  const tracked = list[itemKey(item.type, item.id)];

  if (variant === "landscape") {
    const src = item.backdrop ?? item.poster;
    return (
      <div {...cardDataAttrs(item)} className="group relative">
        <button
          type="button"
          onClick={() => onSelect(item)}
          className="relative block aspect-video w-full overflow-hidden rounded-md bg-surface-2 text-left shadow-lg transition duration-300 group-hover:z-10 group-hover:scale-[1.06] group-hover:shadow-2xl group-hover:shadow-black/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-fg"
        >
          {src && (
            <img
              src={src}
              alt=""
              loading="lazy"
              className={`h-full w-full object-cover ${item.backdrop ? "" : "object-top"}`}
            />
          )}
          <TrailerPreview type={item.type} id={item.id} title={item.title} actions={<PreviewActions item={item} />} />
          <div className="pointer-events-none absolute inset-0 z-[2] bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
          {tracked && (
            <span className="absolute left-2 top-2 z-[2] inline-flex items-center gap-1 rounded-sm bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-fg">
              <Check className="h-3 w-3 text-good" /> {STATUS_LABEL[tracked.status]}
            </span>
          )}
          <div className="absolute inset-x-0 bottom-0 z-[2] p-3">
            <p className="media-card-title line-clamp-1 text-sm font-bold text-fg drop-shadow sm:text-base">
              {item.title}
            </p>
            <p className="mt-0.5 flex max-h-0 gap-x-2 overflow-hidden whitespace-nowrap text-xs text-fg/75 opacity-0 transition-all duration-300 group-hover:max-h-6 group-hover:opacity-100">
              <Match rating={item.rating} />
              <span className="min-w-0 truncate">{subtitle ?? item.year}</span>
              <span className="shrink-0">{kindLabel(item)}</span>
            </p>
          </div>
          <ProgressBar ratio={progressRatio} />
        </button>
        <QuickPlay item={item} onQuickPlay={onQuickPlay} className="right-3 top-3" />
      </div>
    );
  }

  return (
    <div {...cardDataAttrs(item)} className="group relative flex flex-col text-left">
      <button
        type="button"
        onClick={() => onSelect(item)}
        className="relative aspect-[2/3] w-full overflow-hidden rounded-md bg-surface-2 text-left shadow-lg ring-1 ring-white/5 transition duration-300 group-hover:z-10 group-hover:scale-[1.04] group-hover:shadow-black/80 group-hover:ring-white/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-fg"
      >
        {item.poster ? (
          <img src={item.poster} alt={item.title} loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-muted">
            {item.type === "tv" ? <Tv className="h-8 w-8" /> : <Film className="h-8 w-8" />}
            <span className="px-3 text-center text-xs font-semibold">{item.title}</span>
          </div>
        )}

        <TrailerPreview type={item.type} id={item.id} title={item.title} actions={<PreviewActions item={item} />} />

        {tracked && (
          <span className="absolute left-2 top-2 z-[2] inline-flex items-center gap-1 rounded-sm bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-fg">
            <Check className="h-3 w-3 text-good" /> {STATUS_LABEL[tracked.status]}
          </span>
        )}

        {tracked?.userRating !== undefined && tracked.userRating > 0 && (
          <span className="absolute right-2 top-2 z-[2] rounded-sm bg-black/80 px-1.5 py-0.5 text-[10px] font-bold text-good">
            {tracked.userRating}/10
          </span>
        )}

        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[2] translate-y-full bg-gradient-to-t from-black via-black/90 to-transparent p-3 pt-8 text-xs transition-transform duration-300 group-hover:translate-y-0">
          <p className="flex flex-wrap items-center gap-x-2 text-fg/80">
            <Match rating={item.rating} />
            <span className="rounded-sm border border-fg/40 px-1 text-[10px] uppercase leading-4">
              {kindLabel(item)}
            </span>
          </p>
        </div>

        <ProgressBar ratio={progressRatio} />
      </button>

      <QuickPlay item={item} onQuickPlay={onQuickPlay} className="right-2 top-2" />

      <button
        type="button"
        onClick={() => onSelect(item)}
        className="mt-2 px-0.5 text-left focus:outline-none"
      >
        <p className="media-card-title line-clamp-1 text-sm font-medium text-fg/90 transition group-hover:text-fg">
          {item.title}
        </p>
        <p className="mt-0.5 truncate text-xs text-muted">{subtitle ?? (item.year || "—")}</p>
      </button>
    </div>
  );
}

/** İlk 10 kartı: büyük sıra numarası + afiş. */
export function RankedCard({
  item,
  rank,
  onSelect,
}: {
  item: TmdbCard;
  rank: number;
  onSelect: (item: TmdbCard) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onSelect(item)}
      aria-label={`${rank}. ${item.title}`}
      className="group flex items-end text-left focus:outline-none"
    >
      <span aria-hidden="true" className="rank-number -mr-[0.12em] select-none text-[9rem] lg:text-[11rem]">
        {rank}
      </span>
      <span className="relative block aspect-[2/3] w-28 shrink-0 overflow-hidden rounded-md bg-surface-2 shadow-xl transition duration-300 group-hover:scale-[1.05] group-focus-visible:ring-2 group-focus-visible:ring-fg lg:w-36">
        {item.poster && <img src={item.poster} alt="" loading="lazy" className="h-full w-full object-cover" />}
      </span>
    </button>
  );
}
