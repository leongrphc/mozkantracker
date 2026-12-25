import { describe, expect, it } from "vitest";
import { MediaClock } from "./media-clock";

/** Videoyu benzetir: `every` saniyede bir konum bildirir. */
function watch(clock: MediaClock, opts: { from: number; seconds: number; every: number; rate?: number; coarse?: boolean; at?: number }) {
  const { from, seconds, every, rate = 1, coarse = false, at = 0 } = opts;
  for (let t = 0; t <= seconds; t += every) {
    const time = from + t * rate;
    clock.report(coarse ? Math.floor(time) : time, coarse, at + t * 1000);
  }
  return { media: from + seconds * rate, at: at + seconds * 1000 };
}

describe("MediaClock", () => {
  it("fills the gaps between reports", () => {
    const clock = new MediaClock();
    const end = watch(clock, { from: 100, seconds: 20, every: 5 });
    expect(clock.auto).toBe(true);
    expect(clock.now(end.at + 2_300)).toBeCloseTo(end.media + 2.3, 2);
  });

  it("narrows whole-second reports down to the real position", () => {
    const clock = new MediaClock();
    const end = watch(clock, { from: 10.4, seconds: 30, every: 1.1, coarse: true });
    expect(Math.abs(clock.now(end.at) - end.media)).toBeLessThan(0.5);
  });

  it("stops on pause and does not mistake a seek for playback", () => {
    const clock = new MediaClock();
    clock.report(50, false, 0);
    clock.play(0);
    clock.pause(2_000);
    expect(clock.now(60_000)).toBeCloseTo(52);
    clock.report(900, false, 61_000);
    expect(clock.playing).toBe(false);
    expect(clock.now(70_000)).toBe(900);
  });

  it("follows seeks while playing", () => {
    const clock = new MediaClock();
    watch(clock, { from: 0, seconds: 10, every: 1 });
    clock.seek(500, 10_500);
    expect(clock.now(11_500)).toBeCloseTo(501);
    clock.report(200, false, 12_000);
    expect(clock.now(12_000)).toBe(200);
  });

  it("freezes when the source goes silent, but never in manual mode", () => {
    const auto = new MediaClock();
    watch(auto, { from: 0, seconds: 5, every: 1 });
    expect(auto.now(60_000)).toBeLessThanOrEqual(12.01);
    const manual = new MediaClock();
    manual.seek(30, 0);
    manual.play(0);
    expect(manual.now(60_000)).toBeCloseTo(90);
  });

  it("detects playback speed that the source does not announce", () => {
    const clock = new MediaClock();
    const end = watch(clock, { from: 0, seconds: 20, every: 5, rate: 1.5 });
    expect(clock.now(end.at + 4_000)).toBeCloseTo(end.media + 6, 1);
  });
});
