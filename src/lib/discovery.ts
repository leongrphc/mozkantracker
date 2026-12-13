import type { DiscoverSort, MediaType } from "./tmdb";

export const languages = {
  tr: "Türkçe", en: "İngilizce", ko: "Korece", ja: "Japonca", es: "İspanyolca",
  fr: "Fransızca", de: "Almanca", it: "İtalyanca", hi: "Hintçe", zh: "Çince",
};

export interface Filters {
  tur: MediaType;
  platform?: number;
  kategori?: number;
  sirala: DiscoverSort;
  sayfa: number;
  baslangic?: number;
  bitis?: number;
  puan?: number;
  oy?: number;
  sure?: number;
  dil?: keyof typeof languages;
}

export type SearchParams = Record<string, string | string[] | undefined>;

export function parse(sp: SearchParams): Filters {
  function one(key: string) {
    const value = sp[key];
    return Array.isArray(value) ? value[0] : value;
  }
  function num(key: string, min = 1, max = Number.MAX_SAFE_INTEGER, step = 1) {
    const raw = one(key);
    if (!raw || !/^\d+(\.\d+)?$/.test(raw)) return;
    const n = Number(raw);
    return n >= min && n <= max && Number.isInteger(n / step) ? n : undefined;
  }
  const sort = one("sirala");
  const language = one("dil");
  const year = new Date().getFullYear();
  let start = num("baslangic", 1888, year);
  let end = num("bitis", 1888, year);
  if (start && end && start > end) [start, end] = [end, start];
  return {
    tur: one("tur") === "movie" ? "movie" : "tv",
    platform: num("platform"),
    kategori: num("kategori"),
    sirala: sort === "rating" || sort === "new" ? sort : "popular",
    sayfa: Math.min(num("sayfa") ?? 1, 500),
    baslangic: start,
    bitis: end,
    puan: num("puan", 1, 10, 0.5),
    oy: num("oy", 1, 1000000),
    sure: num("sure", 1, 600),
    dil: language && Object.hasOwn(languages, language) ? language as keyof typeof languages : undefined,
  };
}

export function href(f: Filters, patch: Partial<Filters>) {
  const next = { ...f, sayfa: 1, ...patch };
  const q = new URLSearchParams();
  for (const [name, value] of Object.entries(next)) {
    if (value !== undefined && value !== "popular" && !(name === "sayfa" && value === 1)) {
      q.set(name, String(value));
    }
  }
  return `/kesfet?${q}`;
}
