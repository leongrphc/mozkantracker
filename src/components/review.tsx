"use client";

import { useEffect, useRef, useState } from "react";
import { itemKey, saveReview, useTracker, type Card, type ListItem } from "@/lib/tracker";
import { todayInTurkey } from "../../shared/episodes";

function ReviewDialog({ card, entry, onClose }: {
  card: Card;
  entry?: ListItem;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [failed, setFailed] = useState(false);
  const [rating, setRating] = useState(entry?.userRating);
  const [date, setDate] = useState(entry?.watchedDate ?? "");
  const [note, setNote] = useState(entry?.note ?? "");
  const field = "mt-2 block min-h-11 w-full rounded-md border border-line bg-bg px-3 py-2 text-base text-fg";
  useEffect(() => { dialog.current?.showModal(); }, []);

  return (
    <dialog ref={dialog} aria-label="Puan ve not" onClose={onClose}
      className="fixed inset-0 m-auto max-h-[85dvh] w-[min(27rem,92vw)] overflow-y-auto overscroll-contain rounded-xl border border-line bg-surface p-5 text-fg shadow-xl backdrop:bg-black/75">
      <form className="space-y-5 text-sm" onSubmit={(event) => {
        event.preventDefault();
        const saved = saveReview(card, {
          userRating: rating,
          note,
          watchedDate: date || undefined,
        });
        if (saved) dialog.current?.close();
        else setFailed(true);
      }}>
        <h2 className="font-display text-2xl [overflow-wrap:anywhere]">{card.title}</h2>
        <fieldset>
          <legend className="mb-2 font-semibold">Puanım {rating && <span className="ml-1 text-muted">{rating} / 10</span>}</legend>
          <div className="grid grid-cols-5 gap-1.5">
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <button key={n} type="button" aria-pressed={rating === n}
                onClick={() => setRating(rating === n ? undefined : n)}
                className="h-11 rounded-md bg-surface-2 font-semibold tabular-nums hover:ring-1 hover:ring-fg aria-pressed:bg-accent aria-pressed:text-accent-ink">
                {n}
              </button>
            ))}
          </div>
          {rating != null && <button type="button" className="mt-2 text-xs text-muted underline" onClick={() => setRating(undefined)}>Puanı kaldır</button>}
        </fieldset>
        <label className="block">İzleme tarihi
          <input className={field} type="date" max={todayInTurkey()} value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="block">Kişisel notum
          <textarea className={field} rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Aklında kalan bir sahne…" />
        </label>
        {!entry && <p className="text-xs text-muted">Kaydettiğinde bu yapım İzleyeceğim’e eklenir.</p>}
        {failed && <p role="alert">Kaydedilemedi. Alanları ve tarayıcı depolamasını kontrol et.</p>}
        <div className="flex items-center justify-end gap-5">
          <button type="button" onClick={() => dialog.current?.close()}>Vazgeç</button>
          <button type="submit" disabled={!entry && !rating && !date && !note.trim()}
            className="min-h-11 rounded-md bg-fg px-5 font-semibold text-bg disabled:opacity-50">Kaydet</button>
        </div>
      </form>
    </dialog>
  );
}

export function ReviewButton({ card, compact = false }: { card: Card; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const entry = useTracker().list[itemKey(card.type, card.id)];
  return (
    <>
      <button type="button" aria-label={`${card.title} için puan ve not`} aria-haspopup="dialog"
        className={compact
          ? "mt-1 flex min-h-9 items-center gap-1.5 text-xs text-muted hover:text-fg"
          : "flex min-h-10 items-center gap-2 rounded-md border border-line bg-surface px-3 text-sm hover:border-muted"}
        onClick={() => setOpen(true)}>
        <svg aria-hidden="true" className="size-4" viewBox="0 0 24 24" fill={entry?.userRating ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
          <path d="m12 2 3.1 6.5L22 9.6l-5 5 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5-5 6.9-1.1Z" />
        </svg>
        {entry?.userRating ? `Puanım ${entry.userRating}/10` : "Puan ve not"}
        {entry?.note && <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />}
      </button>
      {open && <ReviewDialog card={card} entry={entry} onClose={() => setOpen(false)} />}
    </>
  );
}
