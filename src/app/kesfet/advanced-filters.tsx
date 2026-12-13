import Form from "next/form";
import Link from "next/link";
import { languages, type Filters } from "@/lib/discovery";

const field = "mt-1.5 block h-11 w-full min-w-0 rounded-md border border-line bg-surface px-3 text-base text-fg tabular-nums sm:text-sm";

export function AdvancedFilters({ filters: f, total }: { filters: Filters; total: number }) {
  const year = new Date().getFullYear();
  const summary = [
    f.baslangic || f.bitis ? `${f.baslangic ?? "…"}–${f.bitis ?? "…"}` : null,
    f.puan && `${f.puan}+ puan`,
    f.oy && `${f.oy.toLocaleString("tr-TR")}+ oy`,
    f.sure && `En çok ${f.sure} dk`,
    f.dil && languages[f.dil],
  ].filter(Boolean).join(" · ");
  return (
    <div className="relative mt-4 border-y border-line text-sm">
      <details className="group">
        <summary className="flex min-h-14 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 py-3 pr-24 [&::-webkit-details-marker]:hidden">
          <span className="flex items-center gap-2 font-semibold">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M2 7h5m6 0h9M2 17h10m6 0h4" />
              <circle cx="10" cy="7" r="3" /><circle cx="15" cy="17" r="3" />
            </svg>
            Ayrıntılı filtreler
            <svg className="transition-transform group-open:rotate-180" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
              <path d="m3 6 5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" />
            </svg>
          </span>
          {summary && <span className="text-xs text-muted">{summary}</span>}
        </summary>
        <Form action="/kesfet" prefetch={false} scroll={false} className="pb-5">
          <input type="hidden" name="tur" value={f.tur} />
          {f.platform && <input type="hidden" name="platform" value={f.platform} />}
          {f.kategori && <input type="hidden" name="kategori" value={f.kategori} />}
          <input type="hidden" name="sirala" value={f.sirala} />
          <div className="grid grid-cols-2 gap-3 text-xs text-muted sm:grid-cols-3 lg:grid-cols-6">
            <label>İlk yıl
              <input className={field} name="baslangic" type="number" inputMode="numeric"
                min={1888} max={year} defaultValue={f.baslangic} placeholder="1888" />
            </label>
            <label>Son yıl
              <input className={field} name="bitis" type="number" inputMode="numeric"
                min={1888} max={year} defaultValue={f.bitis} placeholder={String(year)} />
            </label>
            <label>En düşük puan
              <input className={field} name="puan" type="number" inputMode="decimal"
                min="1" max="10" step="0.5" defaultValue={f.puan} placeholder="1 – 10" />
            </label>
            <label>En az oy
              <input className={field} name="oy" type="number" inputMode="numeric"
                min="1" max="1000000" defaultValue={f.oy}
                placeholder={f.sirala === "rating" ? "300" : f.sirala === "new" ? "10" : "Sınırsız"} />
            </label>
            <label>En uzun {f.tur === "movie" ? "film" : "bölüm"} (dk)
              <input className={field} name="sure" type="number" inputMode="numeric"
                min="1" max="600" defaultValue={f.sure} placeholder="Sınırsız" />
            </label>
            <label>Orijinal dil
              <select className={field} name="dil" defaultValue={f.dil ?? ""}>
                <option value="">Tüm diller</option>
                {Object.entries(languages).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-end gap-5">
            <Link className="text-muted underline hover:text-fg" href={`/kesfet?tur=${f.tur}`} prefetch={false}>
              Tümünü temizle
            </Link>
            <button type="submit" className="rounded-md bg-accent px-5 py-3 font-semibold text-accent-ink">
              Filtreleri uygula
            </button>
          </div>
        </Form>
      </details>
      <span className="pointer-events-none absolute top-5 right-0 text-xs tabular-nums text-muted">
        {total.toLocaleString("tr-TR")} sonuç
      </span>
    </div>
  );
}
