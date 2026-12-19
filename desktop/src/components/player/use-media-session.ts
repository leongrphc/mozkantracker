import { useEffect, type RefObject } from "react";

interface Metadata {
  title: string;
  season?: number;
  episode?: number;
  poster?: string | null;
  /** Kaynağın adı; sanatçı satırında görünür. */
  sourceLabel?: string;
  /** Sıradaki bölüme geçiş; yoksa "sonraki" tuşu kapalı kalır. */
  onNext?: (() => void) | null;
}

/**
 * Donanım medya tuşları, Windows medya kartı ve iPhone kilit ekranı
 * kontrolleri (MediaSession).
 */
export function useMediaSession(videoRef: RefObject<HTMLVideoElement | null>, meta: Metadata) {
  const { title, season, episode, poster, sourceLabel, onNext } = meta;

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    const epLabel = season && episode ? ` · S${season}E${episode}` : "";
    try {
      ms.metadata = new MediaMetadata({
        title: `${title}${epLabel}`,
        artist: sourceLabel || "mozkantracker",
        artwork: poster ? [{ src: poster, sizes: "500x750", type: "image/jpeg" }] : [],
      });
      ms.setActionHandler("play", () => void videoRef.current?.play().catch(() => {}));
      ms.setActionHandler("pause", () => videoRef.current?.pause());
      ms.setActionHandler("seekbackward", () => {
        if (videoRef.current) videoRef.current.currentTime = Math.max(0, videoRef.current.currentTime - 10);
      });
      ms.setActionHandler("seekforward", () => {
        if (videoRef.current) videoRef.current.currentTime += 10;
      });
      ms.setActionHandler("nexttrack", onNext ?? null);
    } catch {
      // Ortam MediaMetadata/handler desteklemiyorsa sessiz geç
    }
    return () => {
      try {
        ms.metadata = null;
        ms.setActionHandler("play", null);
        ms.setActionHandler("pause", null);
        ms.setActionHandler("seekbackward", null);
        ms.setActionHandler("seekforward", null);
        ms.setActionHandler("nexttrack", null);
      } catch {
        // yoksay
      }
    };
  }, [videoRef, title, season, episode, poster, sourceLabel, onNext]);
}
