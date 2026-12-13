"use client";

import { useEffect, useRef, useState } from "react";
import { itemKey, saveViewing, useTracker, type Card } from "@/lib/tracker";
import { todayInTurkey } from "../../shared/episodes";
import { episodeLabel, logFor, type WatchEvent } from "../../shared/watch-events";

interface Target {
  card: Card;
  episode?: string;
}

export function WatchLogButton({ card, episode }: Target) {
  const [open, setOpen] = useState(false);
  const title = episode ? `${card.title} ${episodeLabel(episode)}` : card.title;
  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-label={`${title} izleme geçmişi`}
        className="min-h-9 rounded-md border border-line bg-surface px-2 py-1 text-xs hover:border-muted"
        onClick={() => setOpen(true)}>
        {episode ? "Tarihler" : "İzleme geçmişi"}
      </button>
      {open && <WatchLog card={card} episode={episode} title={title} close={() => setOpen(false)} />}
    </>
  );
}

function WatchLog({ card, episode, title, close }: Target & { title: string; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { list, watchEvents, watched } = useTracker();
  const key = itemKey(card.type, card.id);
  const [target, setTarget] = useState(episode);
  const primary = !target && list[key]?.watchedDate;
  const entries = logFor(watchEvents, key, target);
  const [edit, setEdit] = useState<WatchEvent>();
  const [failed, setFailed] = useState(false);
  const today = todayInTurkey();
  useEffect(() => { dialog.current?.showModal(); }, []);

  function save(date: string | null, id?: string) {
    const ok = saveViewing(card, target, date, id);
    setFailed(!ok);
    if (ok) setEdit(undefined);
  }

  return (
    <dialog ref={dialog} onClose={close} aria-label="İzleme geçmişi"
      className="fixed inset-0 m-auto max-h-[85dvh] w-[min(26rem,92vw)] overflow-y-auto rounded-xl border border-line bg-surface p-5 text-sm text-fg shadow-xl backdrop:bg-black/75">
      <div className="flex items-start justify-between gap-4">
        <h2 className="font-display text-2xl wrap-anywhere">{title}</h2>
        <button type="button" onClick={close} className="p-1 underline">Kapat</button>
      </div>
      {!episode && !!watched[key]?.length && (
        <label className="mt-4 block">Yapım veya bölüm
          <select value={target ?? ""} onChange={(e) => {
            setEdit(undefined);
            setTarget(e.target.value || undefined);
          }} className="mt-1 block min-h-11 w-full rounded-md border border-line bg-bg px-3">
            <option value="">Dizinin tamamı</option>
            {watched[key].map((ep) => <option key={ep} value={ep}>{episodeLabel(ep)}</option>)}
          </select>
        </label>
      )}
      {primary && <p className="mt-3 text-muted">Puan ve not bölümündeki izleme tarihin · {primary}</p>}
      <form key={edit?.id ?? target ?? "new"} className="my-5 space-y-3" onSubmit={(event) => {
        event.preventDefault();
        save(String(new FormData(event.currentTarget).get("date")), edit?.id);
      }}>
        <label className="block">İzleme tarihi
          <input required type="date" name="date" max={today} defaultValue={edit?.watchedDate ?? today}
            className="mt-2 block min-h-11 w-full min-w-0 rounded-md border border-line bg-bg px-3 text-base" />
        </label>
        <div className="flex flex-wrap items-center gap-4">
          <button type="submit" className="min-h-11 rounded-md bg-accent px-4 font-semibold text-accent-ink">
            {edit ? "Tarihi güncelle" : primary || entries.length ? "Tekrar izledim" : "İzleme ekle"}
          </button>
          {edit && <button type="button" onClick={() => setEdit(undefined)}>Vazgeç</button>}
        </div>
      </form>
      {failed && <p role="alert">Kayıt değiştirilemedi. Tarihi ve depolama alanını kontrol et.</p>}
      <p role="status" className="text-muted">{entries.length + Number(Boolean(primary))} tarihli izleme</p>
      <ul className="divide-y divide-line">
        {entries.map((entry) => (
          <li key={entry.id} className="flex flex-wrap items-center gap-3 py-3">
            <time dateTime={entry.watchedDate} className="mr-auto tabular-nums">{entry.watchedDate}</time>
            <button type="button" onClick={() => setEdit(entry)} className="underline">Düzenle</button>
            <button type="button" className="text-red-400" onClick={() => {
              if (window.confirm("Yalnızca bu izleme tarihi silinsin mi? İzlendi durumu korunacak.")) save(null, entry.id);
            }}>Sil</button>
          </li>
        ))}
      </ul>
    </dialog>
  );
}
