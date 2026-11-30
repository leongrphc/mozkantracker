import { Film, Star, Tv } from "lucide-react";
import { STATUS_LABEL, itemKey, useTracker } from "@/lib/tracker";
import type { TmdbCard } from "@/lib/tmdb";

interface MediaCardProps {
  item: TmdbCard;
  onSelect: (item: TmdbCard) => void;
  subtitle?: string;
}

export function MediaCard({ item, onSelect, subtitle }: MediaCardProps) {
  const { list } = useTracker();
  const tracked = list[itemKey(item.type, item.id)];

  return (
    <button
      type="button"
      onClick={() => onSelect(item)}
      className="group flex flex-col text-left focus:outline-none"
    >
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl border border-line bg-surface transition duration-200 group-hover:border-accent/60 group-hover:shadow-lg group-hover:shadow-black/50">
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

        <span className="absolute bottom-2 left-2 rounded bg-black/70 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-fg/90">
          {item.type === "tv" ? "Dizi" : "Film"}
        </span>
      </div>

      <div className="mt-2 px-0.5">
        <p className="line-clamp-1 text-sm font-medium text-fg transition group-hover:text-accent">
          {item.title}
        </p>
        <p className="mt-0.5 text-xs text-muted">
          {subtitle ?? (item.year || "—")}
        </p>
      </div>
    </button>
  );
}
