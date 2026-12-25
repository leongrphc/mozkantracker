// Sesten konuşma tanıyıcısının girdisi: kare başına (50 ms) 16 bant gücü, seslilik ve perde.

export const SAMPLE_RATE = 16_000;
export const FEATURES = 18;
const HOP = 800;
const SIZE = 1024;
const BANDS = 16;

const window = Float32Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE));
const cos = Float32Array.from({ length: SIZE / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / SIZE));
const sin = Float32Array.from({ length: SIZE / 2 }, (_, i) => Math.sin((2 * Math.PI * i) / SIZE));

/** Yerinde radix-2 FFT. */
function fft(re: Float32Array, im: Float32Array) {
  for (let i = 1, j = 0; i < SIZE; i++) {
    let bit = SIZE >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let len = 2; len <= SIZE; len <<= 1) {
    const half = len >> 1;
    const step = SIZE / len;
    for (let i = 0; i < SIZE; i += len) {
      for (let k = 0; k < half; k++) {
        const c = cos[k * step]!;
        const s = -sin[k * step]!;
        const a = i + k;
        const b = a + half;
        const x = re[b]! * c - im[b]! * s;
        const y = re[b]! * s + im[b]! * c;
        re[b] = re[a]! - x;
        im[b] = im[a]! - y;
        re[a] = re[a]! + x;
        im[a] = im[a]! + y;
      }
    }
  }
}

const mel = (hz: number) => 2595 * Math.log10(1 + hz / 700);
const edges = Array.from({ length: BANDS + 1 }, (_, i) => {
  const m = mel(100) + ((mel(7000) - mel(100)) * i) / BANDS;
  return Math.round(((700 * (10 ** (m / 2595) - 1)) / SAMPLE_RATE) * SIZE);
});

/** 5.1 seste (sol, sağ, orta, …) diyalog orta kanaldadır; iki kanala katılır. */
export function toStereo(channels: Float32Array[]): Float32Array[] {
  const [left, right, center] = channels as [Float32Array, Float32Array?, Float32Array?];
  if (!right || !center) return channels;
  const mix = (side: Float32Array) => side.map((v, i) => (v + Math.SQRT1_2 * center[i]!) / (1 + Math.SQRT1_2));
  return [mix(left), mix(right)];
}

/**
 * Stereo seste yalnızca ortadaki pay (diyalog) alınır: L+R ile L−R tek bir
 * karmaşık FFT'de birlikte çözülür, yan kanalın gücü ortadan düşülür.
 */
export function speechFeatures(channels: Float32Array[]): Float32Array {
  const left = channels[0]!;
  const right = channels[1] ?? left;
  const frames = Math.floor(left.length / HOP);
  const out = new Float32Array(frames * FEATURES);
  const re = new Float32Array(SIZE);
  const im = new Float32Array(SIZE);
  const power = new Float32Array(SIZE / 2 + 1);
  for (let f = 0; f < frames; f++) {
    const from = f * HOP + HOP / 2 - SIZE / 2;
    for (let i = 0; i < SIZE; i++) {
      const l = left[from + i] ?? 0;
      const r = right[from + i] ?? 0;
      re[i] = ((l + r) / 2) * window[i]!;
      im[i] = ((l - r) / 2) * window[i]!;
    }
    fft(re, im);
    for (let k = 0; k <= SIZE / 2; k++) {
      const n = (SIZE - k) % SIZE;
      const mid = (re[k]! + re[n]!) ** 2 + (im[k]! - im[n]!) ** 2;
      const side = (im[k]! + im[n]!) ** 2 + (re[k]! - re[n]!) ** 2;
      power[k] = Math.max(0.02 * mid, mid - side) / 4;
    }
    const row = f * FEATURES;
    for (let b = 0; b < BANDS; b++) {
      let sum = 0;
      for (let k = edges[b]!; k < edges[b + 1]!; k++) sum += power[k]!;
      out[row + b] = Math.log10(sum / (edges[b + 1]! - edges[b]!) + 1e-6);
    }
    // Özilinti: insan sesinin perdesi (70–400 Hz) belirgin bir tepe verir.
    for (let k = 0; k < SIZE; k++) {
      const bin = k <= SIZE / 2 ? k : SIZE - k;
      const hz = (bin * SAMPLE_RATE) / SIZE;
      re[k] = hz > 80 && hz < 1500 ? power[bin]! : 0;
      im[k] = 0;
    }
    fft(re, im);
    let best = 0;
    let lag = 0;
    for (let i = 40; i < 230; i++) {
      if (re[i]! > best && re[i]! >= re[i - 1]! && re[i]! >= re[i + 1]!) [best, lag] = [re[i]!, i];
    }
    out[row + BANDS] = re[0]! > 1e-6 ? best / re[0]! : 0;
    out[row + BANDS + 1] = lag ? Math.log2(lag / 100) : 0;
  }
  return out;
}
