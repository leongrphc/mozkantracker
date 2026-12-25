import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  curveFromCues,
  findMatch,
  fitsAudio,
  fitsReference,
  FRAMES_PER_SECOND,
  isCertain,
  syncGap,
  TOLERANCE,
  SpeechCurve,
} from "@/lib/auto-sync";
import { readSubtitleSync, writeSubtitleSync } from "@/lib/player-prefs";
import { SAMPLE_RATE, speechFeatures, toStereo } from "@/lib/speech-features";
import { speechProbability } from "@/lib/speech-model";
import { parseSubtitleText, type SubtitleCue } from "@/lib/vtt";
import { NO_SYNC, nudge, syncToLine, type SubtitleSync } from "../../../../shared/subtitle-sync";

/** Vekil, konuşma verisi yokken bu aralıkla yoklanır. */
const POLL_MS = 2_000;
/** Oynatma başladıktan sonra bu kadar sürede ses gelmediyse kaynak desteklemiyor demektir. */
const GIVE_UP_MS = 30_000;

/** Akışın vekildeki ses ucu; vekilden geçmeyen akışta (MP4 dosyası, çevrimdışı) null. */
export function speechUrl(streamUrl: string | undefined): string | null {
  if (!streamUrl) return null;
  try {
    const url = new URL(streamUrl);
    if (url.hostname !== "127.0.0.1" || url.pathname !== "/proxy") return null;
    url.pathname = "/speech";
    return url.href;
  } catch {
    return null;
  }
}

async function decode(bytes: ArrayBuffer): Promise<Float32Array> {
  const audio = await new OfflineAudioContext(1, 1, SAMPLE_RATE).decodeAudioData(bytes);
  const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i));
  return speechProbability(speechFeatures(toStereo(channels)));
}

export interface Speech {
  curve: SpeechCurve;
  /** Eğriye her ekleme yapıldığında artar. */
  version: number;
  available: boolean;
  /** Şimdiye dek dinlenen süre. */
  minutes: number;
}

/** Oynatıcının indirdiği parçaların sesini vekilden alıp konuşma eğrisine çevirir. */
export function useSpeech(streamUrl: string | undefined, enabled: boolean, playing: boolean): Speech {
  const url = speechUrl(streamUrl);
  const curve = useMemo(() => {
    void url;
    return new SpeechCurve();
  }, [url]);
  const [version, setVersion] = useState(0);
  const [heard, setHeard] = useState(0);
  const [silentFor, setSilentFor] = useState<string | null>(null);

  useEffect(() => {
    if (!url || !enabled) return;
    let alive = true;
    let timer = 0;
    let first = true;
    setHeard(curve.covered);
    const poll = async () => {
      let wait = POLL_MS;
      try {
        const res = await fetch(first ? `${url}&fresh=1` : url);
        first = false;
        if (res.status === 200) {
          const body = await res.arrayBuffer();
          const start = new DataView(body).getFloat64(0, true);
          const frames = await decode(body.slice(8));
          if (!alive) return;
          curve.add(start, frames);
          setVersion((v) => v + 1);
          setHeard(curve.covered);
          setSilentFor(null);
          wait = 0;
        }
      } catch {
        // Çözülemeyen bir parça ötekileri engellemesin.
      }
      if (alive) timer = window.setTimeout(() => void poll(), wait);
    };
    void poll();
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [url, enabled, curve]);

  useEffect(() => {
    if (!url || !enabled || !playing) return;
    const timer = window.setTimeout(() => {
      if (curve.covered === 0) setSilentFor(url);
    }, GIVE_UP_MS);
    return () => window.clearTimeout(timer);
  }, [url, enabled, playing, curve]);

  return { curve, version, available: url !== null && silentFor !== url, minutes: heard / FRAMES_PER_SECOND / 60 };
}

/** Kaynağın kendi altyazıları: dışarıdan gelen altyazı için zamanlama örneği. */
export function useReferenceCurves(files: string[], enabled: boolean): SpeechCurve[] {
  const key = files.slice(0, 2).join("\n");
  const [loaded, setLoaded] = useState<{ key: string; curves: SpeechCurve[] }>({ key: "", curves: [] });
  useEffect(() => {
    if (!enabled || !key) return;
    const ctrl = new AbortController();
    void Promise.all(
      key.split("\n").map((file) =>
        fetch(file, { signal: ctrl.signal })
          .then((res) => (res.ok ? res.text() : ""))
          .then(parseSubtitleText)
          .catch((): SubtitleCue[] => []),
      ),
    ).then((lists) => {
      if (ctrl.signal.aborted) return;
      setLoaded({ key, curves: lists.filter((cues) => cues.length > 50).map(curveFromCues) });
    });
    return () => ctrl.abort();
  }, [enabled, key]);
  return useMemo(() => (loaded.key === key && enabled ? loaded.curves : []), [loaded, key, enabled]);
}

export type SyncState = "waiting" | "synced" | "manual";

interface Options {
  /** Yapım + kaynak + altyazı; boşsa ayar hatırlanmaz. */
  id: string;
  cues: SubtitleCue[];
  speech: Speech;
  references: SpeechCurve[];
  auto: boolean;
  videoRef: RefObject<HTMLVideoElement | null>;
  onAutoSync?: (moved: number) => void;
}

export interface SubtitleSyncControl {
  sync: SubtitleSync;
  state: SyncState;
  move: (delta: number) => SubtitleSync;
  tapLine: (cue: SubtitleCue) => void;
  /** Elle yapılanı bırakıp otomatiğe (kapalıysa sıfıra) döner. */
  release: () => void;
}

interface Held {
  id: string;
  sync: SubtitleSync;
  state: SyncState;
}

const initial = (id: string): Held => {
  const saved = readSubtitleSync(id);
  return { id, sync: saved?.sync ?? NO_SYNC, state: saved?.manual ? "manual" : "waiting" };
};

export function useSubtitleSync({ id, cues, speech, references, auto, videoRef, onAutoSync }: Options): SubtitleSyncControl {
  const [stored, setHeld] = useState<Held>(() => initial(id));
  let held = stored;
  if (held.id !== id) {
    held = initial(id);
    setHeld(held);
  }

  // Gömülü altyazı her saniye yeniden okunur; hesap yalnızca yeni ses gelince yapılır.
  const latest = useRef({ cues, held, onAutoSync });
  useEffect(() => {
    latest.current = { cues, held, onAutoSync };
  });

  const set = useCallback((next: Held) => {
    latest.current.held = next;
    writeSubtitleSync(next.id, { sync: next.sync, manual: next.state === "manual" });
    setHeld(next);
  }, []);

  const { curve, version } = speech;
  const candidate = useRef<{ id: string; sync: SubtitleSync } | null>(null);
  const lastRun = useRef({ id: "", at: 0 });
  const manual = held.state === "manual";
  const hasCues = cues.length > 0;

  const apply = useCallback(
    (sync: SubtitleSync) => {
      const { held: current, onAutoSync: notify } = latest.current;
      const now = videoRef.current?.currentTime ?? 0;
      const gap = syncGap(current.sync, sync, now);
      if (gap <= TOLERANCE) {
        if (current.state !== "synced") set({ ...current, state: "synced" });
        return;
      }
      set({ id: current.id, sync, state: "synced" });
      notify?.(gap);
    },
    [set, videoRef],
  );

  useEffect(() => {
    if (!auto || manual || !hasCues) return;
    for (const reference of references) {
      const match = findMatch(latest.current.cues, reference);
      if (match && fitsReference(match)) {
        apply(match.sync);
        return;
      }
    }
  }, [auto, manual, hasCues, references, id, apply]);

  useEffect(() => {
    if (!auto || manual || !hasCues || version === 0) return;
    // Oturduktan sonra seyrek denetim yeter (reklam arası, farklı kurgu, hız farkı).
    const { state } = latest.current.held;
    const pause = lastRun.current.id !== id ? 0 : state === "synced" ? 20_000 : 3_000;
    const wait = Math.max(300, lastRun.current.at + pause - Date.now());
    const timer = window.setTimeout(() => {
      lastRun.current = { id, at: Date.now() };
      const now = videoRef.current?.currentTime ?? 0;
      const match = findMatch(latest.current.cues, curve, { from: now - 480, to: now + 240 });
      if (!match || !fitsAudio(match)) {
        candidate.current = null;
        return;
      }
      // Kanıt çok güçlü değilse art arda iki ölçüm aynı yeri göstermeli.
      const before = candidate.current;
      candidate.current = { id, sync: match.sync };
      const agrees = before?.id === id && syncGap(before.sync, match.sync, now) <= TOLERANCE;
      if (isCertain(match) || agrees) apply(match.sync);
    }, wait);
    return () => window.clearTimeout(timer);
  }, [auto, manual, hasCues, version, id, curve, apply, videoRef]);

  const move = useCallback(
    (delta: number) => {
      const { held: current } = latest.current;
      const sync = nudge(current.sync, delta);
      set({ id: current.id, sync, state: "manual" });
      return sync;
    },
    [set],
  );
  const tapLine = useCallback(
    (cue: SubtitleCue) => {
      const { held: current } = latest.current;
      const sync = syncToLine(current.sync, videoRef.current?.currentTime ?? 0, cue.start);
      set({ id: current.id, sync, state: "manual" });
    },
    [set, videoRef],
  );
  const release = useCallback(() => {
    candidate.current = null;
    lastRun.current = { id: "", at: 0 };
    set({ id: latest.current.held.id, sync: NO_SYNC, state: "waiting" });
  }, [set]);

  return { sync: held.sync, state: held.state, move, tapLine, release };
}
