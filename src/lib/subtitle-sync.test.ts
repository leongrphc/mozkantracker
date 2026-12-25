import { describe, expect, it } from "vitest";
import { NO_SYNC, nudge, REACTION, subtitleTime, syncToLine } from "../../shared/subtitle-sync";

describe("subtitle sync", () => {
  it("delays with a positive offset", () => {
    const sync = nudge(nudge(NO_SYNC, 0.5), 0.1);
    expect(sync.offset).toBe(0.6);
    expect(subtitleTime(sync, 100)).toBeCloseTo(99.4);
  });

  it("lines the tapped cue up with the moment it was heard", () => {
    const sync = syncToLine(NO_SYNC, 63.25, 60);
    expect(sync.offset).toBeCloseTo(3.25 - REACTION);
    expect(subtitleTime(sync, 63.25 - REACTION)).toBeCloseTo(60);
  });

  it("fixes a frame rate difference from two distant lines", () => {
    // 25 karelik altyazı, 23,976 karelik video: altyazı gittikçe öne geçer.
    const scale = 25 / 23.976;
    const video = (cue: number) => cue * scale + 2;
    let sync = syncToLine(NO_SYNC, video(100) + REACTION, 100);
    expect(sync.scale).toBe(1);
    sync = syncToLine(sync, video(1300) + REACTION + 0.4, 1300);
    expect(sync.scale).toBeCloseTo(scale, 5);
    expect(subtitleTime(sync, video(5000))).toBeCloseTo(5000, 0);
  });

  it("does not invent a speed difference from close or matching lines", () => {
    let sync = syncToLine(NO_SYNC, 110, 100);
    sync = syncToLine(sync, 140, 120);
    expect(sync.scale).toBe(1);
    sync = syncToLine(syncToLine(NO_SYNC, 105, 100), 1005.5, 1000);
    expect(sync.scale).toBe(1);
  });
});
