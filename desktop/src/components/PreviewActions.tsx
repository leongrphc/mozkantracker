import { Check, Eye, Play, Plus } from "lucide-react";
import { playFromPreview } from "@/lib/preview-play";
import type { TmdbCard } from "@/lib/tmdb";
import { itemKey, removeTrackedItem, setItemStatus, useTracker } from "@/lib/tracker";

const round =
  "flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 bg-black/40 text-fg transition focus-visible:outline-2 focus-visible:outline-offset-2";

/**
 * Fragman önizlemesinin altındaki düğmeler: detaya girmeden oynat, listeye ekle,
 * filmi izledim say (web'deki src/components/preview-actions.tsx ile aynı).
 * Dizinin tamamını tek tıkla izlendi saymak çok iddialı olduğundan dizilerde
 * "İzledim" yok; bölümler detaydan işaretlenir.
 */
export function PreviewActions({ item }: { item: TmdbCard }) {
  const { list, progress } = useTracker();
  const key = itemKey(item.type, item.id);
  const tracked = list[key];
  const started = Boolean(progress[key]);
  const done = tracked?.status === "done";
  const card = { id: item.id, type: item.type, title: item.title, year: item.year, poster: item.poster, backdrop: item.backdrop, rating: item.rating };

  return (
    <>
      <button
        type="button"
        onClick={() => playFromPreview(item)}
        className="flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-fg pl-3 pr-4 text-sm font-bold text-black transition hover:bg-fg/80 focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <Play className="h-4 w-4 fill-current" aria-hidden />
        {started ? "Devam et" : "Oynat"}
      </button>
      <button
        type="button"
        onClick={() => (tracked ? removeTrackedItem(item.type, item.id) : setItemStatus(card, "plan"))}
        aria-label={tracked ? `${item.title}: listemden çıkar` : `${item.title}: listeme ekle`}
        title={tracked ? "Listemden çıkar" : "Listeme ekle"}
        className={`${round} ${tracked ? "border-fg" : "border-white/50 hover:border-fg"}`}
      >
        {tracked ? <Check className="h-4 w-4" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />}
      </button>
      {item.type === "movie" && (
        <button
          type="button"
          disabled={done}
          onClick={() => setItemStatus(card, "done")}
          aria-label={done ? `${item.title}: izlendi` : `${item.title}: izledim olarak işaretle`}
          title={done ? "İzlendi" : "İzledim"}
          className={`${round} ${done ? "border-accent text-accent" : "border-white/50 hover:border-fg"}`}
        >
          <Eye className="h-4 w-4" aria-hidden />
        </button>
      )}
    </>
  );
}
