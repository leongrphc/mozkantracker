import { beforeEach, describe, expect, it } from "vitest";
import type { StreamVariant, SubtitleTrack } from "../tauri-api";
import {
  applyPlaybackProfile,
  getAudioPref,
  getMediaLangMemory,
  getPlaybackProfile,
  getSecondarySubLangPref,
  getSubtitleLangPref,
  markSourceFailed,
  markSourceWorking,
  pickBestAudioTrackIndex,
  pickBestSubtitleIndex,
  setMediaLangMemory,
  sortSources,
} from "../player-prefs";

function makeMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (k) => store.get(k) ?? null,
    key: (i) => Array.from(store.keys())[i] ?? null,
    removeItem: (k) => {
      store.delete(k);
    },
    setItem: (k, v) => {
      store.set(k, v);
    },
  };
}

const sub = (label: string, language: string): SubtitleTrack => ({
  file: `https://example.com/${label}.vtt`,
  label,
  language,
  default: false,
});

const variant = (label: string, host: string, subtitles: SubtitleTrack[] = []): StreamVariant => ({
  label,
  streamUrl: `https://${host}/master.m3u8`,
  referer: "",
  quality: "1080p",
  isHls: true,
  subtitles,
});

describe("player-prefs", () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, "localStorage", {
      value: makeMemoryStorage(),
      configurable: true,
    });
  });

  it("skips forced Turkish subtitles in favor of full Turkish subtitles", () => {
    const subs = [
      sub("Turkish Forced", "tr"),
      sub("English", "en"),
      sub("Türkçe", "tr"),
    ];
    expect(pickBestSubtitleIndex(subs, "tr")).toBe(2);
    expect(pickBestSubtitleIndex(subs, "en")).toBe(1);
    expect(pickBestSubtitleIndex(subs, "off")).toBe(-1);
  });

  it("falls back cleanly with auto preference", () => {
    const subs = [sub("English Forced", "en"), sub("Deutsch", "de")];
    expect(pickBestSubtitleIndex(subs, "auto")).toBe(1);
    expect(pickBestSubtitleIndex([], "tr")).toBe(-1);
  });

  it("sorts dub vs sub preferences and demotes failed sources until recovered", () => {
    const sSub = variant("FilmModu · Altyazılı", "cdn1.example.com", [sub("Türkçe", "tr")]);
    const sDub = variant("FilmModu · Türkçe Dublaj", "cdn2.example.com");

    expect(sortSources([sSub, sDub], "dub")[0].label).toContain("Dublaj");
    expect(sortSources([sDub, sSub], "sub")[0].label).toContain("Altyazılı");

    markSourceFailed(sDub);
    expect(sortSources([sDub, sSub], "dub")[0].label).toContain("Altyazılı");

    markSourceWorking(sDub);
    expect(sortSources([sSub, sDub], "dub")[0].label).toContain("Dublaj");
  });

  it("picks best audio track based on pref and original language", () => {
    const tracks = [
      { name: "Spanish", lang: "es" },
      { name: "English", lang: "en" },
      { name: "Türkçe", lang: "tr" },
    ];
    expect(pickBestAudioTrackIndex(tracks, "sub", "en")).toBe(1);
    expect(pickBestAudioTrackIndex(tracks, "dub", "en")).toBe(2);
    expect(pickBestAudioTrackIndex(tracks, "sub", "tr")).toBe(2);
    expect(pickBestAudioTrackIndex(tracks, "sub", "ja")).toBe(1);
  });

  it("applies playback profiles and stores per-media language memory", () => {
    expect(getAudioPref()).toBe("sub");
    expect(getPlaybackProfile()).toBe("orig_tr");

    applyPlaybackProfile("dual_tr_en");
    expect(getPlaybackProfile()).toBe("dual_tr_en");
    expect(getSubtitleLangPref()).toBe("tr");
    expect(getSecondarySubLangPref()).toBe("en");

    applyPlaybackProfile("tr_dub");
    expect(getAudioPref()).toBe("dub");
    expect(getSubtitleLangPref()).toBe("off");

    setMediaLangMemory("tv:1399", { audioPref: "dub", subLang: "off" });
    expect(getMediaLangMemory("tv:1399")).toEqual({ audioPref: "dub", subLang: "off" });
  });
});
