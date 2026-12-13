"use client";

import { useEffect, useRef, useState } from "react";
import {
  collections, deleteCollection, FAVORITES, itemKey, saveCollection,
  toggleCollection, useTracker, type Card,
} from "@/lib/tracker";

function Heart({ filled }: { filled: boolean }) {
  return (
    <svg className="size-5" viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"}
      stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 21 3.7 12.7C-1 7.7 5.1-.3 10.5 4.5L12 6l1.5-1.5C18.9-.3 25 7.7 20.3 12.7Z" />
    </svg>
  );
}

function CollectionDialog({ card, onClose }: { card?: Card; onClose: () => void }) {
  const tracker = useTracker();
  const groups = collections(tracker);
  const key = card && itemKey(card.type, card.id);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState<string>();
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  function edit(id?: string, value = "") {
    setEditing(id);
    setName(value);
    setError("");
    input.current?.focus();
  }

  return (
    <dialog ref={dialog} aria-label={card ? "Listeye ekle" : "Listeleri yönet"} onClose={onClose}
      className="fixed inset-0 m-auto max-h-[85dvh] w-[min(27rem,92vw)] overflow-y-auto overscroll-contain rounded-xl border border-line bg-surface p-5 text-fg shadow-xl backdrop:bg-black/75">
      <div className="flex items-start justify-between gap-4">
        <h2 className="min-w-0 break-words font-display text-2xl">{card?.title ?? "Özel listeler"}</h2>
        <button type="button" aria-label="Kapat" onClick={() => dialog.current?.close()}
          className="grid size-9 shrink-0 place-items-center rounded-full bg-surface-2">✕</button>
      </div>
      {card && key && !tracker.list[key] && (
        <p className="mt-1 text-sm text-muted">Bir liste seçersen bu yapım İzleyeceğim’e de eklenir.</p>
      )}
      <ul className="my-4 divide-y divide-line border-y border-line">
        {groups.map((group) => (
          <li key={group.id} className="flex items-center gap-2 py-2 text-sm">
            {card && key ? (
              <label className="flex min-h-10 min-w-0 flex-1 cursor-pointer items-center gap-3">
                <input type="checkbox" className="size-5 shrink-0 accent-accent"
                  checked={group.items.includes(key)}
                  onChange={() => toggleCollection(group.id, card)} />
                <span className="break-words [overflow-wrap:anywhere]">{group.name}</span>
              </label>
            ) : (
              <>
                <span className="flex-1 [overflow-wrap:anywhere]">{group.name}</span>
                {group.id !== FAVORITES && (
                  <>
                    <button type="button" onClick={() => edit(group.id, group.name)}
                      className="min-h-10 px-1 text-muted hover:text-fg">Adı değiştir</button>
                    <button type="button" className="min-h-10 px-1 text-red-400"
                      onClick={() => {
                        if (!window.confirm(`“${group.name}” silinsin mi? İçerikler ana listende kalacak.`)) return;
                        if (deleteCollection(group.id) && editing === group.id) edit();
                      }}>Sil</button>
                  </>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
      <form onSubmit={(event) => {
        event.preventDefault();
        try {
          saveCollection(name, editing, card);
          edit();
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : "Liste kaydedilemedi.");
        }
      }}>
        <label className="text-sm font-semibold">
          {editing ? "Liste adı" : "Yeni liste"}
          <input ref={input} value={name} onChange={(event) => setName(event.target.value)}
            placeholder="Hafta sonu filmleri" maxLength={60} required
            className="mt-2 h-11 w-full rounded-md border border-line bg-bg px-3 text-base font-normal" />
        </label>
        {error && <p role="alert" className="mt-2 text-sm text-red-400">{error}</p>}
        <div className="mt-4 flex items-center justify-end gap-4 text-sm">
          {editing && <button type="button" onClick={() => edit()}>Vazgeç</button>}
          <button type="submit" disabled={!name.trim()}
            className="min-h-11 rounded-md bg-fg px-4 font-semibold text-bg disabled:opacity-50">
            {editing ? "Kaydet" : card ? "Oluştur ve ekle" : "Liste oluştur"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export function CollectionActions({ card, compact = false }: { card?: Card; compact?: boolean }) {
  const tracker = useTracker();
  const [open, setOpen] = useState(false);
  const favorite = card && collections(tracker)[0].items.includes(itemKey(card.type, card.id));
  const label = card ? `${card.title} için liste seç` : "Listeleri yönet";
  const style = compact
    ? "grid size-9 place-items-center rounded-full bg-black/80 text-white shadow"
    : "flex min-h-10 items-center gap-2 rounded-md border border-line bg-surface px-3 text-sm hover:border-muted";
  return (
    <>
      {card && (
        <button type="button" className={style} onClick={() => toggleCollection(FAVORITES, card)}
          aria-label={`${card.title} favori`} aria-pressed={favorite}
          title={favorite ? "Favorilerden çıkar" : "Favorilere ekle"}>
          <span className={favorite ? "text-red-400 classic:text-accent" : ""}><Heart filled={!!favorite} /></span>
          {!compact && (favorite ? "Favorilerimde" : "Favorilere ekle")}
        </button>
      )}
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog"
        aria-label={label} title={label} className={style}>
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M3 5h15M3 11h10M3 17h6M17 12v9m-4.5-4.5h9" />
        </svg>
        {!compact && (card ? "Listeye ekle" : "Listeleri yönet")}
      </button>
      {open && <CollectionDialog card={card} onClose={() => setOpen(false)} />}
    </>
  );
}
