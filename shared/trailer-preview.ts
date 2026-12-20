/**
 * Kart üzerine gelince fragman önizlemesi: web (src/components/trailer-preview.tsx)
 * ve masaüstü/iPhone (desktop/src/components/TrailerPreview.tsx) aynı kuralları kullanır.
 * Yalnızca TMDB'ye nasıl gidileceği uygulamaya göre değişir (loadVideos).
 */

export interface TrailerVideo {
  key: string;
  site: string;
  type: string;
  official?: boolean;
  iso_639_1?: string;
}

/** En iyi YouTube fragmanı: Trailer > Teaser, resmî olan, Türkçe olan öne. */
export function pickTrailerKey(videos: TrailerVideo[]): string | null {
  const score = (v: TrailerVideo) =>
    (v.type === "Trailer" ? 4 : v.type === "Teaser" ? 2 : 0) +
    (v.official ? 1 : 0) +
    (v.iso_639_1 === "tr" ? 2 : 0);
  const best = videos.filter((v) => v.site === "YouTube").sort((a, b) => score(b) - score(a))[0];
  return best?.key ?? null;
}

/** Türkçe fragman azdır: İngilizce ve dilsiz olanlar da istenir. */
export const TRAILER_VIDEO_LANGUAGES = "tr,en,null";

/**
 * Üzerinde bu kadar durulmadan oynatıcı açılmaz: satırda gezinirken video yüklenmesin.
 * Fragman bilgisi (birkaç KB) bu sırada zaten istenmiş olur.
 */
export const PREVIEW_DELAY_MS = 400;

/** Önizleme en fazla bu kadar oynar, sonra afişe döner: kartta unutulan fare kota yemesin. */
export const PREVIEW_MAX_MS = 30_000;

/** "Oynuyor" sinyali gelmezse oynatıcı bu kadar sonra yine de gösterilir. */
export const REVEAL_FALLBACK_MS = 4_000;

/** Birçok fragman stüdyo logosuyla açılır; önizleme biraz ileriden başlar. */
const PREVIEW_START_SEC = 5;

export type PreviewKind = "movie" | "tv";

// Aynı kart için ikinci kez istek atılmaz; fragmanı olmayan başlık da (null) hatırlanır.
const cache = new Map<string, Promise<string | null>>();

/**
 * Kartın YouTube fragman anahtarı; fragman yoksa ya da istek başarısızsa null.
 * loadVideos TMDB'nin /{type}/{id}/videos sonucunu döndürür; hata fırlatırsa
 * (ağ, hız sınırı) sonuç önbelleğe girmez, sonraki üzerine gelişte yeniden denenir.
 */
export function fetchTrailerKey(
  type: PreviewKind,
  id: number,
  loadVideos: () => Promise<TrailerVideo[]>,
): Promise<string | null> {
  const k = `${type}:${id}`;
  const hit = cache.get(k);
  if (hit) return hit;
  const p = loadVideos()
    .then(pickTrailerKey)
    .catch(() => {
      cache.delete(k);
      return null;
    });
  cache.set(k, p);
  return p;
}

/**
 * Sessiz, kontrolsüz gömülü oynatıcı adresi. Döngü yok: video bir kez oynar.
 * enablejsapi ile oynatıcı "oynamaya başladım" sinyalini sayfaya yollar.
 */
export function previewEmbedUrl(key: string, origin: string): string {
  const params = new URLSearchParams({
    autoplay: "1",
    mute: "1",
    controls: "0",
    disablekb: "1",
    fs: "0",
    iv_load_policy: "3",
    modestbranding: "1",
    playsinline: "1",
    rel: "0",
    start: String(PREVIEW_START_SEC),
    enablejsapi: "1",
    origin,
  });
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(key)}?${params}`;
}

export const YOUTUBE_EMBED_ORIGIN = "https://www.youtube-nocookie.com";

/** Oynatıcıya "olaylarını bana gönder" mesajı (YouTube IFrame API'nin postMessage protokolü). */
export const YOUTUBE_LISTEN_MESSAGE = JSON.stringify({ event: "listening", id: 1, channel: "widget" });

/** YouTube oynatıcısının mesajından oynatma durumu (1 = oynuyor); başka bir mesajsa null. */
export function youtubePlayerState(data: unknown): number | null {
  let msg: unknown = data;
  if (typeof data === "string") {
    try {
      msg = JSON.parse(data);
    } catch {
      return null;
    }
  }
  if (!msg || typeof msg !== "object") return null;
  const { event, info } = msg as { event?: unknown; info?: unknown };
  if (event === "onStateChange" && typeof info === "number") return info;
  if (event === "infoDelivery" && info && typeof info === "object") {
    const state = (info as { playerState?: unknown }).playerState;
    return typeof state === "number" ? state : null;
  }
  return null;
}

let preconnected = false;

/**
 * İlk önizlemede YouTube sunucularına bağlantıyı önceden açar (DNS + TLS, veri yok).
 * Video içeriği ancak oynatıcı açılınca çekilir.
 */
export function preconnectYouTube(doc: Document = document) {
  if (preconnected) return;
  preconnected = true;
  for (const href of [YOUTUBE_EMBED_ORIGIN, "https://www.youtube.com", "https://i.ytimg.com"]) {
    const link = doc.createElement("link");
    link.rel = "preconnect";
    // crossorigin yok: iframe ve oynatıcı betikleri CORS'suz yüklenir, bağlantı ancak böyle paylaşılır.
    link.href = href;
    doc.head.appendChild(link);
  }
}

/**
 * Önizleme oynatılabilir mi: fare (dokunmatik değil), hareket azaltma kapalı,
 * veri tasarrufu kapalı. Telefonda "üzerine gelme" yok, veri de boşa harcanmasın.
 */
export function previewAllowed(win: Window = window): boolean {
  if (!win.matchMedia("(hover: hover) and (pointer: fine)").matches) return false;
  if (win.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  const conn = (win.navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return !conn?.saveData;
}

/** Testler için. */
export function clearTrailerCache() {
  cache.clear();
}

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Büyüyen panel, kartın kaç katı genişlikte açılır. */
const PANEL_GROWTH = 1.5;
/** Dar kartlarda bile video seçilebilecek kadar büyük olsun. */
const PANEL_MIN_WIDTH = 340;
/** Büyük ekranda da kart gibi kalsın, sayfayı kaplamasın. */
const PANEL_MAX_WIDTH = 640;
const VIEWPORT_MARGIN = 12;

/**
 * Büyüyen önizleme panelinin yeri: kartın ortasında, 16:9, kartın 1,5 katı
 * genişlikte; ekranın dışına taşacaksa içeri kaydırılır (kenardaki kartlar).
 */
export function previewPanelBox(card: Box, viewport: { width: number; height: number }): Box {
  const maxWidth = Math.min(PANEL_MAX_WIDTH, viewport.width - VIEWPORT_MARGIN * 2);
  const width = Math.min(Math.max(card.width * PANEL_GROWTH, PANEL_MIN_WIDTH), maxWidth);
  const height = (width * 9) / 16;
  const clamp = (v: number, size: number, limit: number) =>
    Math.min(Math.max(v, VIEWPORT_MARGIN), Math.max(VIEWPORT_MARGIN, limit - size - VIEWPORT_MARGIN));
  return {
    width,
    height,
    left: clamp(card.left + card.width / 2 - width / 2, width, viewport.width),
    top: clamp(card.top + card.height / 2 - height / 2, height, viewport.height),
  };
}

const SOUND_KEY = "mozkan:trailer-sound";

/** Önizleme sesli mi açılsın: varsayılan evet; kullanıcı sesi kapattıysa hatırlanır. */
export function trailerSoundPreferred(storage: Pick<Storage, "getItem"> = localStorage): boolean {
  try {
    return storage.getItem(SOUND_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setTrailerSoundPreferred(on: boolean, storage: Pick<Storage, "setItem"> = localStorage) {
  try {
    storage.setItem(SOUND_KEY, on ? "on" : "off");
  } catch {
    // Gizli sekme ya da dolu depolama: tercih yalnızca bu önizleme için geçerli olur.
  }
}

/**
 * Tarayıcı sesli oynatmaya izin verir mi: kullanıcı sayfada bir kez tıklamış ya da
 * tuşa basmış olmalı (üzerine gelmek sayılmaz). İzin yokken ses açılırsa tarayıcı
 * videoyu durdurur; o durumda video sessiz kalır ve simge "sesi aç" gösterir.
 */
export function soundAutoplayAllowed(nav: Navigator = navigator): boolean {
  const activation = (nav as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  // userActivation olmayan eski tarayıcıda risk alınmaz.
  return activation?.hasBeenActive ?? false;
}

/** YouTube oynatıcısına komut (IFrame API'nin postMessage protokolü). */
export function youtubeCommand(func: "mute" | "unMute" | "setVolume", args: unknown[] = []): string {
  return JSON.stringify({ event: "command", func, args });
}
