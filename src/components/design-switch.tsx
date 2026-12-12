"use client";

import { setDesign, useDesign, type Design } from "@/lib/design";

const OPTIONS: { id: Design; label: string; hint: string }[] = [
  { id: "cinema", label: "Sinema", hint: "Tam ekran vitrin, yatay raflar" },
  { id: "classic", label: "Klasik", hint: "Eski altın tema, ızgara düzeni" },
];

/** Tasarım seçici: iki seçenekli düğme grubu. */
export function DesignSwitch({ className = "" }: { className?: string }) {
  const design = useDesign();
  return (
    <div
      role="radiogroup"
      aria-label="Arayüz tasarımı"
      className={`inline-flex items-center gap-1 rounded-md border border-line bg-surface p-1 text-xs ${className}`}
    >
      {OPTIONS.map((o) => {
        const active = design === o.id;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={active}
            title={o.hint}
            onClick={() => setDesign(o.id)}
            className={`rounded px-3 py-1.5 font-semibold transition ${
              active ? "bg-accent text-accent-ink" : "text-muted hover:bg-surface-2 hover:text-fg"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Üst menü için küçük düğme: tıklayınca diğer tasarıma geçer. */
export function DesignToggleButton({ className = "" }: { className?: string }) {
  const design = useDesign();
  const next: Design = design === "cinema" ? "classic" : "cinema";
  const label = `${next === "classic" ? "Klasik" : "Sinema"} tasarıma geç`;
  return (
    <button
      type="button"
      onClick={() => setDesign(next)}
      title={label}
      aria-label={label}
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md transition ${className}`}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="h-5 w-5">
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <path d="M3 9h18M9 21V9" />
      </svg>
    </button>
  );
}
