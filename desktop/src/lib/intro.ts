export interface SkipSegment {
  kind: "intro" | "recap" | "outro";
  start: number;
  end: number;
}

interface RawSegment {
  start_ms?: number;
  end_ms?: number;
}

interface IntroDbResponse {
  intro?: RawSegment[];
  recap?: RawSegment[];
  outro?: RawSegment[];
  credits?: RawSegment[];
}

export async function fetchSkipSegments(opts: {
  tmdbId: number;
  mediaType: "movie" | "tv";
  season?: number;
  episode?: number;
}): Promise<SkipSegment[]> {
  if (!opts.tmdbId) return [];
  const ctrl = new AbortController();
  const timer = globalThis.setTimeout(() => ctrl.abort(), 3000);
  try {
    const url = new URL("https://api.theintrodb.org/v1/media");
    url.searchParams.set("tmdb_id", String(opts.tmdbId));
    if (opts.mediaType === "tv") {
      url.searchParams.set("season", String(opts.season ?? 1));
      url.searchParams.set("episode", String(opts.episode ?? 1));
    }
    const res = await fetch(url.toString(), { signal: ctrl.signal });
    if (!res.ok) return [];
    const data = (await res.json()) as IntroDbResponse;
    const out: SkipSegment[] = [];
    const pushList = (arr: RawSegment[] | undefined, kind: SkipSegment["kind"]) => {
      if (!Array.isArray(arr)) return;
      for (const item of arr) {
        if (
          typeof item.start_ms === "number" &&
          typeof item.end_ms === "number" &&
          item.end_ms > item.start_ms
        ) {
          out.push({
            kind,
            start: item.start_ms / 1000,
            end: item.end_ms / 1000,
          });
        }
      }
    };
    pushList(data.recap, "recap");
    pushList(data.intro, "intro");
    pushList(data.outro, "outro");
    pushList(data.credits, "outro");
    return out;
  } catch {
    return [];
  } finally {
    globalThis.clearTimeout(timer);
  }
}
