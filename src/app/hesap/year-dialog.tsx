"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import type { YearSummary } from "../../../shared/profile-insights";
import { drawYearCard } from "../../../shared/year-card";
import type { ListItem } from "@/lib/tracker";
import { Dialog } from "./dialog";
import { primary, secondary } from "./ui";

export function YearDialog({ summary, userName, onClose }: {
  summary: YearSummary<ListItem>;
  userName: string;
  onClose: () => void;
}) {
  const [card, setCard] = useState<{ file: File; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Pencere açıkken liste eşitlense de resim değişmesin: yalnızca açılışta çizilir.
  useEffect(() => {
    let url: string | undefined;
    let closed = false;
    drawYearCard(summary, userName).then(
      (blob) => {
        if (closed) return;
        url = URL.createObjectURL(blob);
        setCard({ file: new File([blob], `mozkantracker-${summary.year}.jpg`, { type: "image/jpeg" }), url });
      },
      () => { if (!closed) setError("Resim hazırlanamadı. Pencereyi kapatıp yeniden dene."); },
    );
    return () => {
      closed = true;
      if (url) URL.revokeObjectURL(url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const canShare = Boolean(card && navigator.canShare?.({ files: [card.file] }));
  async function share() {
    try {
      await navigator.share({ files: [card!.file] });
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError("Paylaşılamadı. Resmi indirip kendin paylaşabilirsin.");
    }
  }

  return (
    <Dialog title={`${summary.year} özetin`} onClose={onClose}>
      <div className="relative mx-auto mt-5 aspect-[9/16] w-full max-w-[min(16rem,48svh)] overflow-hidden rounded-md bg-surface-2">
        {card && <Image src={card.url} alt={`${summary.year} izleme özeti resmi`} fill unoptimized className="object-cover" />}
      </div>
      {error && <p role="alert" className="mt-4 text-sm text-amber-400">{error}</p>}
      <p className="mt-4 text-center text-xs text-muted">Resim bu cihazda hazırlandı. Sen paylaşmadıkça kimse görmez.</p>
      <div className="mt-4 grid gap-2">
        {canShare && <button type="button" className={primary} onClick={() => void share()}>Paylaş</button>}
        {card
          ? <a href={card.url} download={card.file.name} className={canShare ? secondary : primary}>Resmi indir</a>
          : <button type="button" disabled className={primary}>Hazırlanıyor…</button>}
        <button type="button" className="min-h-11 text-sm text-muted hover:text-fg" onClick={onClose}>Kapat</button>
      </div>
    </Dialog>
  );
}
