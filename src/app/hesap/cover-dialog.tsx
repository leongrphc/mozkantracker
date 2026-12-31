"use client";

import Image from "next/image";
import type { ListItem } from "@/lib/tracker";
import { Dialog } from "./dialog";
import { PhotoFooter, UploadButton, usePhotoSave } from "./photo-picker";

export function CoverDialog({ cover, scenes, save, onClose }: {
  cover: string | null;
  /** Geniş görseli olan yapımlar, en son dokunulan önce. */
  scenes: ListItem[];
  save: (next: string | null) => Promise<void>;
  onClose: () => void;
}) {
  const state = usePhotoSave(save, onClose);
  const { busy, apply } = state;

  return (
    <Dialog title="Kapak fotoğrafı" onClose={onClose} wide>
      <p className="mt-3 text-sm leading-relaxed text-muted">
        Yatay fotoğraflar en iyi sonucu verir. Kapağını yalnızca sen görürsün.
      </p>
      <UploadButton kind="cover" state={state} />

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

      <PhotoFooter removeLabel={cover ? "Kapağı kaldır" : null} state={state} onClose={onClose} />
    </Dialog>
  );
}
