import { describe, expect, it } from "vitest";
import { playerSources, withExtraSource } from "./player";
import { embedUrl, readPlayerEvent, seekMessage } from "./player-events";

describe("player events", () => {
  it("reads every source that reports time", () => {
    expect(readPlayerEvent("cinesrc", { type: "cinesrc:timeupdate", currentTime: 12.5, duration: 100 }))
      .toMatchObject({ kind: "time", time: 12.5, duration: 100, coarse: false });
    expect(readPlayerEvent("vidsrc-party", { type: "PLAYER_EVENT", data: { event: "timeupdate", currentTime: 5, duration: 0 } }))
      .toMatchObject({ kind: "time", time: 5, duration: undefined, coarse: true });
    expect(readPlayerEvent("vidnest", { source: "vidnest-player", event: "seeked", currentTime: 9, duration: 90 }))
      .toMatchObject({ kind: "seeked", time: 9, coarse: true });
    expect(readPlayerEvent("vidlink", { type: "PLAYER_EVENT", data: { event: "pause", currentTime: 7.25 } }))
      .toMatchObject({ kind: "pause", time: 7.25 });
    expect(readPlayerEvent("vidfast", { type: "PLAYER_EVENT", data: { event: "playerstatus", currentTime: 3 } }))
      .toMatchObject({ kind: "time", time: 3 });
  });

  it("takes the exact time of the title being watched from VidSrc", () => {
    const entry = (watched: number, last_updated: number) => ({ progress: { watched, duration: 8180.7 }, last_updated });
    expect(readPlayerEvent("vidsrc-party", { type: "MEDIA_DATA", data: { 1: entry(999, 10), 603: entry(5.02, 20) } }))
      .toEqual({ kind: "time", time: 5.02, duration: 8180.7 });
  });

  it("ignores anything it does not know", () => {
    for (const data of [null, "x", [], {}, { type: "PLAYER_EVENT" }, { type: "PLAYER_EVENT", data: { event: "constructor" } }, { source: "vidnext-player", event: "ready" }]) {
      for (const id of ["cinesrc", "vidsrc-party", "vidnest", "vidlink", "vidfast", "2embed"])
        expect(readPlayerEvent(id, data)).toBeNull();
    }
    expect(readPlayerEvent("cinesrc", { type: "cinesrc:timeupdate", currentTime: NaN })).toMatchObject({ time: undefined });
  });

  it("matches the sources marked as reporting events", () => {
    const sources = playerSources({ tmdbId: 603, type: "movie" });
    const reporting = sources.filter((s) => s.events).map((s) => s.id);
    expect(reporting).toEqual(["cinesrc", "vidsrc-party", "vidnest", "vidlink", "vidfast"]);
    // Konuma gidemeyen tek kaynak VidLink; ona kaldığı yer adresle verilir.
    expect(reporting.filter((id) => !seekMessage(id, 10))).toEqual(["vidlink"]);
    const vidlink = sources.find((s) => s.id === "vidlink")!;
    expect(embedUrl(vidlink, { ownSubtitles: false, startAt: 61.7 })).toContain("startAt=61");
  });

  it("inserts an extra source between sandboxed and ad sources", () => {
    const base = playerSources({ tmdbId: 603, type: "movie" });
    const extra = {
      id: "dizipal",
      name: "Dizipal",
      origin: "https://dizipalorjinal37.com",
      src: "https://dizipalorjinal37.com/bolumler/x-s1b1",
      sandbox: false,
      events: false,
      ads: false,
      auto: false,
      external: true,
    };
    expect(withExtraSource(base, null)).toBe(base);
    const ids = withExtraSource(base, extra).map((s) => s.id);
    expect(ids.indexOf("dizipal")).toBeGreaterThan(ids.indexOf("embedwave"));
    expect(ids.indexOf("dizipal") + 1).toBe(ids.indexOf("vidsrc-to"));
  });

  it("turns the source's own subtitles off only when ours are on", () => {
    const party = playerSources({ tmdbId: 603, type: "movie", subtitleUrl: "https://x.test/a.vtt" })[1];
    expect(embedUrl(party, { ownSubtitles: false, startAt: 0 })).toBe(party.src);
    expect(embedUrl(party, { ownSubtitles: true, startAt: 0 })).toBe("https://vidsrc.party/embed/movie/603");
  });
});
