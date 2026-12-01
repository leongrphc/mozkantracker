import { describe, expect, it } from "vitest";
import { cueAt, cuesToVtt, parseSubtitleText, parseWebVTT } from "../vtt";

describe("vtt / subtitle parser", () => {
  it("parses WebVTT cues, strips tags and decodes entities", () => {
    const raw = `\uFEFFWEBVTT

00:00:01.000 --> 00:00:03.500 align:center
<i>Merhaba &amp; Hoş geldin</i>

00:00:04.000 --> 00:00:06.000
{\\an8}Don&apos;t stop &quot;now&quot;`;

    const cues = parseWebVTT(raw);
    expect(cues).toHaveLength(2);
    expect(cues[0]).toEqual({
      start: 1,
      end: 3.5,
      text: "Merhaba & Hoş geldin",
    });
    expect(cues[1]).toEqual({
      start: 4,
      end: 6,
      text: 'Don\'t stop "now"',
    });
  });

  it("parses SRT blocks with numeric cue IDs and comma decimals", () => {
    const srt = `1
00:01:02,250 --> 00:01:05,750
İlk satır
İkinci satır

2
00:01:10,000 --> 00:01:12,000
Üçüncü satır`;

    const cues = parseSubtitleText(srt);
    expect(cues).toHaveLength(2);
    expect(cues[0].start).toBeCloseTo(62.25);
    expect(cues[0].end).toBeCloseTo(65.75);
    expect(cues[0].text).toBe("İlk satır\nİkinci satır");
    expect(cues[1].start).toBe(70);
  });

  it("returns overlapping cues and empty string outside ranges", () => {
    const cues = parseSubtitleText(`
00:00:01.000 --> 00:00:05.000
Birinci

00:00:03.000 --> 00:00:06.000
İkinci`);

    expect(cueAt(cues, 0.5)).toBe("");
    expect(cueAt(cues, 2)).toBe("Birinci");
    expect(cueAt(cues, 4)).toBe("Birinci\nİkinci");
    expect(cueAt(cues, 7)).toBe("");
  });

  it("serializes cues back into parseable WebVTT", () => {
    const vtt = cuesToVtt([{ start: 1.5, end: 4.25, text: "Deneme" }]);
    expect(vtt).toContain("WEBVTT");
    expect(parseWebVTT(vtt)).toEqual([{ start: 1.5, end: 4.25, text: "Deneme" }]);
  });
});
