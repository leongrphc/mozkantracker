export interface OnlineSubtitle {
  id: string;
  label: string;
  language: string;
  source: string;
  hearingImpaired: boolean;
  vttUrl: string;
}

const SUBTITLE_API_BASE = (
  import.meta.env.VITE_SUBTITLE_API_URL || "https://mozkantracker.vercel.app/api/subtitle"
).trim();

export async function searchOnlineSubtitles(opts: {
  tmdbId: number;
  mediaType: "movie" | "tv";
  season?: number;
  episode?: number;
  lang: string;
}): Promise<OnlineSubtitle[]> {
  if (!SUBTITLE_API_BASE || !opts.tmdbId || opts.lang === "off") return [];
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 6000);
  try {
    const url = new URL(SUBTITLE_API_BASE);
    url.searchParams.set("tmdb", String(opts.tmdbId));
    url.searchParams.set("type", opts.mediaType);
    url.searchParams.set("lang", opts.lang === "auto" ? "tr" : opts.lang);
    url.searchParams.set("mode", "list");
    if (opts.mediaType === "tv") {
      url.searchParams.set("s", String(opts.season ?? 1));
      url.searchParams.set("e", String(opts.episode ?? 1));
    }
    const res = await fetch(url.toString(), { signal: ctrl.signal });
    if (!res.ok) return [];
    const data = (await res.json()) as unknown;
    return Array.isArray(data) ? (data as OnlineSubtitle[]) : [];
  } catch {
    return [];
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchOnlineSubtitleVtt(vttUrl: string): Promise<string | null> {
  if (!vttUrl) return null;
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 6000);
  try {
    const res = await fetch(vttUrl, { signal: ctrl.signal });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}
