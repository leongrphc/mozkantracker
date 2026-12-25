import { describe, expect, it } from "vitest";
import { curveFromCues, findMatch, fitsAudio, FRAMES_PER_SECOND, SpeechCurve, type Match } from "../auto-sync";
import type { SubtitleCue } from "../vtt";

function random(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** Film gibi dağılmış satırlar: arka arkaya replikler ve uzun sessizlikler. */
function script(minutes: number, seed = 1): SubtitleCue[] {
  const rnd = random(seed);
  const cues: SubtitleCue[] = [];
  let t = 20;
  while (t < minutes * 60) {
    const length = 0.8 + rnd() * 3;
    cues.push({ start: t, end: t + length, text: `Replik ${cues.length}` });
    t += length + (rnd() < 0.2 ? 6 + rnd() * 25 : 0.1 + rnd() * 2);
  }
  return cues;
}

const moved = (cues: SubtitleCue[], offset: number, scale = 1) =>
  cues.map((c) => ({ ...c, start: (c.start - offset) / scale, end: (c.end - offset) / scale }));

/** Gürültülü bir ses eğrisi: satırların bir kısmı duyulmaz, araya müzik girer. */
function heard(cues: SubtitleCue[], from: number, to: number, seed = 7) {
  const rnd = random(seed);
  const frames = new Float32Array((to - from) * FRAMES_PER_SECOND);
  for (let i = 0; i < frames.length; i++) frames[i] = rnd() * 0.5;
  for (const c of cues) {
    if (rnd() < 0.2) continue;
    for (let i = Math.round((c.start - from) * FRAMES_PER_SECOND); i < (c.end - from) * FRAMES_PER_SECOND; i++) {
      if (i >= 0 && i < frames.length && rnd() < 0.85) frames[i]! += 0.5;
    }
  }
  const curve = new SpeechCurve();
  curve.add(from, frames);
  return curve;
}

const at = (m: Match | null, t: number) => m && m.sync.offset + t * m.sync.scale;

describe("auto sync", () => {
  const film = script(110);

  it.each([0, 2.4, -7.75, 41])("finds a shift of %s s from five minutes of sound", (offset) => {
    const match = findMatch(moved(film, offset), heard(film, 600, 900));
    expect(match!.sync.scale).toBe(1);
    expect(match!.sync.offset).toBeCloseTo(offset, 0);
    expect(Math.abs(match!.sync.offset - offset)).toBeLessThan(0.2);
  });

  it("finds a frame rate difference", () => {
    const pal = 25 / 23.976;
    const match = findMatch(moved(film, 1.5, pal), heard(film, 2400, 3000));
    expect(match!.sync.scale).toBeCloseTo(pal, 5);
    expect(Math.abs(at(match, (2700 - 1.5) / pal)! - 2700)).toBeLessThan(0.3);
  });

  it("matches a subtitle against the same film in another language", () => {
    const rnd = random(3);
    const english = film
      .filter(() => rnd() > 0.15)
      .map((c) => ({ ...c, start: c.start + rnd() * 0.3, end: c.end - rnd() * 0.4 }));
    const match = findMatch(moved(film, -3.2), curveFromCues(english));
    expect(Math.abs(match!.sync.offset + 3.2)).toBeLessThan(0.3);
    expect(match!.score).toBeGreaterThan(0.5);
  });

  it("needs a minute of sound", () => {
    expect(findMatch(film, heard(film, 600, 640))).toBeNull();
  });

  it("accepts the right subtitle and refuses one of another film", () => {
    expect(fitsAudio(findMatch(film, heard(film, 600, 900))!)).toBe(true);
    for (let seed = 20; seed < 40; seed++) {
      expect(fitsAudio(findMatch(script(110, seed), heard(film, 600, 900))!)).toBe(false);
    }
  });
});
