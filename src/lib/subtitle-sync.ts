/** Altyazı zamanını videoya oturtur: video = altyazı * scale + offset. */
export interface SubtitleSync {
  offset: number;
  scale: number;
  /** Son dokunulan satır; ikinci dokunuşta kare hızı farkını bulmaya yarar. */
  anchor?: { media: number; cue: number };
}

export const NO_SYNC: SubtitleSync = { offset: 0, scale: 1 };

/** Repliği duyup dokunana kadar geçen ortalama süre. */
export const REACTION = 0.25;

/** Altyazı ile video arasındaki yaygın fark: 25 ve 23,976 kare/sn sürümler. */
const PAL = 25 / 23.976;
const DRIFT_SCALES = [PAL, 1 / PAL];
const DRIFT_MIN_GAP = 300;

const round = (value: number) => Math.round(value * 100) / 100;

export function subtitleTime(sync: SubtitleSync, media: number) {
  return (media - sync.offset) / sync.scale;
}

export function nudge(sync: SubtitleSync, delta: number): SubtitleSync {
  return {
    ...sync,
    offset: round(sync.offset + delta),
    anchor: sync.anchor && { ...sync.anchor, media: sync.anchor.media + delta },
  };
}

/** "Bu satırı şimdi duydum": kaymayı, uzak iki satırda ayrıca hız farkını hesaplar. */
export function syncToLine(sync: SubtitleSync, mediaNow: number, cueStart: number): SubtitleSync {
  const media = Math.max(0, mediaNow - REACTION);
  let scale = sync.scale;
  const { anchor } = sync;
  if (anchor && Math.abs(cueStart - anchor.cue) >= DRIFT_MIN_GAP) {
    const ratio = (media - anchor.media) / (cueStart - anchor.cue);
    scale = DRIFT_SCALES.find((s) => Math.abs(s - ratio) <= 0.012) ?? (Math.abs(ratio - 1) <= 0.012 ? 1 : scale);
  }
  return { offset: round(media - cueStart * scale), scale, anchor: { media, cue: cueStart } };
}
