import type { SubtitleCue } from "@/lib/vtt";
import type { SubtitleSync } from "../../../shared/subtitle-sync";

// Altyazıyı videoya kendiliğinden oturtma. İki kaynaktan biriyle karşılaştırılır:
// filmin sesi (konuşma ne zaman var) veya aynı videonun başka dildeki altyazısı.
// İkisi de "şu an konuşuluyor mu" eğrisine çevrilir; altyazının satırları bu
// eğri üzerinde kaydırılıp en iyi oturduğu yer aranır.

/** Eğrinin çözünürlüğü. */
export const FRAMES_PER_SECOND = 20;
const MAX_SHIFT = 90;
/** Önce kaba tarama, sonra tepenin çevresinde ince tarama. */
const COARSE_STEP = 4;

/** 25 ve 23,976 kare/sn sürümler arasındaki hız farkı. */
const PAL = 25 / 23.976;
const SCALES = [1, PAL, 1 / PAL];

/** Zamana göre konuşma eğrisi; boş bıraktığı yerler hesaba girmez. */
export class SpeechCurve {
  private values = new Float32Array(FRAMES_PER_SECOND * 60 * 20);
  private known = new Uint8Array(FRAMES_PER_SECOND * 60 * 20);
  private end = 0;
  /** Dolu kare sayısı. */
  covered = 0;

  add(startSec: number, frames: ArrayLike<number>) {
    const from = Math.round(startSec * FRAMES_PER_SECOND);
    const to = from + frames.length;
    if (!Number.isFinite(from) || to > FRAMES_PER_SECOND * 3600 * 12) return;
    if (to > this.values.length) {
      const size = Math.max(to, this.values.length * 2);
      const values = new Float32Array(size);
      const known = new Uint8Array(size);
      values.set(this.values);
      known.set(this.known);
      this.values = values;
      this.known = known;
    }
    for (let i = Math.max(0, -from); i < frames.length; i++) {
      if (!this.known[from + i]) this.covered++;
      this.values[from + i] = frames[i]!;
      this.known[from + i] = 1;
    }
    this.end = Math.max(this.end, to);
  }

  /** Önceden toplanmış alan ve kapsama; bir satırın toplamı iki okumayla çıkar. */
  sums(fromSec: number, toSec: number) {
    const from = Math.max(0, Math.floor(fromSec * FRAMES_PER_SECOND));
    const length = Math.max(0, Math.min(this.end, Math.ceil(toSec * FRAMES_PER_SECOND)) - from);
    const area = new Float64Array(length + 1);
    const count = new Float64Array(length + 1);
    let squares = 0;
    for (let i = 0; i < length; i++) {
      const known = this.known[from + i]!;
      const value = known ? this.values[from + i]! : 0;
      area[i + 1] = area[i]! + value;
      count[i + 1] = count[i]! + known;
      squares += value * value;
    }
    return { from, length, area, count, squares };
  }
}

/** Başka bir altyazıyı konuşma eğrisine çevirir. */
export function curveFromCues(cues: SubtitleCue[]): SpeechCurve {
  const curve = new SpeechCurve();
  const last = cues.reduce((max, c) => Math.max(max, c.end), 0);
  const frames = new Float32Array(Math.ceil(last * FRAMES_PER_SECOND));
  for (const c of cues) {
    frames.fill(1, Math.round(c.start * FRAMES_PER_SECOND), Math.round(c.end * FRAMES_PER_SECOND));
  }
  curve.add(0, frames);
  return curve;
}

/** Üst üste binen ve bitişik satırları tek konuşma parçası yapar. */
function speechParts(cues: SubtitleCue[]) {
  const parts: { start: number; end: number }[] = [];
  for (const c of [...cues].sort((a, b) => a.start - b.start)) {
    const last = parts[parts.length - 1];
    if (last && c.start <= last.end + 0.05) last.end = Math.max(last.end, c.end);
    else parts.push({ start: c.start, end: c.end });
  }
  return parts;
}

export interface Match {
  sync: SubtitleSync;
  /** Eğriyle benzerlik (-1…1). */
  score: number;
  /** Tepenin rastgele kaymalardan kaç standart sapma yukarıda olduğu. */
  strength: number;
  /** Tepenin en yakın rakibine üstünlüğü (0…1). */
  margin: number;
  /** Eğrinin dolu kısmına düşen replik sayısı. */
  lines: number;
}

/** Altyazının `curve` üzerindeki en iyi yerini bulur; yeterli veri yoksa null. */
export function findMatch(
  cues: SubtitleCue[],
  curve: SpeechCurve,
  { from = 0, to = Infinity, scales = SCALES }: { from?: number; to?: number; scales?: number[] } = {},
): Match | null {
  const data = curve.sums(from, Math.min(to, 12 * 3600));
  const n = data.count[data.length] ?? 0;
  if (n < FRAMES_PER_SECOND * 60) return null;
  const mean = data.area[data.length]! / n;
  const spread = Math.sqrt(data.squares / n - mean * mean);
  if (!(spread > 1e-6)) return null;
  const parts = speechParts(cues);
  const windowStart = data.from / FRAMES_PER_SECOND;
  const windowEnd = (data.from + data.length) / FRAMES_PER_SECOND;

  const scoreAt = (starts: Float64Array, ends: Float64Array, shift: number) => {
    let area = 0;
    let count = 0;
    for (let i = 0; i < starts.length; i++) {
      const a = Math.min(data.length, Math.max(0, Math.round(starts[i]! + shift)));
      const b = Math.min(data.length, Math.max(0, Math.round(ends[i]! + shift)));
      if (b <= a) continue;
      area += data.area[b]! - data.area[a]!;
      count += data.count[b]! - data.count[a]!;
    }
    const share = count / n;
    // Neredeyse hiç veya hep konuşma: karşılaştırılacak bir desen yok.
    if (share < 0.04 || share > 0.96) return 0;
    return (area / n - mean * share) / (spread * Math.sqrt(share * (1 - share)));
  };

  let best: Match | null = null;
  for (const scale of scales) {
    const near = parts.filter(
      (p) => p.end * scale + MAX_SHIFT > windowStart && p.start * scale - MAX_SHIFT < windowEnd,
    );
    if (near.length < 12) continue;
    const starts = Float64Array.from(near, (p) => p.start * scale * FRAMES_PER_SECOND - data.from);
    const ends = Float64Array.from(near, (p) => p.end * scale * FRAMES_PER_SECOND - data.from);
    const limit = (MAX_SHIFT * FRAMES_PER_SECOND) / COARSE_STEP;
    const scores: number[] = [];
    for (let k = -limit; k <= limit; k++) scores.push(scoreAt(starts, ends, k * COARSE_STEP));

    let peak = 0;
    for (let i = 1; i < scores.length; i++) if (scores[i]! > scores[peak]!) peak = i;
    let shift = (peak - limit) * COARSE_STEP;
    let score = scores[peak]!;
    for (let s = shift - COARSE_STEP; s <= shift + COARSE_STEP; s++) {
      const value = scoreAt(starts, ends, s);
      if (value > score) [score, shift] = [value, s];
    }

    const guard = (2.5 * FRAMES_PER_SECOND) / COARSE_STEP;
    const others = scores.filter((_, i) => Math.abs(i - peak) > guard);
    const average = others.reduce((a, b) => a + b, 0) / others.length;
    const deviation = Math.sqrt(others.reduce((a, b) => a + (b - average) ** 2, 0) / others.length);
    const rival = Math.max(...others);
    let lines = 0;
    for (let i = 0; i < starts.length; i++) {
      const a = Math.min(data.length, Math.max(0, Math.round(starts[i]! + shift)));
      const b = Math.min(data.length, Math.max(0, Math.round(ends[i]! + shift)));
      if (data.count[b]! > data.count[a]!) lines++;
    }
    const match: Match = {
      lines,
      sync: { offset: shift / FRAMES_PER_SECOND, scale },
      score,
      strength: deviation > 0 ? (score - average) / deviation : 0,
      margin: score > 0 ? (score - Math.max(0, rival)) / score : 0,
    };
    if (!best || match.score > best.score * (scale === 1 ? 1 : 1.12)) best = match;
  }
  return best;
}

// ---------------------------------------------------------------- karar

/** Başka dildeki altyazı aynı videoya aitse satırlar neredeyse birebir örtüşür. */
export const fitsReference = (m: Match) => m.score >= 0.4 && m.strength >= 6 && m.margin >= 0.25;

/**
 * Ses için eşikler gerçek film ve dizilerle ölçüldü: doğru altyazı 0,5–0,85 benzerlik
 * verir, başka yapımın altyazısı bu koşulların hepsini birden sağlamaz. Hız farkı
 * nadirdir ve kısa bir parçada rastlantıyla çıkabilir; daha güçlü kanıt ister.
 */
export const fitsAudio = (m: Match) =>
  m.sync.scale === 1
    ? m.score >= 0.5 && m.strength >= 3.3 && m.margin >= 0.25 && m.lines >= 20
    : m.score >= 0.55 && m.strength >= 5 && m.margin >= 0.4 && m.lines >= 40;

/** İkinci bir ölçüm beklemeye gerek bırakmayan eşleşme. */
export const isCertain = (m: Match) =>
  fitsAudio(m) && m.score >= 0.6 && m.strength >= 5 && m.margin >= 0.45;

/** İki ayarın `media` anında kaç saniye ayrıldığı. */
export function syncGap(a: SubtitleSync, b: SubtitleSync, media: number) {
  const cue = (media - a.offset) / a.scale;
  return Math.abs(cue * b.scale + b.offset - media);
}

/** Bundan küçük farklar zaten oturmuş sayılır; altyazı boşuna oynamasın. */
export const TOLERANCE = 0.45;
