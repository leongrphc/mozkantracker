"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";

export function Dialog({ title, onClose, wide = false, children }: {
  title: string;
  onClose: () => void;
  wide?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={titleId}
      onCancel={(e) => {
        // Dosya seçicinin "vazgeç"i de buraya kabarır; yalnızca pencerenin kendisi kapatır.
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className={`m-auto max-h-[calc(100svh-2rem)] overflow-y-auto rounded-lg bg-surface p-0 text-fg shadow-2xl ring-1 ring-white/10 backdrop:bg-black/75 ${
        wide ? "w-[min(44rem,calc(100vw-2rem))]" : "w-[min(28rem,calc(100vw-2rem))]"
      }`}>
      <div className="p-6">
        <h2 id={titleId} className="font-display text-2xl leading-tight">{title}</h2>
        {children}
      </div>
    </dialog>
  );
}
