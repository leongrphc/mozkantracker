import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FULLSCREEN_TRACK_LABEL,
  embeddedTextTracks,
  enterNativeFullscreen,
  nativeAudioTracks,
  selectNativeAudioTrack,
  shiftCues,
  syncFullscreenTrack,
} from "./native-media";

/** TextTrack'in testte gereken kadarı. */
function fakeTrack(label: string, kind = "subtitles", language = "") {
  const cues: { startTime: number; endTime: number; text: string }[] = [];
  return {
    label,
    kind,
    language,
    mode: "disabled" as TextTrackMode,
    get cues() {
      return cues as unknown as TextTrackCueList;
    },
    addCue: (c: { startTime: number; endTime: number; text: string }) => cues.push(c),
    removeCue: (c: unknown) => cues.splice(cues.indexOf(c as never), 1),
  };
}

function fakeVideo(tracks: ReturnType<typeof fakeTrack>[], extra: Record<string, unknown> = {}) {
  return {
    textTracks: tracks,
    readyState: 1,
    addTextTrack: vi.fn((kind: string, label: string, language: string) => {
      const t = fakeTrack(label, kind, language);
      tracks.push(t);
      return t;
    }),
    ...extra,
  } as unknown as HTMLVideoElement;
}

beforeEach(() => {
  vi.stubGlobal(
    "VTTCue",
    class {
      constructor(
        public startTime: number,
        public endTime: number,
        public text: string,
      ) {}
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("native media helpers", () => {
  it("ignores the page's own fullscreen track and metadata tracks", () => {
    const tr = fakeTrack("Türkçe", "subtitles", "tr");
    const cc = fakeTrack("CC1", "captions", "en");
    const video = fakeVideo([fakeTrack(FULLSCREEN_TRACK_LABEL), fakeTrack("id3", "metadata"), tr, cc]);
    expect(embeddedTextTracks(video)).toEqual([tr, cc]);
  });

  it("shifts cues by the subtitle delay and drops ones that end before zero", () => {
    expect(
      shiftCues(
        [
          { start: 1, end: 2, text: "a" },
          { start: 5, end: 6, text: "b" },
          { start: 7, end: 8, text: "  " },
        ],
        { offset: -3, scale: 1 },
      ),
    ).toEqual([{ start: 2, end: 3, text: "b" }]);
  });

  it("writes cues to one reusable track, shown only in native fullscreen", () => {
    const tracks: ReturnType<typeof fakeTrack>[] = [];
    const video = fakeVideo(tracks);

    syncFullscreenTrack(video, [{ start: 1, end: 2, text: "Merhaba" }], { offset: 0.5, scale: 1 }, false);
    expect(tracks).toHaveLength(1);
    expect(tracks[0]!.mode).toBe("hidden");
    expect(Array.from(tracks[0]!.cues as unknown as { startTime: number; text: string }[])).toMatchObject([
      { startTime: 1.5, text: "Merhaba" },
    ]);

    syncFullscreenTrack(video, [{ start: 3, end: 4, text: "Selam" }], { offset: 0, scale: 1 }, true);
    expect(video.addTextTrack).toHaveBeenCalledTimes(1);
    expect(tracks[0]!.mode).toBe("showing");
    expect((tracks[0]!.cues as unknown as unknown[]).length).toBe(1);
  });

  it("switches native audio tracks and enters fullscreen only once metadata is loaded", () => {
    const audio = [
      { enabled: true, label: "English", language: "en" },
      { enabled: false, label: "Türkçe", language: "tr" },
    ];
    const enter = vi.fn();
    const video = fakeVideo([], {
      audioTracks: Object.assign(audio, { addEventListener() {}, removeEventListener() {} }),
      webkitEnterFullscreen: enter,
    });
    selectNativeAudioTrack(video, 1);
    expect(nativeAudioTracks(video).map((t) => t.enabled)).toEqual([false, true]);

    expect(enterNativeFullscreen(video)).toBe(true);
    expect(enter).toHaveBeenCalledOnce();
    expect(enterNativeFullscreen(fakeVideo([], { readyState: 0, webkitEnterFullscreen: enter }))).toBe(false);
    expect(enterNativeFullscreen(fakeVideo([]))).toBe(false);
  });
});
