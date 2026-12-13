"use client";

import { useEffect, useState } from "react";
import { STORAGE_ERROR_EVENT } from "@/lib/tracker";

export function StorageNotice() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onError = () => setOpen(true);
    window.addEventListener(STORAGE_ERROR_EVENT, onError);
    return () => window.removeEventListener(STORAGE_ERROR_EVENT, onError);
  }, []);

  if (!open) return null;

  return (
    <div className="fixed inset-x-0 bottom-[calc(1rem+var(--nav-space,0px))] z-50 mx-auto max-w-md px-4">
      <div
        role="alert"
        className="flex items-start gap-3 rounded-md border border-line bg-surface p-4 text-sm shadow-lg"
      >
        <p className="flex-1 leading-relaxed">
          Tarayıcı depolaması dolu; değişiklikler kaydedilemiyor. Listeni dışa
          aktarıp yer açabilirsin.
        </p>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-md px-2 py-1 text-xs text-muted hover:text-fg"
        >
          Kapat
        </button>
      </div>
    </div>
  );
}
