import { describe, expect, it } from "vitest";
import { decodeSubtitle, isAllowedSubtitleHost, toVtt } from "./subtitles";

describe("subtitle helpers", () => {
  it("keeps UTF-8 text intact", () => {
    const bytes = new TextEncoder().encode("Türkçe don't ğüşi");
    expect(decodeSubtitle(bytes)).toBe("Türkçe don't ğüşi");
  });

  it("decodes Turkish Windows-1254 bytes", () => {
    const bytes = Uint8Array.from([0x54, 0xfc, 0x72, 0x6b, 0xe7, 0x65]);
    expect(decodeSubtitle(bytes)).toBe("Türkçe");
  });

  it("converts SRT to WebVTT", () => {
    const srt =
      "1\r\n00:00:01,000 --> 00:00:02,500\r\nMerhaba dünya\r\n\r\n2\r\n00:00:03,000 --> 00:00:04,000\r\ndon't\r\n";
    const vtt = toVtt(srt);
    expect(vtt.startsWith("WEBVTT")).toBe(true);
    expect(vtt).toContain("00:00:01.000 --> 00:00:02.500");
    expect(vtt).toContain("Merhaba dünya");
    expect(vtt).toContain("don't");
  });

  it("passes through an existing WebVTT file", () => {
    const vtt = "WEBVTT\n\n00:00.000 --> 00:01.000\nhi\n";
    expect(toVtt(vtt)).toBe(vtt);
  });

  it("validates allowed subtitle hostnames strictly", () => {
    expect(isAllowedSubtitleHost("https://sub.wyzie.io/file/123")).toBe(true);
    expect(isAllowedSubtitleHost("https://dl.opensubtitles.org/sub.srt")).toBe(true);
    expect(isAllowedSubtitleHost("http://sub.wyzie.io/file/123")).toBe(false);
    expect(isAllowedSubtitleHost("https://wyzie.io.evil.com/sub.srt")).toBe(false);
    expect(isAllowedSubtitleHost("https://127.0.0.1/secret")).toBe(false);
  });
});
