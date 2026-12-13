export type DiscoverSort = "popular" | "rating" | "new";

const SORT_BY: Record<DiscoverSort, { movie: string; tv: string }> = {
  popular: { movie: "popularity.desc", tv: "popularity.desc" },
  rating: { movie: "vote_average.desc", tv: "vote_average.desc" },
  new: { movie: "primary_release_date.desc", tv: "first_air_date.desc" },
};

export const languages = {
  tr: "Türkçe", en: "İngilizce", ko: "Korece", ja: "Japonca", es: "İspanyolca",
  fr: "Fransızca", de: "Almanca", it: "İtalyanca", hi: "Hintçe", zh: "Çince",
};

export interface Filters {
  tur: "movie" | "tv";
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

export type DiscoverOptions = {
  type: "movie" | "tv";
  provider?: number;
  genre?: number;
  startYear?: number;
  endYear?: number;
  minRating?: number;
  minVotes?: number;
  maxMinutes?: number;
  language?: string;
  sort: DiscoverSort;
  page: number;
};

export function discoverOptions(f: Filters): DiscoverOptions {
  return {
    type: f.tur, provider: f.platform, genre: f.kategori,
    startYear: f.baslangic, endYear: f.bitis, minRating: f.puan, minVotes: f.oy,
    maxMinutes: f.sure, language: f.dil, sort: f.sirala, page: f.sayfa,
  };
}

export function discoverParams(opts: DiscoverOptions) {
  const today = new Date().toISOString().slice(0, 10);
  const dateField = opts.type === "movie" ? "primary_release_date" : "first_air_date";
  const endDate = opts.endYear ? `${opts.endYear}-12-31` : undefined;
  return {
    watch_region: "TR",
    with_watch_providers: opts.provider,
    with_watch_monetization_types: opts.provider ? "flatrate|free|ads" : undefined,
    with_genres: opts.genre,
    sort_by: SORT_BY[opts.sort][opts.type],
    "vote_count.gte": opts.minVotes ?? (opts.sort === "rating" ? 300 : opts.sort === "new" ? 10 : undefined),
    "vote_average.gte": opts.minRating,
    "with_runtime.lte": opts.maxMinutes,
    with_original_language: opts.language,
    [`${dateField}.gte`]: opts.startYear ? `${opts.startYear}-01-01` : undefined,
    [`${dateField}.lte`]: opts.sort === "new" && (!endDate || endDate > today) ? today : endDate,
    include_adult: "false",
    page: opts.page,
  };
}
