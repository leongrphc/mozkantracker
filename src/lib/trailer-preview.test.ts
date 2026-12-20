import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearTrailerCache,
  fetchTrailerKey,
  previewEmbedUrl,
  previewPanelBox,
  setTrailerSoundPreferred,
  soundAutoplayAllowed,
  trailerSoundPreferred,
  youtubeCommand,
  trailerVideosUrl,
  youtubePlayerState,
} from "./trailer-preview";

const ok = (results: unknown[]) =>
  Promise.resolve(new Response(JSON.stringify({ results }), { status: 200 }));

const yt = (key: string, type = "Trailer", lang = "en") => ({
  key,
  site: "YouTube",
  type,
  official: true,
  name: key,
  iso_639_1: lang,
});

afterEach(() => clearTrailerCache());

describe("trailer preview", () => {
  it("asks the proxy for TMDB videos in Turkish, English and no language", () => {
    const url = new URL(trailerVideosUrl("tv", 1399), "https://x");
    expect(url.pathname).toBe("/api/tmdb");
    expect(url.searchParams.get("path")).toBe("/tv/1399/videos");
    expect(url.searchParams.get("include_video_language")).toBe("tr,en,null");
  });

  it("picks the best YouTube trailer and fetches each title once", async () => {
    const fetcher = vi.fn(() => ok([yt("teaser", "Teaser"), yt("tr-trailer", "Trailer", "tr"), yt("en-trailer")]));
    expect(await fetchTrailerKey("movie", 550, fetcher)).toBe("tr-trailer");
    expect(await fetchTrailerKey("movie", 550, fetcher)).toBe("tr-trailer");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("remembers titles without a trailer but retries after a failed request", async () => {
    const none = vi.fn(() => ok([{ ...yt("vimeo"), site: "Vimeo" }]));
    expect(await fetchTrailerKey("movie", 1, none)).toBeNull();
    expect(await fetchTrailerKey("movie", 1, none)).toBeNull();
    expect(none).toHaveBeenCalledTimes(1);

    const flaky = vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status: 429 }))
      .mockImplementationOnce(() => ok([yt("later")]));
    expect(await fetchTrailerKey("tv", 2, flaky)).toBeNull();
    expect(await fetchTrailerKey("tv", 2, flaky)).toBe("later");
    expect(flaky).toHaveBeenCalledTimes(2);
  });

  it("embeds a muted player without controls or looping that reports its state", () => {
    const url = new URL(previewEmbedUrl("abc123", "https://watch.mozkan.com.tr"));
    expect(url.origin).toBe("https://www.youtube-nocookie.com");
    expect(url.pathname).toBe("/embed/abc123");
    expect(url.searchParams.get("mute")).toBe("1");
    expect(url.searchParams.get("autoplay")).toBe("1");
    expect(url.searchParams.get("controls")).toBe("0");
    // Döngü kota yer: video bir kez oynar.
    expect(url.searchParams.has("loop")).toBe(false);
    expect(url.searchParams.get("enablejsapi")).toBe("1");
    expect(url.searchParams.get("origin")).toBe("https://watch.mozkan.com.tr");
  });

  it("reads the playing state from YouTube's postMessage events", () => {
    expect(youtubePlayerState('{"event":"onStateChange","info":1}')).toBe(1);
    expect(youtubePlayerState('{"event":"infoDelivery","info":{"playerState":1,"currentTime":5}}')).toBe(1);
    expect(youtubePlayerState({ event: "infoDelivery", info: { playerState: 3 } })).toBe(3);
    expect(youtubePlayerState('{"event":"infoDelivery","info":{"currentTime":5}}')).toBeNull();
    expect(youtubePlayerState('{"event":"onReady"}')).toBeNull();
    expect(youtubePlayerState("not json")).toBeNull();
    expect(youtubePlayerState(null)).toBeNull();
  });

  it("opens the panel 1.5x the card, 16:9, centred on the card and kept on screen", () => {
    const viewport = { width: 1400, height: 900 };
    const mid = previewPanelBox({ left: 600, top: 400, width: 260, height: 146 }, viewport);
    expect(mid.width).toBe(390);
    expect(mid.height).toBeCloseTo(219.375);
    expect(mid.left + mid.width / 2).toBe(730);
    expect(mid.top + mid.height / 2).toBe(473);

    // Dar afiş kartı en az 340 px açılır.
    expect(previewPanelBox({ left: 600, top: 300, width: 180, height: 270 }, viewport).width).toBe(340);

    // Sol kenardaki kart ekranın içine kaydırılır, sağ kenar da taşmaz.
    expect(previewPanelBox({ left: 0, top: 400, width: 260, height: 146 }, viewport).left).toBe(12);
    const right = previewPanelBox({ left: 1200, top: 400, width: 260, height: 146 }, viewport);
    expect(right.left + right.width).toBe(1388);
    // Üstteki kart da aşağı kaydırılır.
    expect(previewPanelBox({ left: 600, top: -50, width: 260, height: 146 }, viewport).top).toBe(12);
  });

  it("never opens wider than the screen allows", () => {
    const box = previewPanelBox({ left: 10, top: 100, width: 300, height: 169 }, { width: 360, height: 700 });
    expect(box.width).toBe(336);
    expect(box.left).toBe(12);
  });

  it("plays with sound by default and remembers when the user turns it off", () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    };
    expect(trailerSoundPreferred(storage)).toBe(true);
    setTrailerSoundPreferred(false, storage);
    expect(trailerSoundPreferred(storage)).toBe(false);
    setTrailerSoundPreferred(true, storage);
    expect(trailerSoundPreferred(storage)).toBe(true);
    // Depolama kapalıysa (gizli sekme) varsayılan geçerli olur.
    const broken = { getItem: () => { throw new Error("denied"); } };
    expect(trailerSoundPreferred(broken)).toBe(true);
  });

  it("unmutes on its own only after the user has interacted with the page", () => {
    const nav = (hasBeenActive?: boolean) =>
      (hasBeenActive === undefined ? {} : { userActivation: { hasBeenActive } }) as Navigator;
    expect(soundAutoplayAllowed(nav(true))).toBe(true);
    expect(soundAutoplayAllowed(nav(false))).toBe(false);
    expect(soundAutoplayAllowed(nav())).toBe(false);
  });

  it("speaks YouTube's command protocol", () => {
    expect(JSON.parse(youtubeCommand("unMute"))).toEqual({ event: "command", func: "unMute", args: [] });
    expect(JSON.parse(youtubeCommand("setVolume", [60]))).toEqual({ event: "command", func: "setVolume", args: [60] });
  });
});
