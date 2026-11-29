import { describe, expect, it } from "vitest";
import { isComplete, resumeTime } from "./playback";

describe("playback helpers", () => {
  it("detects completed playback", () => {
    expect(isComplete(null)).toBe(false);
    expect(isComplete({ time: 10, duration: 1000, updatedAt: 0 })).toBe(false);
    expect(isComplete({ time: 960, duration: 1000, updatedAt: 0 })).toBe(true);
    expect(isComplete({ time: 950, duration: 1000, updatedAt: 0 })).toBe(true);
  });

  it("resumes a few seconds earlier", () => {
    expect(resumeTime(null)).toBe(0);
    expect(resumeTime({ time: 0, duration: 1000, updatedAt: 0 })).toBe(0);
    expect(resumeTime({ time: 500, duration: 1000, updatedAt: 0 })).toBe(495);
    expect(resumeTime({ time: 990, duration: 1000, updatedAt: 0 })).toBe(0);
  });
});
