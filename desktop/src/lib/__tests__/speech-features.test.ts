import { describe, expect, it } from "vitest";
import { FEATURES, SAMPLE_RATE, speechFeatures, toStereo } from "../speech-features";
import { speechProbability } from "../speech-model";

const tone = (hz: number, gain = 0.3) =>
  Float32Array.from({ length: SAMPLE_RATE * 2 }, (_, i) => gain * Math.sin((2 * Math.PI * hz * i) / SAMPLE_RATE));
/** 20. karenin bant güçleri toplamı. */
const loudness = (features: Float32Array) =>
  features.subarray(20 * FEATURES, 20 * FEATURES + 16).reduce((a, b) => a + b, 0);

describe("speech features", () => {
  it("gives one row every 50 ms and finds the pitch", () => {
    const features = speechFeatures([tone(200)]);
    expect(features).toHaveLength(40 * FEATURES);
    expect(features[20 * FEATURES + 16]).toBeGreaterThan(0.9);
    // 200 Hz, 16 kHz'te 80 örneklik bir periyottur.
    expect(2 ** features[20 * FEATURES + 17]! * 100).toBeCloseTo(80, 0);
  });

  it("keeps the middle of the stereo image and drops the sides", () => {
    const voice = tone(300);
    const middle = loudness(speechFeatures([voice, voice]));
    const sides = loudness(speechFeatures([voice, voice.map((v) => -v)]));
    expect(middle).toBeGreaterThan(sides + 10);
  });

  it("hears dialogue that only the centre channel of 5.1 carries", () => {
    const quiet = new Float32Array(SAMPLE_RATE * 2);
    const surround = [quiet, quiet, tone(300), quiet, quiet, quiet];
    expect(loudness(speechFeatures(toStereo(surround)))).toBeGreaterThan(loudness(speechFeatures([quiet])) + 10);
    expect(toStereo([quiet, quiet])).toHaveLength(2);
  });

  it("does not call silence speech", () => {
    const p = speechProbability(speechFeatures([new Float32Array(SAMPLE_RATE * 5)]));
    expect(p).toHaveLength(100);
    expect(Math.max(...p.subarray(20, 80))).toBeLessThan(0.35);
  });
});
