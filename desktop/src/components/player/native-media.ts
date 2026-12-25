// iPhone'da HLS'i WebKit'in kendi oynatıcısıyla çalmak için yardımcılar.
//
// iOS, HLS'i <video> içinde doğrudan oynatır. hls.js yerine bunu kullanmak
// gerçek tam ekranı (webkitEnterFullscreen), resim içinde resmi, kilit ekranı
// kontrollerini ve AirPlay düğmesini açar; pil ve bellek de daha az harcanır.
// Yerel tam ekranda sayfadaki altyazı katmanı görünmediği için aynı satırlar
// bir TextTrack'e de yazılır ve yalnızca tam ekrandayken gösterilir.
import type { SubtitleCue } from "@/lib/vtt";
import type { SubtitleSync } from "../../../../shared/subtitle-sync";

/** Tam ekran altyazısı için eklenen izin adı; gömülü izlerden ayırmaya yarar. */
export const FULLSCREEN_TRACK_LABEL = "mozkantracker";

const HLS_MIME = "application/vnd.apple.mpegurl";

type WebKitVideo = HTMLVideoElement & {
  webkitEnterFullscreen?: () => void;
  webkitDisplayingFullscreen?: boolean;
  audioTracks?: NativeAudioTrackList;
};

interface NativeAudioTrack {
  enabled: boolean;
  label: string;
  language: string;
}

interface NativeAudioTrackList {
  readonly length: number;
  [index: number]: NativeAudioTrack;
  addEventListener(type: "addtrack" | "change", listener: () => void): void;
  removeEventListener(type: "addtrack" | "change", listener: () => void): void;
}

/** Bu tarayıcı HLS'i kendisi çalabiliyor mu (iPhone, iPad, Safari)? */
export function canPlayHlsNatively(video: HTMLVideoElement): boolean {
  return video.canPlayType(HLS_MIME) !== "";
}

/** Sayfanın kendi eklediği tam ekran izi hariç, HLS'ten gelen altyazı izleri. */
export function embeddedTextTracks(video: HTMLVideoElement): TextTrack[] {
  return Array.from(video.textTracks).filter(
    (t) => t.label !== FULLSCREEN_TRACK_LABEL && (t.kind === "subtitles" || t.kind === "captions"),
  );
}

export function nativeAudioTracks(video: HTMLVideoElement): NativeAudioTrack[] {
  const list = (video as WebKitVideo).audioTracks;
  if (!list) return [];
  return Array.from({ length: list.length }, (_, i) => list[i]!);
}

export function selectNativeAudioTrack(video: HTMLVideoElement, index: number) {
  nativeAudioTracks(video).forEach((t, i) => {
    t.enabled = i === index;
  });
}

export function onNativeTracksChange(video: HTMLVideoElement, listener: () => void): () => void {
  const audio = (video as WebKitVideo).audioTracks;
  video.textTracks.addEventListener("addtrack", listener);
  audio?.addEventListener("addtrack", listener);
  return () => {
    video.textTracks.removeEventListener("addtrack", listener);
    audio?.removeEventListener("addtrack", listener);
  };
}

/**
 * Yerel tam ekranı açar. Video henüz yüklenmemişse veya WebKit reddederse
 * false döner; çağıran başka bir yola düşebilir.
 */
export function enterNativeFullscreen(video: HTMLVideoElement): boolean {
  const v = video as WebKitVideo;
  if (typeof v.webkitEnterFullscreen !== "function" || video.readyState < 1) return false;
  try {
    v.webkitEnterFullscreen();
    return true;
  } catch {
    return false;
  }
}

function fullscreenTrack(video: HTMLVideoElement): TextTrack {
  const existing = Array.from(video.textTracks).find((t) => t.label === FULLSCREEN_TRACK_LABEL);
  return existing ?? video.addTextTrack("subtitles", FULLSCREEN_TRACK_LABEL, "tr");
}

/** Satır içindeki eşitleme tam ekranda da geçerli olsun. */
export function shiftCues(cues: SubtitleCue[], { offset, scale }: SubtitleSync): SubtitleCue[] {
  return cues
    .map((c) => ({ start: c.start * scale + offset, end: c.end * scale + offset, text: c.text }))
    .filter((c) => c.end > 0 && c.text.trim() !== "");
}

/**
 * Seçili altyazıyı tam ekran izine yazar. İz satır içinde "hidden" kalır
 * (sayfadaki katman gösterir), yerel tam ekranda "showing" olur.
 */
export function syncFullscreenTrack(
  video: HTMLVideoElement,
  cues: SubtitleCue[],
  sync: SubtitleSync,
  showing: boolean,
) {
  if (typeof VTTCue === "undefined") return;
  const track = fullscreenTrack(video);
  track.mode = "hidden";
  for (const cue of Array.from(track.cues ?? [])) track.removeCue(cue);
  for (const c of shiftCues(cues, sync)) {
    track.addCue(new VTTCue(Math.max(0, c.start), c.end, c.text));
  }
  track.mode = showing ? "showing" : "hidden";
}
