import { BookmarkPlus, CheckCircle2, Heart, Info, Share, Trash2 } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useState } from "react";
import type { CardRef } from "@/lib/ios";
import {
  FAVORITES_LIST_ID,
  itemKey,
  removeTrackedItem,
  setItemStatus,
  toggleInCustomList,
  useTracker,
} from "@/lib/tracker";

interface Props {
  card: CardRef;
  onClose: () => void;
  onOpen: (card: CardRef) => void;
}

/** TMDB sayfası: paylaşılan bağlantı uygulama yüklü olmayan biri için de açılır. */
export function tmdbShareUrl(card: Pick<CardRef, "type" | "id">): string {
  return `https://www.themoviedb.org/${card.type}/${card.id}`;
}

/** iPhone'da karta uzun basınca açılan işlem paneli (bağlam menüsü). */
export function IosCardActions({ card, onClose, onOpen }: Props) {
  const tracker = useTracker();
  const key = itemKey(card.type, card.id);
  const tracked = tracker.list[key];
  const favorite =
    tracker.customLists.find((l) => l.id === FAVORITES_LIST_ID)?.items.includes(key) ?? false;
  const [shareFailed, setShareFailed] = useState(false);
  const item = { id: card.id, type: card.type, title: card.title, poster: card.poster, year: card.year };

  const run = (fn: () => void) => () => {
    fn();
    onClose();
  };

  const share = async () => {
    const url = tmdbShareUrl(card);
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ title: card.title, url });
        onClose();
        return;
      }
      await navigator.clipboard.writeText(url);
      onClose();
    } catch (e) {
      // Kullanıcı paylaşımı kapattıysa (AbortError) panel açık kalsın.
      if (!(e instanceof DOMException && e.name === "AbortError")) setShareFailed(true);
    }
  };

  const actions: { label: string; icon: LucideIcon; onClick: () => void; danger?: boolean }[] = [
    { label: "Ayrıntıları Aç", icon: Info, onClick: run(() => onOpen(card)) },
    tracked
      ? { label: "Listeden Çıkar", icon: Trash2, onClick: run(() => removeTrackedItem(card.type, card.id)), danger: true }
      : { label: "İzleyeceklerime Ekle", icon: BookmarkPlus, onClick: run(() => setItemStatus(item, "plan")) },
    ...(tracked?.status === "done"
      ? []
      : [{ label: "İzledim", icon: CheckCircle2, onClick: run(() => setItemStatus(item, "done")) }]),
    {
      label: favorite ? "Favorilerden Çıkar" : "Favorilere Ekle",
      icon: Heart,
      onClick: run(() => toggleInCustomList(FAVORITES_LIST_ID, item)),
    },
    { label: shareFailed ? "Paylaşılamadı" : "Paylaş", icon: Share, onClick: () => void share() },
  ];

  return (
    <div
      data-sheet
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-end bg-black/60"
    >
      <div data-sheet-panel className="w-full rounded-t-2xl border-t border-white/10 bg-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-white/25" />
        <div className="mb-3 flex items-center gap-3">
          {card.poster && <img src={card.poster} alt="" className="h-16 w-11 rounded object-cover" />}
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold text-fg">{card.title}</p>
            <p className="text-xs text-muted">
              {card.type === "tv" ? "Dizi" : "Film"}
              {card.year ? ` · ${card.year}` : ""}
            </p>
          </div>
        </div>
        <ul className="divide-y divide-white/5 overflow-hidden rounded-xl bg-white/5">
          {actions.map(({ label, icon: Icon, onClick, danger }) => (
            <li key={label}>
              <button
                type="button"
                onClick={onClick}
                className={`flex w-full items-center gap-3 px-4 py-3.5 text-left text-[15px] ${danger ? "text-danger" : "text-fg"}`}
              >
                <Icon className="h-5 w-5" />
                {label}
              </button>
            </li>
          ))}
        </ul>
        <button type="button" data-sheet-close onClick={onClose} className="sr-only">
          Kapat
        </button>
      </div>
    </div>
  );
}
