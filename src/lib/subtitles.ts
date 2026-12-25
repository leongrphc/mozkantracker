const WYZIE_SEARCH = "https://sub.wyzie.io/search";

export interface SubtitleRequest {
  tmdbId: number;
  type: "movie" | "tv";
  season?: number;
  episode?: number;
  lang?: string;
  /** Uygulamanın mutlak kökü (ör. https://watch.mozkan.com.tr). */
  origin?: string | null;
}

export interface WyzieCandidate {
  id: string;
  label: string;
  language: string;
  source: string;
  hearingImpaired: boolean;
  url: string;
}

const ALLOWED_SUB_HOSTS = ["wyzie.io", "wyzie.ru", "opensubtitles.org", "subdl.com", "strem.io"];

export function isAllowedSubtitleHost(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_SUB_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

/**
 * Oynatıcıya verilecek altyazı proxy adresi. Yalnızca WYZIE_KEY tanımlıysa
 * döner; aksi halde null olur ve mevcut kaynak davranışı değişmez.
 */
export function subtitleProxyUrl(req: SubtitleRequest): string | null {
  if (!process.env.WYZIE_KEY || !req.origin) return null;
  const url = new URL("/api/subtitle", req.origin);
  url.searchParams.set("tmdb", String(req.tmdbId));
  url.searchParams.set("type", req.type);
  if (req.type === "tv") {
    url.searchParams.set("s", String(req.season ?? 1));
    url.searchParams.set("e", String(req.episode ?? 1));
  }
  url.searchParams.set("lang", req.lang ?? "tr");
  return url.toString();
}

const LEGACY_ENCODINGS = ["windows-1254", "iso-8859-9", "windows-1252"];

/**
 * Altyazı dosyasını UTF-8'e çözer. Türkçe altyazılar sıklıkla CP1254 /
 * ISO-8859-9 geldiği için UTF-8 değilse sırayla bu kodlamalar denenir.
 */
export function decodeSubtitle(bytes: Uint8Array): string {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder("utf-8").decode(bytes.subarray(3));
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    /* UTF-8 değil: eski kodlamalara düş */
  }
  for (const encoding of LEGACY_ENCODINGS) {
    try {
      return new TextDecoder(encoding).decode(bytes);
    } catch {
      /* bu çalışma zamanında desteklenmiyor */
    }
  }
  return new TextDecoder("utf-8").decode(bytes);
}

/** SRT/ASS metnini tarayıcıların beklediği WebVTT biçimine çevirir. */
export function toVtt(input: string): string {
  const text = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (/^\s*WEBVTT\b/.test(text)) return text;
  const body = text.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2").trim();
  return `WEBVTT\n\n${body}\n`;
}

export async function fetchSubtitleUrlAsVtt(rawUrl: string): Promise<string | null> {
  if (!isAllowedSubtitleHost(rawUrl)) return null;
  const parsed = new URL(rawUrl);
  if (parsed.hostname.endsWith("wyzie.io") || parsed.hostname.endsWith("wyzie.ru")) {
    parsed.searchParams.set("to", "vtt");
  }
  const file = await fetch(parsed.toString(), { cache: "no-store" });
  if (!file.ok) return null;
  return toVtt(decodeSubtitle(new Uint8Array(await file.arrayBuffer())));
}

interface RawWyzieItem {
  id?: string | number;
  url?: string;
  display?: string;
  language?: string;
  source?: string;
  isHearingImpaired?: boolean;
}

export async function searchWyzieSubtitles(
  req: Required<Pick<SubtitleRequest, "tmdbId" | "type">> &
    Pick<SubtitleRequest, "season" | "episode" | "lang">,
  key: string,
): Promise<WyzieCandidate[]> {
  const params = new URLSearchParams({
    id: String(req.tmdbId),
    language: req.lang ?? "tr",
    format: "srt",
    key,
  });
  if (req.type === "tv") {
    params.set("season", String(req.season ?? 1));
    params.set("episode", String(req.episode ?? 1));
  }

  const res = await fetch(`${WYZIE_SEARCH}?${params}`, {
    headers: { "User-Agent": "mozkantracker/1.0" },
    cache: "no-store",
  });
  if (!res.ok) return [];

  const data = (await res.json()) as unknown;
  const rawList = (Array.isArray(data) ? data : [data]) as RawWyzieItem[];
  const out: WyzieCandidate[] = [];
  for (let i = 0; i < rawList.length && out.length < 12; i++) {
    const item = rawList[i];
    if (!item?.url || !isAllowedSubtitleHost(item.url)) continue;
    out.push({
      id: String(item.id ?? i),
      label: item.display || item.language || req.lang || "tr",
      language: item.language || req.lang || "tr",
      source: item.source || "wyzie",
      hearingImpaired: Boolean(item.isHearingImpaired),
      url: item.url,
    });
  }
  return out;
}

const OPEN_SUBTITLES = "https://opensubtitles-v3.strem.io/subtitles";
const OPEN_SUBTITLES_LANG: Record<string, string> = {
  tr: "tur",
  en: "eng",
  de: "ger",
  fr: "fre",
  es: "spa",
};

/**
 * WYZIE_KEY tanımlı değilken veya sonuç vermediğinde kullanılan, anahtar istemeyen
 * OpenSubtitles dizini. Yapımı IMDb kimliğiyle arar.
 */
export async function searchOpenSubtitles(req: {
  imdbId: string;
  type: "movie" | "tv";
  season?: number;
  episode?: number;
  lang: string;
}): Promise<WyzieCandidate[]> {
  const lang = OPEN_SUBTITLES_LANG[req.lang];
  if (!lang || !/^tt\d+$/.test(req.imdbId)) return [];
  const path =
    req.type === "tv"
      ? `series/${req.imdbId}:${req.season ?? 1}:${req.episode ?? 1}`
      : `movie/${req.imdbId}`;
  const res = await fetch(`${OPEN_SUBTITLES}/${path}.json`, {
    headers: { "User-Agent": "mozkantracker/1.0" },
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    subtitles?: {
      id?: string;
      url?: string;
      lang?: string;
      movieReleaseName?: string;
      subtitleFileName?: string;
      fpsMilli?: number;
    }[];
  };
  // Yayınlar neredeyse hep 23,976/24 kare; 25 karelik altyazılar gittikçe kayar, sona alınır.
  const drifts = (fps?: number) => Number(Boolean(fps && fps > 24_500 && fps < 25_500));
  return (data.subtitles ?? [])
    .filter((s) => s.lang === lang && s.url && isAllowedSubtitleHost(s.url))
    .sort((a, b) => drifts(a.fpsMilli) - drifts(b.fpsMilli))
    .slice(0, 12)
    .map((s, i) => ({
      id: String(s.id ?? i),
      label: s.movieReleaseName || s.subtitleFileName || req.lang,
      language: req.lang,
      source: "opensubtitles",
      hearingImpaired: false,
      url: s.url!,
    }));
}

export async function fetchWyzieSubtitle(
  req: Required<Pick<SubtitleRequest, "tmdbId" | "type">> &
    Pick<SubtitleRequest, "season" | "episode" | "lang">,
  key: string,
): Promise<string | null> {
  const params = new URLSearchParams({
    id: String(req.tmdbId),
    language: req.lang ?? "tr",
    format: "srt",
    best: "1",
    key,
  });
  if (req.type === "tv") {
    params.set("season", String(req.season ?? 1));
    params.set("episode", String(req.episode ?? 1));
  }

  const res = await fetch(`${WYZIE_SEARCH}?${params}`, {
    headers: { "User-Agent": "mozkantracker/1.0" },
    cache: "no-store",
  });
  if (!res.ok) return null;

  const data = (await res.json()) as unknown;
  const item = (Array.isArray(data) ? data[0] : data) as
    | { url?: string }
    | undefined;
  if (!item?.url) return null;

  return fetchSubtitleUrlAsVtt(item.url);
}
