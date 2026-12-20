import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  PREVIEW_DELAY_MS,
  PREVIEW_MAX_MS,
  REVEAL_FALLBACK_MS,
  YOUTUBE_EMBED_ORIGIN,
  YOUTUBE_LISTEN_MESSAGE,
  fetchTrailerKey,
  preconnectYouTube,
  previewAllowed,
  previewEmbedUrl,
  previewPanelBox,
  setTrailerSoundPreferred,
  soundAutoplayAllowed,
  trailerSoundPreferred,
  youtubeCommand,
  youtubePlayerState,
  type Box,
} from "@/lib/trailer-preview";

const PLAYING = 1;
/** Fragmanlar yüksek sesle miksajlanır; tam ses kartın üstünde rahatsız eder. */
const PREVIEW_VOLUME = 60;

function VolumeIcon({ muted }: { muted: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
      <path d="M11 5 6 9H2v6h4l5 4V5z" fill="currentColor" />
      {muted ? (
        <path d="m22 9-6 6M16 9l6 6" />
      ) : (
        <path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" />
      )}
    </svg>
  );
}

interface Open {
  key: string;
  card: Box;
  panel: Box;
}

/**
 * Kartın üzerinde durunca fragmanı oynatır (web'deki src/components/trailer-preview.tsx
 * ile aynı davranış; kurallar shared/trailer-preview.ts'te). Kartın düğmesinin
 * (en yakın <button>) içine, görselle aynı göreli kutuya konur.
 *
 * Akış: fare gelir gelmez fragman bilgisi istenir (birkaç KB) ve YouTube'a
 * bağlantı açılır; 0,4 sn sonra fare hâlâ karttaysa oynatıcı açılır ve kartın
 * altında kırmızı çizgi dolmaya başlar; video gerçekten oynayınca kartın
 * üstünde, 1,5 kat büyüklükte bir panel kartın yerinden büyüyerek açılır.
 * Panel sayfanın en üst katmanındadır (portal): raflar yatay kaydırıldığı için
 * kartın kendisi büyütülse kırpılırdı. 30 sn sonra afişe döner.
 *
 * Fragmanı olmayan, dokunmatik ekranda, hareket azaltma ya da veri tasarrufu
 * açıkken hiçbir şey çizmez.
 */
export function TrailerPreview({
  type,
  id,
  title,
  actions,
}: {
  type: "movie" | "tv" | "tvm";
  id: number;
  title: string;
  /** Panelin altındaki düğmeler (Oynat, Listeme ekle, İzledim). */
  actions?: ReactNode;
}) {
  const anchorRef = useRef<HTMLSpanElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const closeRef = useRef<() => void>(() => {});
  const [open, setOpen] = useState<Open | null>(null);
  const [playing, setPlaying] = useState(false);
  // Video her zaman sessiz başlar (tarayıcılar sesli otomatik oynatmayı engeller);
  // oynamaya başlayınca, izin varsa ve kullanıcı sesi kapatmadıysa ses açılır.
  const [muted, setMuted] = useState(true);

  const send = (func: "mute" | "unMute" | "setVolume", args: unknown[] = []) =>
    frameRef.current?.contentWindow?.postMessage(youtubeCommand(func, args), YOUTUBE_EMBED_ORIGIN);

  // Fare ve gecikme.
  useEffect(() => {
    // TVmaze kartlarının TMDB fragmanı yok.
    if (type === "tvm") return;
    const host = anchorRef.current?.closest("button");
    if (!host) return;

    let delay: number | undefined;
    let hovering = false;

    const close = () => {
      hovering = false;
      window.clearTimeout(delay);
      setOpen(null);
      setPlaying(false);
      setMuted(true);
    };
    closeRef.current = close;

    const enter = () => {
      if (hovering || !previewAllowed()) return;
      hovering = true;
      preconnectYouTube();
      const key = fetchTrailerKey(type, id);
      delay = window.setTimeout(() => {
        void key.then((k) => {
          const box = anchorRef.current?.getBoundingClientRect();
          if (!hovering || !k || !box) return;
          const card = { left: box.left, top: box.top, width: box.width, height: box.height };
          const viewport = { width: window.innerWidth, height: window.innerHeight };
          setOpen({ key: k, card, panel: previewPanelBox(card, viewport) });
        });
      }, PREVIEW_DELAY_MS);
    };
    const leave = (e: PointerEvent) => {
      // Karttan büyüyen panele geçmek ayrılmak sayılmaz.
      if (e.relatedTarget instanceof Node && panelRef.current?.contains(e.relatedTarget)) return;
      close();
    };

    host.addEventListener("pointerenter", enter);
    host.addEventListener("pointerleave", leave);
    return () => {
      host.removeEventListener("pointerenter", enter);
      host.removeEventListener("pointerleave", leave);
      window.clearTimeout(delay);
    };
  }, [type, id]);

  // Oynatıcı açıkken: "oynuyor" sinyalini bekle, gelmezse yine de göster; süre dolunca,
  // sayfa kaydırılınca ya da pencere boyutu değişince kapat (panel kartın eski yerinde kalırdı).
  useEffect(() => {
    if (!open) return;
    let revealed = false;
    // Video oynamaya başlayınca görünür; izin varsa ve kullanıcı sesi kapatmadıysa ses açılır.
    const reveal = () => {
      if (revealed) return;
      revealed = true;
      setPlaying(true);
      if (!trailerSoundPreferred() || !soundAutoplayAllowed()) return;
      const win = frameRef.current?.contentWindow;
      win?.postMessage(youtubeCommand("setVolume", [PREVIEW_VOLUME]), YOUTUBE_EMBED_ORIGIN);
      win?.postMessage(youtubeCommand("unMute"), YOUTUBE_EMBED_ORIGIN);
      setMuted(false);
    };
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== YOUTUBE_EMBED_ORIGIN || e.source !== frameRef.current?.contentWindow) return;
      if (youtubePlayerState(e.data) === PLAYING) reveal();
    };
    const close = () => closeRef.current();
    window.addEventListener("message", onMessage);
    window.addEventListener("scroll", close, { capture: true, passive: true });
    window.addEventListener("resize", close);
    const fallback = window.setTimeout(reveal, REVEAL_FALLBACK_MS);
    const stop = window.setTimeout(close, PREVIEW_MAX_MS);
    return () => {
      window.removeEventListener("message", onMessage);
      window.removeEventListener("scroll", close, { capture: true });
      window.removeEventListener("resize", close);
      window.clearTimeout(fallback);
      window.clearTimeout(stop);
    };
  }, [open]);

  const toggleSound = () => {
    // Tıklama tarayıcının istediği izin sayılır: ses burada her zaman açılabilir.
    if (muted) {
      send("setVolume", [PREVIEW_VOLUME]);
      send("unMute");
    } else {
      send("mute");
    }
    setTrailerSoundPreferred(muted);
    setMuted(!muted);
  };

  // Panel kapalıyken kartın yerinde ve boyutunda durur; video oynayınca büyür.
  const grow = open
    ? {
        x: open.card.left + open.card.width / 2 - (open.panel.left + open.panel.width / 2),
        y: open.card.top + open.card.height / 2 - (open.panel.top + open.panel.height / 2),
        scale: open.card.width / open.panel.width,
      }
    : null;

  return (
    <span ref={anchorRef} aria-hidden="true" className="pointer-events-none absolute inset-0">
      {/* Yükleniyor çizgisi: bir şeyin geldiğini gösterir, video oynayınca kaybolur. */}
      {open && !playing ? (
        <span className="absolute inset-x-0 bottom-0 z-[3] h-[3px] overflow-hidden bg-white/10">
          <span className="block h-full w-full origin-left animate-[trailer-load_2.5s_cubic-bezier(0.2,0.7,0.3,1)_forwards] bg-accent" />
        </span>
      ) : null}

      {open && grow
        ? createPortal(
            <div
              ref={panelRef}
              onPointerLeave={(e) => {
                // Panelden karta dönmek ayrılmak sayılmaz.
                const host = anchorRef.current?.closest("button");
                if (e.relatedTarget instanceof Node && host?.contains(e.relatedTarget)) return;
                closeRef.current();
              }}
              // Panel kartın üstünü örter; tıklayınca kartın kendisi açılır.
              onClick={(e) => {
                // React olayı portaldan kartın kendisine de kabarır: iki kez açılmasın.
                e.stopPropagation();
                anchorRef.current?.closest("button")?.click();
              }}
              className={`fixed z-50 cursor-pointer overflow-hidden rounded-md bg-black shadow-2xl shadow-black/80 ring-1 ring-white/15 transition-[transform,opacity] duration-300 ease-out ${
                playing ? "opacity-100" : "pointer-events-none opacity-0"
              }`}
              style={{
                left: open.panel.left,
                top: open.panel.top,
                width: open.panel.width,
                height: open.panel.height,
                transform: playing
                  ? "none"
                  : `translate(${grow.x}px, ${grow.y}px) scale(${grow.scale})`,
              }}
            >
              <iframe
                ref={frameRef}
                src={previewEmbedUrl(open.key, window.location.origin)}
                title=""
                tabIndex={-1}
                allow="autoplay; encrypted-media"
                referrerPolicy="strict-origin-when-cross-origin"
                // Oynatıcıya olaylarını bu sayfaya göndermesini söyler.
                onLoad={(e) =>
                  e.currentTarget.contentWindow?.postMessage(YOUTUBE_LISTEN_MESSAGE, YOUTUBE_EMBED_ORIGIN)
                }
                // Tıklama ve fare iframe'e değil panele gitsin.
                className="pointer-events-none absolute inset-0 h-full w-full border-0"
              />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col gap-2 bg-gradient-to-t from-black/95 via-black/60 to-transparent p-3 pt-12">
                <p className="line-clamp-1 text-base font-bold drop-shadow">{title}</p>
                <div className="flex items-center gap-2">
                  {actions ? (
                    <div
                      // Düğmeler kendi işini yapar; panelin "detayı aç" tıklamasına gitmez.
                      onClick={(e) => e.stopPropagation()}
                      className="pointer-events-auto flex min-w-0 items-center gap-2"
                    >
                      {actions}
                    </div>
                  ) : null}
                  <span className="flex-1" />
                  <button
                    type="button"
                    onClick={(e) => {
                      // Panelin "detayı aç" tıklamasına gitmesin.
                      e.stopPropagation();
                      toggleSound();
                    }}
                    aria-label={muted ? "Fragmanın sesini aç" : "Fragmanın sesini kapat"}
                    aria-pressed={!muted}
                    title={muted ? "Sesi aç" : "Sesi kapat"}
                    className="pointer-events-auto flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/40 bg-black/50 text-fg backdrop-blur transition hover:border-white hover:bg-black/70 focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    <VolumeIcon muted={muted} />
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </span>
  );
}
