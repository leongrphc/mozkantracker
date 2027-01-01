import { Loader2, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { InsightItem, YearSummary } from "../../../shared/profile-insights";
import { drawYearCard } from "../../../shared/year-card";
import { isIOS, isTauriRuntime } from "@/lib/platform";
import { desktopApi } from "@/lib/tauri-api";

const toDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result as string);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

/** Yıl özetini paylaşılacak bir resme çevirir; resim cihazda çizilir. */
export function YearSummaryModal({ summary, userName, onClose }: {
  summary: YearSummary<InsightItem>;
  userName: string;
  onClose: () => void;
}) {
  const [card, setCard] = useState<{ file: File; url: string } | null>(null);
  const [message, setMessage] = useState<{ text: string; failed?: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const name = `mozkantracker-${summary.year}.jpg`;

  // Pencere açıkken liste eşitlense de resim değişmesin: yalnızca açılışta çizilir.
  useEffect(() => {
    let closed = false;
    drawYearCard(summary, userName)
      .then(async (blob) => ({ file: new File([blob], name, { type: "image/jpeg" }), url: await toDataUrl(blob) }))
      .then(
        (next) => { if (!closed) setCard(next); },
        () => { if (!closed) setMessage({ text: "Resim hazırlanamadı. Pencereyi kapatıp yeniden dene.", failed: true }); },
      );
    return () => { closed = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Uygulamanın genel Esc'i (geri git) pencere kapanırken tetiklenmesin
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const canShare = isIOS() && Boolean(card && navigator.canShare?.({ files: [card.file] }));

  const save = async () => {
    if (!card) return;
    setSaving(true);
    try {
      if (canShare) {
        await navigator.share({ files: [card.file] });
      } else if (isTauriRuntime()) {
        setMessage({ text: `Kaydedildi: ${await desktopApi.savePicture(name, card.url.split(",")[1])}` });
      } else {
        const a = document.createElement("a");
        a.href = card.url;
        a.download = name;
        a.click();
      }
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") setMessage({ text: "Resim kaydedilemedi. Yeniden dene.", failed: true });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div data-sheet onClick={onClose} className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div data-sheet-panel role="dialog" aria-modal="true" aria-labelledby="year-summary-title" onClick={(e) => e.stopPropagation()}
        className="max-h-full w-full max-w-sm overflow-y-auto rounded-md border border-line bg-bg p-6 shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <h2 id="year-summary-title" className="font-display text-2xl text-fg">{summary.year} özetin</h2>
          <button type="button" data-sheet-close autoFocus onClick={onClose} aria-label="Kapat" className="rounded-lg p-1.5 text-muted hover:bg-surface hover:text-fg">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mx-auto mt-4 flex aspect-[9/16] w-full max-w-[min(15rem,46vh)] items-center justify-center overflow-hidden rounded-md bg-surface-2">
          {card
            ? <img src={card.url} alt={`${summary.year} izleme özeti resmi`} className="h-full w-full object-cover" />
            : !message && <Loader2 className="h-6 w-6 animate-spin text-accent" />}
        </div>
        <p className="mt-4 text-center text-xs text-muted">Resim bu cihazda hazırlandı. Sen paylaşmadıkça kimse görmez.</p>
        <button type="button" disabled={!card || saving} onClick={() => void save()}
          className="mt-4 min-h-11 w-full rounded bg-fg px-5 text-sm font-bold text-black transition hover:bg-fg/80 disabled:opacity-60">
          {canShare ? "Paylaş" : "Resmi kaydet"}
        </button>
        {message && <p role="status" className={`mt-3 break-words text-center text-xs ${message.failed ? "text-danger" : "text-muted"}`}>{message.text}</p>}
      </div>
    </div>
  );
}
