"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { parseSubtitleText, type SubtitleCue } from "../../shared/vtt";
import type { MediaClock } from "./media-clock";
import {
  readChoice,
  setSubtitlePrefs,
  useSubtitlePrefs,
  useSync,
  writeChoice,
  writeSync,
} from "./subtitle-store";
import { NO_SYNC, nudge, subtitleTime, syncToLine } from "../../shared/subtitle-sync";

export interface SubtitleMedia {
  tmdbId: number;
  type: "movie" | "tv";
  season?: number;
  episode?: number;
}

export interface SubtitleOption {
  vttUrl: string;
  label: string;
}

const NO_CUES: SubtitleCue[] = [];
const NO_OPTIONS: SubtitleOption[] = [];
const TICK_MS = 100;
const MAX_FILE_BYTES = 5 * 1024 * 1024;

interface Frame {
  text: string;
  /** Şu an veya en son görünen satırın sırası. */
  line: number;
  tracking: "auto" | "manual" | "waiting";
  playing: boolean;
}

const IDLE: Frame = { text: "", line: -1, tracking: "waiting", playing: false };

function frameAt(cues: SubtitleCue[], time: number, clock: MediaClock): Frame {
  let line = -1;
  let low = 0;
  let high = cues.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (cues[mid].start <= time) {
      line = mid;
      low = mid + 1;
    } else high = mid - 1;
  }
  const visible: string[] = [];
  // Üst üste binen satırlar olabilir; birkaç önceki satıra bakmak yeter.
  for (let i = Math.max(0, line - 4); i <= line; i++) {
    if (cues[i].end >= time) visible.push(cues[i].text);
  }
  return {
    text: visible.join("\n"),
    line,
    tracking: clock.auto ? "auto" : clock.playing || clock.now() > 0 ? "manual" : "waiting",
    playing: clock.playing,
  };
}

async function readSubtitleFile(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    // Eski Türkçe altyazıların çoğu Windows-1254 ile kaydedilmiş.
    return new TextDecoder("windows-1254").decode(bytes);
  }
}

export function useSubtitles(media: SubtitleMedia, sourceId: string, clock: MediaClock) {
  const prefs = useSubtitlePrefs();
  const { enabled, lang } = prefs;
  const mediaKey = [media.type, media.tmdbId, media.season, media.episode].filter(Boolean).join(":");
  const listKey = `${mediaKey}|${lang}`;

  const [list, setList] = useState<{ key: string; items: SubtitleOption[]; failed: boolean } | null>(null);
  const [picked, setPicked] = useState<{ key: string; id: string } | null>(null);
  const [file, setFile] = useState<{ id: string; name: string; cues: SubtitleCue[] } | null>(null);
  const [loaded, setLoaded] = useState<{ id: string; cues: SubtitleCue[]; failed: boolean } | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [frame, setFrame] = useState<Frame>(IDLE);
  const [attempt, setAttempt] = useState(0);

  const { tmdbId, type, season, episode } = media;
  useEffect(() => {
    if (!enabled) return;
    const abort = new AbortController();
    const params = new URLSearchParams({ mode: "list", tmdb: String(tmdbId), type, lang });
    if (type === "tv") {
      params.set("s", String(season ?? 1));
      params.set("e", String(episode ?? 1));
    }
    fetch(`/api/subtitle?${params}`, { signal: abort.signal })
      .then((res) => {
        if (!res.ok) throw new Error(String(res.status));
        return res.json() as Promise<SubtitleOption[]>;
      })
      .then((items) => setList({ key: listKey, items, failed: false }))
      .catch(() => {
        if (!abort.signal.aborted) setList({ key: listKey, items: [], failed: true });
      });
    return () => abort.abort();
  }, [attempt, enabled, episode, lang, listKey, season, tmdbId, type]);

  const current = list?.key === listKey ? list : null;
  const options = current?.items ?? NO_OPTIONS;
  const onlineId = useMemo(() => {
    const wanted = picked?.key === listKey ? picked.id : options.length ? readChoice(listKey) : undefined;
    return (options.find((o) => o.vttUrl === wanted) ?? options[0])?.vttUrl ?? "";
  }, [listKey, options, picked]);
  const selected = file?.id ?? onlineId;

  useEffect(() => {
    if (!enabled || file || !onlineId) return;
    const abort = new AbortController();
    fetch(onlineId, { signal: abort.signal })
      .then((res) => {
        if (!res.ok) throw new Error(String(res.status));
        return res.text();
      })
      .then((text) => {
        const cues = parseSubtitleText(text);
        setLoaded({ id: onlineId, cues, failed: !cues.length });
      })
      .catch(() => {
        if (!abort.signal.aborted) setLoaded({ id: onlineId, cues: NO_CUES, failed: true });
      });
    return () => abort.abort();
  }, [attempt, enabled, file, onlineId]);

  const ready = loaded?.id === onlineId ? loaded : null;
  const cues = file?.cues ?? ready?.cues ?? NO_CUES;
  const syncKey = `${mediaKey}|${sourceId}|${selected}`;
  const sync = useSync(syncKey);

  useEffect(() => {
    if (!enabled || !cues.length) return;
    const tick = () => {
      const next = frameAt(cues, subtitleTime(sync, clock.now()), clock);
      setFrame((prev) =>
        prev.text === next.text &&
        prev.line === next.line &&
        prev.tracking === next.tracking &&
        prev.playing === next.playing
          ? prev
          : next,
      );
    };
    const timer = window.setInterval(tick, TICK_MS);
    return () => window.clearInterval(timer);
  }, [clock, cues, enabled, sync]);

  const move = useCallback((delta: number) => writeSync(syncKey, nudge(sync, delta)), [sync, syncKey]);

  const syncLine = useCallback(
    (cue: SubtitleCue) => {
      if (!clock.auto && !clock.playing) {
        // Süre bildirmeyen kaynak: sayaç bu satırdan başlar.
        clock.seek(cue.start);
        clock.play();
        writeSync(syncKey, NO_SYNC);
        return;
      }
      writeSync(syncKey, syncToLine(sync, clock.now(), cue.start));
    },
    [clock, sync, syncKey],
  );

  const openFile = useCallback(async (input: File) => {
    setFileError(null);
    if (input.size > MAX_FILE_BYTES) {
      setFileError("Dosya çok büyük. Bir .srt veya .vtt altyazı dosyası seç.");
      return;
    }
    const parsed = parseSubtitleText(await readSubtitleFile(input).catch(() => ""));
    if (!parsed.length) {
      setFileError("Bu dosyada altyazı bulunamadı. Bir .srt veya .vtt dosyası seç.");
      return;
    }
    setFile({ id: `file:${input.name}:${input.size}`, name: input.name, cues: parsed });
  }, []);

  let status: "off" | "loading" | "empty" | "error" | "ready" = "ready";
  if (!enabled) status = "off";
  else if (!cues.length) {
    if (!current || (onlineId && !ready)) status = "loading";
    else if (current.failed || ready?.failed) status = "error";
    else status = "empty";
  }

  return {
    prefs,
    status,
    options,
    selected,
    file,
    fileError,
    cues,
    sync,
    frame: enabled && cues.length ? frame : IDLE,
    setEnabled: (value: boolean) => setSubtitlePrefs({ enabled: value }),
    select: (id: string) => {
      setFileError(null);
      if (id === file?.id) return;
      setFile(null);
      setPicked({ key: listKey, id });
      writeChoice(listKey, id);
    },
    openFile,
    retry: () => {
      setList(null);
      setLoaded(null);
      setAttempt((n) => n + 1);
    },
    move,
    syncLine,
    resetSync: () => writeSync(syncKey, NO_SYNC),
    toggleClock: () => (clock.playing ? clock.pause() : clock.play()),
  };
}

export type Subtitles = ReturnType<typeof useSubtitles>;
