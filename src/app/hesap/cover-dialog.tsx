"use client";

import Image from "next/image";
import { useState, type ChangeEvent } from "react";
import { CoverError, shrinkPhoto } from "@/lib/cover";
import type { ListItem } from "@/lib/tracker";
import { Dialog } from "./dialog";
import { primary } from "./ui";

export function CoverDialog({ cover, scenes, save, onClose }: {
  cover: string | null;
  /** Geniş görseli olan yapımlar, en son dokunulan önce. */
  scenes: ListItem[];
  save: (next: string | null) => Promise<void>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function apply(next: () => Promise<string | null>) {
    setBusy(true);
    setError(null);
    try {
      await save(await next());
      onClose();
    } catch (e) {
      setError(e instanceof CoverError ? e.message : "Kapak kaydedilemedi. Biraz sonra yeniden dene.");
      setBusy(false);
    }
  }

  function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void apply(() => shrinkPhoto(file));
  }

  return (
    <Dialog title="Kapak fotoğrafı" onClose={onClose} wide>
      <p className="mt-3 text-sm leading-relaxed text-muted">
        Yatay fotoğraflar en iyi sonucu verir. Kapağını yalnızca sen görürsün.
      </p>
      <label className={`${primary} mt-5 w-full cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-fg sm:w-auto ${busy ? "pointer-events-none opacity-60" : ""}`}>
        {busy ? "Kaydediliyor…" : "Fotoğraf yükle"}
        <input type="file" accept="image/*" disabled={busy} onChange={onFile} className="sr-only" />
      </label>
      {error && <p role="alert" className="mt-4 text-sm text-amber-400">{error}</p>}

      {scenes.length > 0 && (
        <>
          <h3 className="mt-8 font-bold">Ya da listenden bir sahne seç</h3>
          <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {scenes.map((item) => (
              <li key={`${item.type}-${item.id}`}>
                <button type="button" disabled={busy} aria-pressed={cover === item.backdrop}
                  aria-label={`${item.title} sahnesini kapak yap`}
                  onClick={() => void apply(async () => item.backdrop!)}
                  className="group relative block aspect-video w-full overflow-hidden rounded-md bg-surface-2 ring-fg transition aria-pressed:ring-2 disabled:opacity-60">
                  <Image src={item.backdrop!} alt="" fill sizes="220px" className="object-cover transition duration-300 group-hover:scale-105" />
                  <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/90 to-transparent px-2 pb-1.5 pt-6 text-left text-xs font-bold">
                    {item.title}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="mt-6 flex flex-wrap justify-between gap-2">
        <button type="button" className="min-h-11 text-sm text-muted hover:text-fg" onClick={onClose}>Vazgeç</button>
        {cover && (
          <button type="button" disabled={busy} className="min-h-11 text-sm font-bold text-red-400 hover:text-red-300 disabled:opacity-60"
            onClick={() => void apply(async () => null)}>
            Kapağı kaldır
          </button>
        )}
      </div>
    </Dialog>
  );
}
