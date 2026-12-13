import { useRef, useState } from "react";
import { itemKey, saveViewing, useTracker, type TrackedItem } from "@/lib/tracker";
import { todayInTurkey } from "../../../shared/episodes";
import { episodeLabel, logFor } from "../../../shared/watch-events";

export function ViewingDates({ card, episode }: {
  card: Omit<TrackedItem, "status" | "addedAt" | "updatedAt">;
  episode?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { list, watchEvents } = useTracker();
  const key = itemKey(card.type, card.id);
  const primary = !episode && list[key]?.watchedDate;
  const entries = logFor(watchEvents, key, episode);
  const [error, setError] = useState(false);
  const title = episode ? `${card.title} · ${episodeLabel(episode)}` : card.title;
  const today = todayInTurkey();
  function save(date: string | null, id?: string) {
    setError(!saveViewing(card, episode, date, id));
  }
  return (
    <>
      <button type="button" className="shrink-0 rounded-md border border-line bg-surface-2 px-2 py-1 text-xs text-fg hover:border-accent"
        aria-label={`${title} izleme geçmişi`} onClick={() => ref.current?.showModal()}>
        {episode ? "Tarihler" : "İzleme geçmişi"} ({entries.length + Number(Boolean(primary))})
      </button>
      <dialog ref={ref} aria-label="İzleme geçmişi" onKeyDown={(e) => e.stopPropagation()}
        className="fixed inset-0 m-auto max-h-[80vh] w-96 overflow-auto rounded-lg border border-line bg-surface p-5 text-sm text-fg shadow-xl backdrop:bg-black/75">
        <div className="flex justify-between gap-3">
          <h2 className="font-display text-xl">{title}</h2>
          <button type="button" className="underline" onClick={() => ref.current?.close()}>Kapat</button>
        </div>
        {primary && <p className="mt-3 text-xs text-muted">Değerlendirmedeki izleme tarihi · {primary}</p>}
        {error && <p role="alert">İzleme kaydedilemedi. Tarihi ve depolama alanını kontrol et.</p>}
        {[undefined, ...entries].map((entry) => (
          <form key={entry?.id ?? "new"} className="mt-4 flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              save(String(new FormData(e.currentTarget).get("date")), entry?.id);
            }}>
            <input name="date" aria-label="İzleme tarihi" type="date" required max={today}
              defaultValue={entry?.watchedDate ?? today} className="rounded-md border border-line bg-surface-2 px-2 py-2" />
            <button type="submit" className="rounded-md bg-accent px-3 py-2 text-xs font-medium text-accent-ink">
              {entry ? "Güncelle" : primary || entries.length ? "Tekrar izledim" : "İzleme ekle"}
            </button>
            {entry && <button type="button" onClick={() => {
              if (window.confirm("Yalnızca bu izleme tarihi silinsin mi? İzlendi durumu korunacak.")) save(null, entry.id);
            }}>Sil</button>}
          </form>
        ))}
      </dialog>
    </>
  );
}
