import { useEffect, useState } from "react";
import { Loader2, SlidersHorizontal } from "lucide-react";
import { useT, useUiLang } from "@/lib/i18n";
import { mediaGridClass, useCardDensity } from "@/lib/theme";
import { discoverPage, TMDB_GENRES, TURKEY_PLATFORMS, type TmdbCard } from "@/lib/tmdb";
import { languages, parse, type Filters } from "../../../shared/discovery";
import { MediaCard } from "./MediaCard";

interface DiscoverViewProps {
  tmdbReady: boolean;
  onOpenSettings: () => void;
  filters: Filters;
  onChange: (filters: Filters) => void;
  onSelectMedia: (card: TmdbCard) => void;
}

const field = "min-w-0 rounded-md border border-line bg-surface px-3 py-2 text-xs text-fg";
const tvGenres = [
  { id: 10759, name: "Aksiyon ve Macera" }, { id: 10765, name: "Bilim Kurgu ve Fantastik" },
  ...TMDB_GENRES.filter(({ id }) => [35, 18, 16, 80, 99].includes(id)),
];

export function DiscoverView({ tmdbReady, onOpenSettings, filters: f, onChange, onSelectMedia }: DiscoverViewProps) {
  const t = useT();
  const en = useUiLang() === "en";
  const year = new Date().getFullYear();
  const summary = [
    (f.baslangic || f.bitis) && `${f.baslangic ?? "…"}–${f.bitis ?? "…"}`,
    f.puan && `★ ${f.puan}+`, f.oy && `${f.oy}+ ${en ? "votes" : "oy"}`,
    f.sure && `≤ ${f.sure} ${en ? "min" : "dk"}`, f.dil && languages[f.dil],
  ].filter(Boolean).join(" · ");
  return (
    <div className="px-gutter py-6">
      <h1 className="font-display text-4xl text-fg">{t.discoverTitle}</h1>
      {!tmdbReady ? (
        <button type="button" className="mt-6 text-accent underline" onClick={onOpenSettings}>
          {en ? "Add a TMDB key in Settings" : "Ayarlar’dan TMDB anahtarı ekle"}
        </button>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            {(["movie", "tv"] as const).map((type) => (
              <button key={type} type="button" aria-pressed={f.tur === type}
                onClick={() => onChange({ ...f, tur: type, kategori: undefined })}
                className="rounded-md px-3 py-2 text-xs font-medium text-muted aria-pressed:bg-accent aria-pressed:text-accent-ink">
                {type === "movie" ? t.movies : t.series}
              </button>
            ))}
            <select aria-label={t.allPlatforms} className={field} value={f.platform ?? ""}
              onChange={(e) => onChange({ ...f, platform: Number(e.target.value) || undefined })}>
              <option value="">{t.allPlatforms}</option>
              {TURKEY_PLATFORMS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <select aria-label={t.allGenres} className={field} value={f.kategori ?? ""}
              onChange={(e) => onChange({ ...f, kategori: Number(e.target.value) || undefined })}>
              <option value="">{t.allGenres}</option>
              {(f.tur === "movie" ? TMDB_GENRES : tvGenres).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
            <select aria-label={en ? "Sort" : "Sıralama"} className={field} value={f.sirala}
              onChange={(e) => onChange({ ...f, sirala: e.target.value as Filters["sirala"] })}>
              <option value="popular">{t.sortPopular}</option>
              <option value="rating">{t.sortTop}</option>
              <option value="new">{t.sortNewest}</option>
            </select>
          </div>
          <details className="mt-4 border-y border-line text-sm">
            <summary className="flex cursor-pointer flex-wrap items-center gap-3 py-4 font-semibold">
              <SlidersHorizontal size={16} /> {en ? "Advanced filters" : "Ayrıntılı filtreler"}
              <span className="text-xs font-normal text-muted">{summary}</span>
            </summary>
            <form key={summary} className="pb-4" onSubmit={(event) => {
              event.preventDefault();
              const input = new URLSearchParams();
              new FormData(event.currentTarget).forEach((value, key) => input.set(key, String(value)));
              onChange(parse({ ...Object.fromEntries(input), tur: f.tur, sirala: f.sirala,
                platform: f.platform?.toString(), kategori: f.kategori?.toString() }));
            }}>
              <div className="grid grid-cols-2 gap-3 text-xs text-muted sm:grid-cols-3 xl:grid-cols-6">
                {([
                  ["baslangic", en ? "From year" : "İlk yıl", 1888, year, 1],
                  ["bitis", en ? "To year" : "Son yıl", 1888, year, 1],
                  ["puan", en ? "Minimum rating" : "En düşük puan", 1, 10, 0.5],
                  ["oy", en ? "Minimum votes" : "En az oy", 1, 1000000, 1],
                  ["sure", en ? "Max runtime (min)" : f.tur === "movie" ? "En uzun film (dk)" : "En uzun bölüm (dk)", 1, 600, 1],
                ] as const).map(([name, label, min, max, step]) => (
                  <label key={name} className="grid gap-1">{label}
                    <input type="number" name={name} min={min} max={max} step={step} className={field}
                      defaultValue={f[name]} placeholder={name === "oy" && f.sirala !== "popular"
                        ? f.sirala === "rating" ? "300" : "10" : `${min} – ${max}`} />
                  </label>
                ))}
                <label className="grid gap-1">{en ? "Original language" : "Orijinal dil"}
                  <select name="dil" defaultValue={f.dil ?? ""} className={field}>
                    <option value="">{en ? "All languages" : "Tüm diller"}</option>
                    {Object.entries(languages).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
                  </select>
                </label>
              </div>
              <div className="mt-4 flex items-center justify-end gap-5">
                <button type="button" className="text-muted underline" onClick={(e) => {
                  e.currentTarget.form?.reset();
                  onChange({ tur: f.tur, sirala: "popular", sayfa: 1 });
                }}>{en ? "Clear all" : "Tümünü temizle"}</button>
                <button type="submit" className="rounded-md bg-accent px-5 py-2 font-semibold text-accent-ink">
                  {en ? "Apply filters" : "Filtreleri uygula"}
                </button>
              </div>
            </form>
          </details>
          <Results key={JSON.stringify(f)} filters={f} onSelectMedia={onSelectMedia} />
        </>
      )}
    </div>
  );
}

function Results({ filters, onSelectMedia }: Pick<DiscoverViewProps, "filters" | "onSelectMedia">) {
  const density = useCardDensity();
  const t = useT();
  const en = useUiLang() === "en";
  const [items, setItems] = useState<TmdbCard[]>([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    if (status !== "loading") return;
    let active = true;
    discoverPage({ ...filters, sayfa: page }).then((result) => {
      if (!active) return;
      setItems((prev) => [...new Map([...prev, ...result.items].map((item) => [item.id, item])).values()]);
      setPages(result.pages);
      setStatus("ready");
    }).catch(() => { if (active) setStatus("failed"); });
    return () => { active = false; };
  }, [filters, page, status]);

  return (
    <>
      <div className={`mt-6 ${mediaGridClass(density)}`}>
        {items.map((item) => <MediaCard key={item.id} item={item} onSelect={onSelectMedia} />)}
      </div>
      <div className="mt-8 flex justify-center text-sm text-muted" role="status">
        {status === "loading" ? <Loader2 className="h-6 w-6 animate-spin text-accent" />
          : status === "failed" ? (
            <button className={field} type="button" onClick={() => setStatus("loading")}>
              {en ? "Could not load results. Retry" : "Sonuçlar alınamadı. Tekrar dene"}
            </button>
          ) : !items.length ? (en ? "No results. Try fewer filters." : "Sonuç bulunamadı. Filtreleri azaltmayı dene.")
          : page < pages && (
            <button type="button" className={field} onClick={() => { setPage(page + 1); setStatus("loading"); }}>
              {t.loadMore} ({page + 1})
            </button>
          )}
      </div>
    </>
  );
}
