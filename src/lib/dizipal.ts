import type { PlayerSource } from "./player";

export const DIZIPAL_ORIGIN = "https://dizipalorjinal37.com";
const PLAYER_ORIGIN = "https://videoplays.cfd";
const STORAGE_SUFFIX = ".storagedomain.cfd";
const API = `${DIZIPAL_ORIGIN}/api/v1`;
const CACHE_SECONDS = 3600;
const DEADLINE_MS = 3000;
const TOKEN_TIMEOUT_MS = 2500;
/** Token 1 saat geçerli; kısa süre önbellekleyip her sayfa açılışında yeniden istemeyi önler. */
const TOKEN_CACHE_SECONDS = 300;
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export interface DizipalRequest {
  type: "movie" | "tv";
  title: string;
  originalTitle?: string;
  year?: string;
  season?: number;
  episode?: number;
}

export interface DizipalSearchItem {
  id?: number;
  title?: string;
  slug?: string;
  year?: number | null;
  type?: string;
}

interface Payload<T> {
  data?: T;
}

export interface DizipalVideoSource {
  embed_url?: string;
  is_active?: boolean;
  sort_order?: number;
}

interface MediaDetail {
  slug?: string;
  video_sources?: DizipalVideoSource[];
}

interface TokenPayload {
  playlist_url?: string;
  token?: string;
  expires_in?: number;
}

const ASCII: Record<string, string> = {
  ç: "c",
  ğ: "g",
  ı: "i",
  ö: "o",
  ş: "s",
  ü: "u",
  â: "a",
  î: "i",
  û: "u",
};

/** Başlıkları karşılaştırmak için küçük harfe indirir, Türkçe harfleri ve noktalama işaretlerini sadeleştirir. */
export function normalizeTitle(value: string) {
  return value
    .toLocaleLowerCase("tr-TR")
    .replace(/[çğıöşüâîû]/g, (ch) => ASCII[ch] ?? ch)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function scoreTitle(result: DizipalSearchItem, req: DizipalRequest) {
  const wantedType = req.type === "tv" ? "series" : "movie";
  if (typeof result.type === "string" && result.type && result.type !== wantedType)
    return 0;
  const resultTitle = normalizeTitle(
    typeof result.title === "string" ? result.title : "",
  );
  if (!resultTitle) return 0;

  const titles = new Set(
    [req.title, req.originalTitle]
      .filter((t): t is string => Boolean(t?.trim()))
      .map(normalizeTitle),
  );
  if (!titles.has(resultTitle)) return 0;

  let score = 100;
  const year = Number(req.year);
  if (Number.isInteger(year) && year > 0 && typeof result.year === "number") {
    const diff = Math.abs(result.year - year);
    score += diff === 0 ? 20 : diff <= 1 ? 10 : 0;
  }
  return score;
}

/** Arama sonuçlarından türü, başlığı ve yılı en iyi eşleşen kaydı seçer. */
export function pickDizipalMatch(
  results: DizipalSearchItem[],
  req: DizipalRequest,
): DizipalSearchItem | null {
  let best: DizipalSearchItem | null = null;
  let bestScore = 0;
  for (const result of results) {
    if (typeof result.slug !== "string" || !result.slug) continue;
    const score = scoreTitle(result, req);
    if (score > bestScore) {
      best = result;
      bestScore = score;
    }
  }
  return best;
}

async function getJson<T>(path: string, timeoutMs: number): Promise<T | null> {
  try {
    const res = await fetch(`${API}/${path}`, {
      headers: { Accept: "application/json", "User-Agent": "mozkantracker/1.0" },
      next: { revalidate: CACHE_SECONDS },
      signal: AbortSignal.timeout(Math.max(250, timeoutMs)),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/** Gömülü oynatıcı adresinden video kimliğini çıkarır (`player.html?video=5585`). */
export function videoIdFromEmbed(embedUrl: string | undefined): string | null {
  if (!embedUrl) return null;
  let url: URL;
  try {
    url = new URL(embedUrl);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (url.hostname !== "videoplays.cfd" && !url.hostname.endsWith(".videoplays.cfd"))
    return null;
  if (url.pathname !== "/player.html") return null;
  const id = url.searchParams.get("video");
  return id && /^\d+$/.test(id) ? id : null;
}

function pickVideoId(sources: DizipalVideoSource[] | undefined) {
  const active = (sources ?? [])
    .filter((s) => s.is_active !== false)
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  for (const source of active) {
    const id = videoIdFromEmbed(source.embed_url);
    if (id) return id;
  }
  return null;
}

/**
 * Dizipal'in oynatıcısı yalnızca kayıtlı alan adlarından token verir. Token
 * isteği sunucudan, oynatıcının kendi sayfası Referer'ı ve Dizipal'in
 * `embed_referrer` değeriyle yapılır; oynatma adresi storage CDN'den gelir.
 */
async function fetchPlaylistUrl(videoId: string, timeoutMs: number): Promise<string | null> {
  const tokenUrl = `${PLAYER_ORIGIN}/api/videos/${encodeURIComponent(videoId)}/token?embed_referrer=${encodeURIComponent(`${DIZIPAL_ORIGIN}/`)}`;
  try {
    const res = await fetch(tokenUrl, {
      headers: {
        Accept: "application/json",
        Referer: `${PLAYER_ORIGIN}/player.html?video=${encodeURIComponent(videoId)}`,
        "User-Agent": BROWSER_UA,
      },
      next: { revalidate: TOKEN_CACHE_SECONDS },
      signal: AbortSignal.timeout(Math.max(250, timeoutMs)),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as TokenPayload;
    if (typeof data.playlist_url !== "string") return null;
    const playlist = new URL(data.playlist_url);
    if (playlist.protocol !== "https:") return null;
    if (
      playlist.hostname !== STORAGE_SUFFIX.slice(1) &&
      !playlist.hostname.endsWith(STORAGE_SUFFIX)
    )
      return null;
    return playlist.toString();
  } catch {
    return null;
  }
}

/**
 * Dizipal'de yapımın bölümünü (ya da filmini) bulur. Oynatıcıdan alınan HLS
 * adresiyle site içinde oynayan bir kaynak döner; token alınamazsa bölüm
 * sayfasını yeni sekmede açan harici bağlantıya geri düşer. Kayıt yoksa veya
 * site yanıt vermezse null döner.
 */
export async function resolveDizipal(
  req: DizipalRequest,
): Promise<PlayerSource | null> {
  if (!req.title.trim()) return null;
  const deadline = Date.now() + DEADLINE_MS;
  const remaining = () => deadline - Date.now();

  const queries = [
    ...new Set(
      [req.title, req.originalTitle]
        .map((q) => q?.trim())
        .filter((q): q is string => Boolean(q)),
    ),
  ];
  const searches = await Promise.all(
    queries.map((q) =>
      getJson<Payload<DizipalSearchItem[]>>(
        `search?q=${encodeURIComponent(q)}&per_page=8`,
        remaining(),
      ),
    ),
  );
  const results = searches.flatMap((r) =>
    Array.isArray(r?.data) ? r.data : [],
  );
  const match = pickDizipalMatch(results, req);
  if (!match?.slug) return null;

  let pageUrl: string;
  let detail: MediaDetail | undefined;
  if (req.type === "movie") {
    if (remaining() <= 0) return null;
    const movie = await getJson<Payload<MediaDetail>>(
      `movies/${encodeURIComponent(match.slug)}`,
      remaining(),
    );
    detail = movie?.data;
    if (!detail) return null;
    pageUrl = `${DIZIPAL_ORIGIN}/filmler/${encodeURIComponent(match.slug)}`;
  } else {
    const slug = `${match.slug}-s${req.season ?? 1}b${req.episode ?? 1}`;
    if (remaining() <= 0) return null;
    const episode = await getJson<Payload<MediaDetail>>(
      `episodes/${encodeURIComponent(slug)}`,
      remaining(),
    );
    detail = episode?.data;
    if (!detail) return null;
    pageUrl = `${DIZIPAL_ORIGIN}/bolumler/${encodeURIComponent(slug)}`;
  }

  const videoId = pickVideoId(detail.video_sources);
  if (videoId && remaining() > 0) {
    const playlistUrl = await fetchPlaylistUrl(
      videoId,
      Math.min(TOKEN_TIMEOUT_MS, remaining()),
    );
    if (playlistUrl) {
      return {
        id: "dizipal",
        name: "Dizipal",
        origin: DIZIPAL_ORIGIN,
        src: playlistUrl,
        sandbox: false,
        events: false,
        ads: false,
        auto: true,
        hls: true,
      };
    }
  }

  return {
    id: "dizipal",
    name: "Dizipal",
    origin: DIZIPAL_ORIGIN,
    src: pageUrl,
    sandbox: false,
    events: false,
    ads: false,
    auto: false,
    external: true,
  };
}
