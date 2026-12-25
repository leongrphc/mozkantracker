import { FEATURES } from "./speech-features";
import { MODEL } from "./speech-model-weights";

// Küçük bir evrişim ağı (yaklaşık 5.700 katsayı): bir anda konuşma olup olmadığını
// çevresindeki birkaç saniyeye bakarak söyler. Tümü cihazda çalışır.

function unpack(text: string, scale: number): Float32Array {
  const raw = atob(text);
  return Float32Array.from({ length: raw.length }, (_, i) => (((raw.charCodeAt(i) + 128) & 255) - 128) * scale);
}

interface Layer {
  weights: Float32Array;
  bias: readonly number[];
}

let layers: Layer[] | null = null;
const load = () => (layers ??= MODEL.layers.map((l) => ({ weights: unpack(l.data, l.scale), bias: l.bias })));

/** Kanal × zaman düzeninde, uçları sıfırla doldurulmuş evrişim. */
function convolve(input: Float32Array, inputs: number, frames: number, { weights, bias }: Layer, dilation: number) {
  const outputs = bias.length;
  const width = weights.length / (outputs * inputs);
  const reach = ((width - 1) / 2) * dilation;
  const out = new Float32Array(outputs * frames);
  for (let o = 0; o < outputs; o++) {
    const row = o * frames;
    out.fill(bias[o]!, row, row + frames);
    for (let c = 0; c < inputs; c++) {
      for (let k = 0; k < width; k++) {
        const w = weights[(o * inputs + c) * width + k]!;
        const shift = k * dilation - reach;
        const end = Math.min(frames, frames - shift);
        for (let t = Math.max(0, -shift); t < end; t++) out[row + t]! += w * input[c * frames + t + shift]!;
      }
    }
  }
  return out;
}

/** Kare başına konuşma olasılığı (0…1). */
export function speechProbability(features: Float32Array): Float32Array {
  const frames = features.length / FEATURES;
  const [first, second, third, last] = load() as [Layer, Layer, Layer, Layer];
  const input = new Float32Array(features.length);
  for (let t = 0; t < frames; t++) {
    for (let c = 0; c < FEATURES; c++) {
      input[c * frames + t] = (features[t * FEATURES + c]! - MODEL.mean[c]!) / MODEL.deviation[c]!;
    }
  }
  const hidden = first.bias.length;
  const x = convolve(input, FEATURES, frames, first, 1).map((v) => Math.max(0, v));
  const y = convolve(x, hidden, frames, second, 3);
  for (let i = 0; i < x.length; i++) x[i]! += Math.max(0, y[i]!);
  const z = convolve(x, hidden, frames, third, 9);
  for (let i = 0; i < x.length; i++) x[i]! += Math.max(0, z[i]!);
  return convolve(x, hidden, frames, last, 1).map((v) => 1 / (1 + Math.exp(-v)));
}
