"use client";

import { useState, type ChangeEvent } from "react";
import { PhotoError, shrinkPhoto, type PhotoKind } from "@/lib/photo";
import { primary } from "./ui";

/** Fotoğraf pencerelerinin ortak kaydetme durumu. */
export function usePhotoSave(save: (next: string | null) => Promise<void>, onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function apply(next: () => Promise<string | null>) {
    setBusy(true);
    setError(null);
    try {
      await save(await next());
      onDone();
    } catch (e) {
      setError(e instanceof PhotoError ? e.message : "Fotoğraf kaydedilemedi. Biraz sonra yeniden dene.");
      setBusy(false);
    }
  }
  return { busy, error, apply };
}

export type PhotoSave = ReturnType<typeof usePhotoSave>;

export function UploadButton({ kind, state: { busy, error, apply } }: { kind: PhotoKind; state: PhotoSave }) {
  function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void apply(() => shrinkPhoto(file, kind));
  }
  return (
    <>
      <label className={`${primary} mt-5 w-full cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-fg sm:w-auto ${busy ? "pointer-events-none opacity-60" : ""}`}>
        {busy ? "Kaydediliyor…" : "Fotoğraf yükle"}
        <input type="file" accept="image/*" disabled={busy} onChange={onFile} className="sr-only" />
      </label>
      {error && <p role="alert" className="mt-4 text-sm text-amber-400">{error}</p>}
    </>
  );
}

export function PhotoFooter({ removeLabel, state: { busy, apply }, onClose }: {
  /** Kaldırılacak fotoğraf yoksa null. */
  removeLabel: string | null;
  state: PhotoSave;
  onClose: () => void;
}) {
  return (
    <div className="mt-6 flex flex-wrap justify-between gap-2">
      <button type="button" className="min-h-11 text-sm text-muted hover:text-fg" onClick={onClose}>Vazgeç</button>
      {removeLabel && (
        <button type="button" disabled={busy} className="min-h-11 text-sm font-bold text-red-400 hover:text-red-300 disabled:opacity-60"
          onClick={() => void apply(async () => null)}>
          {removeLabel}
        </button>
      )}
    </div>
  );
}
