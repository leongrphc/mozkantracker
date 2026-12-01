import { getCurrentWindow } from "@tauri-apps/api/window";
import Hls from "hls.js";
import {
  AlertCircle,
  Cast,
  Loader2,
  Maximize2,
  Minimize2,
  Moon,
  Pause,
  Pin,
  PinOff,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Settings2,
  SkipForward,
  Subtitles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  getAudioPref,
  getSubtitleBg,
  getSubtitleLangPref,
  getSubtitleSize,
  markSourceFailed,
  markSourceWorking,
  pickBestSubtitleIndex,
  setAudioPref,
  setSubtitleBg,
  setSubtitleSize,
  sortSources,
  type AudioPref,
  type SubtitleBg,
  type SubtitleSize,
} from "@/lib/player-prefs";
import {
  desktopApi,
  isTauriRuntime,
  playableSources,
  type ScraperMediaItem,
  type StreamVariant,
} from "@/lib/tauri-api";
import type { TmdbMediaType } from "@/lib/tmdb";
import {
  savePlaybackProgress,
  setItemStatus,
  toggleEpisodeWatched,
} from "@/lib/tracker";
import { cueAt, parseSubtitleText, type SubtitleCue } from "@/lib/vtt";
import { CastModal } from "./CastModal";
import { PlayerSettingsMenu } from "./player/PlayerSettingsMenu";
import { SubtitleOverlay } from "./player/SubtitleOverlay";

export interface PlayRequest {
  title: string;
  originalTitle?: string;
  tmdbId?: number;
  mediaType?: TmdbMediaType;
  season?: number;
  episode?: number;
  poster?: string | null;
  runtime?: number;
  directUrl?: string;
  directLabel?: string;
  scraperItem?: ScraperMediaItem;
  resumeAt?: number;
  nextEpisode?: { season: number; episode: number; title?: string };
}

interface HlsPlayerModalProps {
  request: PlayRequest;
  onClose: () => void;
  onSwitchRequest?: (next: PlayRequest) => void;
}

function normalizeTitle(s: string): string {
  return s
    .toLocaleLowerCase("tr-TR")
    .replace(/ı/g, "i")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "00:00";
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

export function HlsPlayerModal({
  request,
  onClose,
  onSwitchRequest,
}: HlsPlayerModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const hideTimerRef = useRef<number | null>(null);
  const osdTimerRef = useRef<number | null>(null);
  const playbackRateRef = useRef(1);
  const lastSavedSecRef = useRef(-1);
  const matchesRef = useRef<ScraperMediaItem[]>([]);
  const matchIdxRef = useRef(0);
  const autoFailCountRef = useRef(0);
  const lastSubIdxRef = useRef<number>(0);

  const [status, setStatus] = useState<string>("Kaynaklar taranıyor…");
  const [error, setError] = useState<string | null>(null);
  const [matches, setMatches] = useState<ScraperMediaItem[]>([]);
  const [matchIdx, setMatchIdx] = useState(0);
  const [sources, setSources] = useState<StreamVariant[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);

  // Oynatıcı durumları
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [castOpen, setCastOpen] = useState(false);
  const [osd, setOsd] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  // Kalite, hız, altyazı ve tercihler
  const [levels, setLevels] = useState<{ index: number; height: number }[]>([]);
  const [activeLevel, setActiveLevel] = useState<number>(-1);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [audioPref, setAudioPrefState] = useState<AudioPref>(getAudioPref);
  const [activeSub, setActiveSub] = useState<number>(0);
  const [cues, setCues] = useState<SubtitleCue[]>([]);
  const [externalSub, setExternalSub] = useState<{ name: string; cues: SubtitleCue[] } | null>(null);
  const [subSize, setSubSizeState] = useState<SubtitleSize>(getSubtitleSize);
  const [subBg, setSubBgState] = useState<SubtitleBg>(getSubtitleBg);
  const [subOffset, setSubOffset] = useState<number>(0);
  const [sleepMin, setSleepMin] = useState<number>(0);
  const [markedWatched, setMarkedWatched] = useState(false);
  const [inferredNext, setInferredNext] = useState<PlayRequest["nextEpisode"] | null>(null);
  const [autoNextSec, setAutoNextSec] = useState<number | null>(null);

  const activeSource = sources[activeIdx] ?? null;
  const nextEp = request.nextEpisode ?? inferredNext;
  const showNextBanner =
    Boolean(nextEp && onSwitchRequest) &&
    !status &&
    !error &&
    (autoNextSec !== null || (duration > 90 && duration - currentTime <= 35));

  const flashOsd = useCallback((text: string) => {
    setOsd(text);
    if (osdTimerRef.current) window.clearTimeout(osdTimerRef.current);
    osdTimerRef.current = window.setTimeout(() => setOsd(null), 1200);
  }, []);

  const pokeControls = useCallback(() => {
    setControlsVisible(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused && !settingsOpen) {
        setControlsVisible(false);
      }
    }, 3000);
  }, [settingsOpen]);

  const loadForMatch = useCallback(
    async (matched: ScraperMediaItem, forceRefresh: boolean, idx = matchIdxRef.current) => {
      setError(null);
      setSources([]);
      setActiveIdx(0);
      setMarkedWatched(false);
      setInferredNext(null);
      setAutoNextSec(null);
      matchIdxRef.current = idx;
      setMatchIdx(idx);

      const tryFailoverOrError = (fallbackMessage: string) => {
        const list = matchesRef.current;
        if (autoFailCountRef.current < 2 && idx + 1 < list.length) {
          autoFailCountRef.current += 1;
          const next = list[idx + 1];
          setStatus(`${matched.providerName} yanıt vermedi, ${next.providerName} deneniyor…`);
          void loadForMatch(next, false, idx + 1);
          return;
        }
        setError(fallbackMessage);
      };

      try {
        if (request.mediaType === "tv" && request.season && request.episode) {
          setStatus(`${matched.providerName} · S${request.season}E${request.episode} çözülüyor…`);
          const detailed = (await desktopApi.details(matched)) ?? matched;
          const sortedEps = [...detailed.episodes].sort(
            (a, b) => a.season - b.season || a.episode - b.episode,
          );
          const epIdx = sortedEps.findIndex(
            (e) => e.season === request.season && e.episode === request.episode,
          );
          const ep = epIdx >= 0 ? sortedEps[epIdx] : null;
          if (!ep) {
            tryFailoverOrError(
              `${detailed.title} (${matched.providerName}) içinde S${request.season}E${request.episode} bulunamadı. Üstten başka bir eşleşme deneyebilirsiniz.`,
            );
            return;
          }
          if (epIdx + 1 < sortedEps.length) {
            const nxt = sortedEps[epIdx + 1];
            setInferredNext({ season: nxt.season, episode: nxt.episode, title: nxt.title });
          }
          const stream = await desktopApi.episodeStream(detailed, ep, forceRefresh);
          const list = sortSources(playableSources(stream), audioPref);
          if (!list.length) {
            tryFailoverOrError("Çalışan bir video akışı bulunamadı.");
            return;
          }
          setSources(list);
          setStatus("");
        } else {
          setStatus(`${matched.providerName} · ${matched.title} akışları çözülüyor…`);
          const stream = await desktopApi.movieStream(matched, forceRefresh);
          const list = sortSources(playableSources(stream), audioPref);
          if (!list.length) {
            tryFailoverOrError("Çalışan bir video akışı bulunamadı.");
            return;
          }
          setSources(list);
          setStatus("");
        }
      } catch (err) {
        tryFailoverOrError(
          err instanceof Error ? err.message : "Akış çözülürken hata oluştu.",
        );
      }
    },
    [request, audioPref],
  );

  const resolveStream = useCallback(
    async (forceRefresh = false) => {
      setError(null);
      setSources([]);
      setActiveIdx(0);
      setMatches([]);
      matchesRef.current = [];
      matchIdxRef.current = 0;
      autoFailCountRef.current = 0;
      setMatchIdx(0);
      setAutoNextSec(null);

      if (request.directUrl) {
        setSources([
          {
            label: request.directLabel || "Canlı Yayın",
            streamUrl: request.directUrl,
            referer: "",
            quality: "Canlı",
            isHls: request.directUrl.includes(".m3u8"),
            subtitles: [],
          },
        ]);
        setStatus("");
        return;
      }

      if (!isTauriRuntime()) {
        setError(
          "Yerel akış motoru yalnızca Tauri masaüstü uygulamasında çalışır. Uygulamayı `npm run tauri:dev` ile başlatın.",
        );
        return;
      }

      try {
        if (request.scraperItem) {
          matchesRef.current = [request.scraperItem];
          setMatches([request.scraperItem]);
          await loadForMatch(request.scraperItem, forceRefresh, 0);
          return;
        }

        setStatus(`Yerel kaynaklarda “${request.title}” aranıyor…`);
        const queries = Array.from(
          new Set([request.title, request.originalTitle].filter(Boolean) as string[]),
        );
        const wantedType = request.mediaType === "tv" ? "series" : "movie";
        const targetNorms = queries.map(normalizeTitle);

        let allResults: ScraperMediaItem[] = [];
        for (const q of queries) {
          const res = await desktopApi.search(q);
          allResults = [...allResults, ...res];
          if (res.some((r) => r.mediaType === wantedType)) break;
        }

        const dedup = new Map<string, ScraperMediaItem>();
        for (const r of allResults) {
          dedup.set(`${r.providerId}:${r.url}`, r);
        }
        const unique = Array.from(dedup.values());
        const sameType = unique.filter((r) => r.mediaType === wantedType);
        const pool = sameType.length > 0 ? sameType : unique;

        const ranked = [...pool].sort((a, b) => {
          const score = (x: ScraperMediaItem) => {
            const n = normalizeTitle(x.title);
            if (targetNorms.includes(n)) return 3;
            if (targetNorms.some((t) => n.includes(t) || t.includes(n))) return 2;
            return 1;
          };
          return score(b) - score(a);
        });

        if (!ranked.length) {
          setError("Bu içerik için Türkçe kaynaklarda eşleşme bulunamadı.");
          return;
        }

        const top = ranked.slice(0, 12);
        matchesRef.current = top;
        setMatches(top);
        await loadForMatch(top[0], forceRefresh, 0);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Akış çözülürken hata oluştu.");
      }
    },
    [request, loadForMatch],
  );

  useEffect(() => {
    void resolveStream(false);
  }, [resolveStream]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activeSource) return;

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    setLevels([]);
    setActiveLevel(-1);
    setSubOffset(0);

    const url = activeSource.streamUrl;
    const isHls = activeSource.isHls || url.includes(".m3u8") || url.includes("/hls");

    const applyResume = () => {
      if (request.resumeAt && request.resumeAt > 15 && video.duration > request.resumeAt + 10) {
        video.currentTime = request.resumeAt;
      }
    };

    const handleFatalFailure = () => {
      markSourceFailed(activeSource);
      if (activeIdx + 1 < sources.length) {
        setActiveIdx((i) => i + 1);
      } else if (
        autoFailCountRef.current < 2 &&
        matchIdxRef.current + 1 < matchesRef.current.length
      ) {
        autoFailCountRef.current += 1;
        const nextIdx = matchIdxRef.current + 1;
        const next = matchesRef.current[nextIdx];
        setStatus(`${next.providerName} kaynağına geçiliyor…`);
        void loadForMatch(next, false, nextIdx);
      } else {
        setError("Akış oynatılamadı. Başka bir kaynak veya eşleşme deneyebilirsiniz.");
      }
    };

    if (isHls && Hls.isSupported()) {
      const hls = new Hls({
        maxBufferLength: 60,
        maxMaxBufferLength: 120,
        enableWorker: true,
      });
      hlsRef.current = hls;
      hls.loadSource(url);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
        markSourceWorking(activeSource);
        const lvls = data.levels
          .map((l, index) => ({ index, height: l.height }))
          .filter((l) => l.height > 0);
        setLevels(lvls);
        applyResume();
        video.playbackRate = playbackRateRef.current;
        void video.play().catch(() => {});
      });
      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, (_evt, data) => {
        if (!data.audioTracks.length) return;
        const pref = getAudioPref();
        if (pref === "any") return;
        const idx = data.audioTracks.findIndex((t) => {
          const text = `${t.name} ${t.lang ?? ""}`.toLocaleLowerCase("tr-TR");
          return pref === "dub" ? /\btr\b|türk|turk/.test(text) : !/\btr\b|türk|turk/.test(text);
        });
        if (idx >= 0) hls.audioTrack = idx;
      });
      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (data.fatal) handleFatalFailure();
      });
    } else {
      video.src = url;
      video.addEventListener(
        "loadedmetadata",
        () => {
          markSourceWorking(activeSource);
          applyResume();
          video.playbackRate = playbackRateRef.current;
        },
        { once: true },
      );
      void video.play().catch(() => {});
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [activeSource, activeIdx, sources.length, request.resumeAt, loadForMatch]);

  useEffect(() => {
    const subs = activeSource?.subtitles ?? [];
    const best = pickBestSubtitleIndex(subs, getSubtitleLangPref());
    setActiveSub(best);
    if (best >= 0) lastSubIdxRef.current = best;
  }, [activeSource]);

  useEffect(() => {
    const sub = activeSub >= 0 ? activeSource?.subtitles[activeSub] : null;
    if (!sub?.file) {
      setCues([]);
      return;
    }
    const ctrl = new AbortController();
    fetch(sub.file, { signal: ctrl.signal })
      .then((res) => (res.ok ? res.text() : ""))
      .then((text) => {
        if (!ctrl.signal.aborted) setCues(parseSubtitleText(text));
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setCues([]);
      });
    return () => ctrl.abort();
  }, [activeSub, activeSource]);

  const activeCues = externalSub ? externalSub.cues : cues;
  const activeSubtitleText =
    externalSub || activeSub >= 0 ? cueAt(activeCues, currentTime - subOffset) : "";

  useEffect(() => {
    playbackRateRef.current = playbackRate;
    if (videoRef.current) videoRef.current.playbackRate = playbackRate;
  }, [playbackRate]);

  useEffect(() => {
    if (!sleepMin) return;
    const timer = window.setTimeout(() => {
      videoRef.current?.pause();
      setSleepMin(0);
    }, sleepMin * 60_000);
    return () => window.clearTimeout(timer);
  }, [sleepMin]);

  useEffect(() => {
    const onFs = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      document.removeEventListener("fullscreenchange", onFs);
      if (osdTimerRef.current) window.clearTimeout(osdTimerRef.current);
      if (isTauriRuntime()) {
        void getCurrentWindow().setFullscreen(false).catch(() => {});
        void getCurrentWindow().setAlwaysOnTop(false).catch(() => {});
      }
    };
  }, []);

  const flushProgress = useCallback(() => {
    const video = videoRef.current;
    if (!video || !request.tmdbId || !request.mediaType) return;
    if (!Number.isFinite(video.currentTime) || video.currentTime < 10) return;
    lastSavedSecRef.current = Math.floor(video.currentTime);
    savePlaybackProgress(
      request.mediaType,
      request.tmdbId,
      video.currentTime,
      video.duration,
      request.season,
      request.episode,
    );
  }, [request.tmdbId, request.mediaType, request.season, request.episode]);

  useEffect(() => {
    lastSavedSecRef.current = -1;
    return () => {
      flushProgress();
    };
  }, [flushProgress]);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      void v.play().catch(() => {});
      flashOsd("Oynatılıyor");
    } else {
      v.pause();
      flashOsd("Duraklatıldı");
    }
    pokeControls();
  }, [pokeControls, flashOsd]);

  const toggleFullscreen = useCallback(() => {
    if (isTauriRuntime()) {
      const win = getCurrentWindow();
      void win.isFullscreen().then((isFs) => {
        const next = !isFs;
        setFullscreen(next);
        return win.setFullscreen(next);
      });
      return;
    }
    if (document.fullscreenElement) void document.exitFullscreen();
    else void containerRef.current?.requestFullscreen();
  }, []);

  const togglePin = useCallback(() => {
    if (!isTauriRuntime()) return;
    const win = getCurrentWindow();
    const next = !pinned;
    setPinned(next);
    void win.setAlwaysOnTop(next).catch(() => {});
    flashOsd(next ? "Üstte Sabitlendi" : "Sabitleme Kaldırıldı");
  }, [pinned, flashOsd]);

  const goNextEpisode = useCallback(() => {
    if (!nextEp || !onSwitchRequest) return;
    onSwitchRequest({
      ...request,
      season: nextEp.season,
      episode: nextEp.episode,
      resumeAt: 0,
      nextEpisode: undefined,
      scraperItem: matches[matchIdx] ?? request.scraperItem,
    });
  }, [nextEp, onSwitchRequest, request, matches, matchIdx]);

  useEffect(() => {
    if (autoNextSec === null) return;
    if (autoNextSec <= 0) {
      setAutoNextSec(null);
      goNextEpisode();
      return;
    }
    const timer = window.setTimeout(() => {
      setAutoNextSec((s) => (s !== null ? s - 1 : null));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [autoNextSec, goNextEpisode]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (castOpen) setCastOpen(false);
        else if (settingsOpen) setSettingsOpen(false);
        else onClose();
        return;
      }
      const video = videoRef.current;
      if (!video) return;
      if (e.key === " ") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "ArrowRight") {
        video.currentTime += 10;
        flashOsd("+10 sn");
        pokeControls();
      } else if (e.key === "ArrowLeft") {
        video.currentTime = Math.max(0, video.currentTime - 10);
        flashOsd("-10 sn");
        pokeControls();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        const nextVol = Math.min(1, Math.round((video.volume + 0.1) * 100) / 100);
        video.volume = nextVol;
        video.muted = false;
        setVolume(nextVol);
        setMuted(false);
        flashOsd(`Ses %${Math.round(nextVol * 100)}`);
        pokeControls();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        const nextVol = Math.max(0, Math.round((video.volume - 0.1) * 100) / 100);
        video.volume = nextVol;
        video.muted = nextVol === 0;
        setVolume(nextVol);
        setMuted(nextVol === 0);
        flashOsd(`Ses %${Math.round(nextVol * 100)}`);
        pokeControls();
      } else if (e.key.toLowerCase() === "c") {
        if (externalSub) {
          setExternalSub(null);
          flashOsd("Harici altyazı kapatıldı");
        } else if (activeSource?.subtitles.length) {
          if (activeSub >= 0) {
            lastSubIdxRef.current = activeSub;
            setActiveSub(-1);
            flashOsd("Altyazı Kapalı");
          } else {
            const restore = lastSubIdxRef.current >= 0 ? lastSubIdxRef.current : 0;
            setActiveSub(restore);
            flashOsd("Altyazı Açık");
          }
        }
        pokeControls();
      } else if (e.key.toLowerCase() === "f") {
        toggleFullscreen();
      } else if (e.key.toLowerCase() === "m") {
        video.muted = !video.muted;
        setMuted(video.muted);
        flashOsd(video.muted ? "Sessiz" : `Ses %${Math.round(video.volume * 100)}`);
        pokeControls();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    onClose,
    castOpen,
    settingsOpen,
    togglePlay,
    toggleFullscreen,
    pokeControls,
    flashOsd,
    externalSub,
    activeSource,
    activeSub,
  ]);

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video) return;
    setCurrentTime(video.currentTime);
    setDuration(Number.isFinite(video.duration) ? video.duration : 0);
    if (video.buffered.length > 0) {
      setBuffered(video.buffered.end(video.buffered.length - 1));
    }

    if (!request.tmdbId || !request.mediaType) return;

    const sec = Math.floor(video.currentTime);
    if (sec >= 10 && Math.abs(sec - lastSavedSecRef.current) >= 10) {
      lastSavedSecRef.current = sec;
      savePlaybackProgress(
        request.mediaType,
        request.tmdbId,
        video.currentTime,
        video.duration,
        request.season,
        request.episode,
      );
    }

    if (!markedWatched && video.duration > 120 && video.currentTime / video.duration >= 0.9) {
      if (request.mediaType === "tv" && request.season && request.episode) {
        setMarkedWatched(true);
        toggleEpisodeWatched(
          {
            id: request.tmdbId,
            type: "tv",
            title: request.title,
            originalTitle: request.originalTitle,
            poster: request.poster ?? null,
            runtime: request.runtime,
          },
          request.season,
          request.episode,
          true,
        );
      } else if (request.mediaType === "movie" && video.duration > 300) {
        setMarkedWatched(true);
        setItemStatus(
          {
            id: request.tmdbId,
            type: "movie",
            title: request.title,
            originalTitle: request.originalTitle,
            poster: request.poster ?? null,
            runtime: request.runtime,
          },
          "done",
        );
      }
    }
  };

  const loadExternalSubtitleFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = parseSubtitleText(text);
      if (!parsed.length) {
        flashOsd("Altyazı dosyası okunamadı");
        return;
      }
      setExternalSub({ name: file.name, cues: parsed });
      flashOsd(`Altyazı yüklendi: ${file.name}`);
    } catch {
      flashOsd("Altyazı dosyası açılamadı");
    }
  };

  const handleQualityChange = (levelIdx: number) => {
    setActiveLevel(levelIdx);
    if (hlsRef.current) hlsRef.current.currentLevel = levelIdx;
  };

  const handleAudioPrefChange = (pref: AudioPref) => {
    setAudioPrefState(pref);
    setAudioPref(pref);
    setSources((prev) => sortSources(prev, pref));
    setActiveIdx(0);
  };

  const handleSubSizeChange = (size: SubtitleSize) => {
    setSubSizeState(size);
    setSubtitleSize(size);
  };

  const handleSubBgChange = (bg: SubtitleBg) => {
    setSubBgState(bg);
    setSubtitleBg(bg);
  };

  return (
    <div
      ref={containerRef}
      onMouseMove={pokeControls}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const file = e.dataTransfer.files?.[0];
        if (file && /\.(srt|vtt)$/i.test(file.name)) {
          void loadExternalSubtitleFile(file);
        }
      }}
      className="fixed inset-0 z-50 flex flex-col bg-black select-none"
    >
      {/* Üst çubuk */}
      <div
        className={`absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-3 bg-gradient-to-b from-black/90 via-black/60 to-transparent px-5 py-4 transition-opacity duration-200 ${
          controlsVisible || Boolean(status) || Boolean(error)
            ? "opacity-100"
            : "pointer-events-none opacity-0"
        }`}
      >
        <div className="min-w-0">
          <h2 className="truncate font-display text-2xl text-fg">
            {request.title}
            {request.season && request.episode ? (
              <span className="ml-2 font-sans text-sm font-semibold text-accent">
                S{request.season}E{request.episode}
              </span>
            ) : null}
          </h2>
          {activeSource && (
            <p className="truncate text-xs text-muted">
              {activeSource.label} {activeSource.quality ? `· ${activeSource.quality}` : ""}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {matches.length > 1 && (
            <select
              value={matchIdx}
              onChange={(e) => {
                const idx = Number(e.target.value);
                autoFailCountRef.current = 0;
                void loadForMatch(matches[idx], false, idx);
              }}
              className="max-w-[180px] rounded-lg border border-line bg-surface/90 px-2.5 py-1.5 text-xs text-fg backdrop-blur"
              title="Eşleşen siteyi değiştir"
            >
              {matches.map((m, i) => (
                <option key={`${m.providerId}-${m.url}`} value={i}>
                  {m.providerName}: {m.title}
                </option>
              ))}
            </select>
          )}

          {sources.length > 1 && (
            <select
              value={activeIdx}
              onChange={(e) => setActiveIdx(Number(e.target.value))}
              className="max-w-[200px] rounded-lg border border-line bg-surface/90 px-2.5 py-1.5 text-xs text-fg backdrop-blur"
              title="Akış kaynağı seç"
            >
              {sources.map((s, idx) => (
                <option key={`${s.label}-${idx}`} value={idx}>
                  {s.label} {s.quality ? `(${s.quality})` : ""}
                </option>
              ))}
            </select>
          )}

          {isTauriRuntime() && (
            <button
              type="button"
              onClick={togglePin}
              className={`rounded-lg border border-line p-2 backdrop-blur ${
                pinned
                  ? "bg-accent text-accent-ink"
                  : "bg-surface/80 text-muted hover:text-fg"
              }`}
              title="Her zaman üstte (Mini Oynatıcı)"
            >
              {pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
            </button>
          )}

          <button
            type="button"
            onClick={() => void resolveStream(true)}
            className="rounded-lg border border-line bg-surface/80 p-2 text-muted backdrop-blur hover:text-fg"
            title="Kaynakları yenile"
          >
            <RefreshCw className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-surface-2/90 p-2 text-fg hover:bg-danger/20 hover:text-danger"
            title="Kapat (ESC)"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Video alanı */}
      <div className="relative flex flex-1 items-center justify-center bg-black">
        {dragOver && (
          <div className="pointer-events-none absolute inset-4 z-40 flex items-center justify-center rounded-2xl border-2 border-dashed border-accent bg-black/75 text-sm font-medium text-accent">
            Altyazı eklemek için .srt veya .vtt dosyasını bırakın
          </div>
        )}

        {status && !error && (
          <div className="flex flex-col items-center gap-3 text-muted">
            <Loader2 className="h-9 w-9 animate-spin text-accent" />
            <p className="text-sm">{status}</p>
          </div>
        )}

        {error && (
          <div className="mx-4 max-w-md rounded-2xl border border-danger/40 bg-surface p-6 text-center">
            <AlertCircle className="mx-auto h-8 w-8 text-danger" />
            <p className="mt-3 text-sm text-fg">{error}</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {matches.length > 1 && matchIdx + 1 < matches.length && (
                <button
                  type="button"
                  onClick={() => {
                    autoFailCountRef.current = 0;
                    const next = matchIdx + 1;
                    void loadForMatch(matches[next], false, next);
                  }}
                  className="rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-accent-ink"
                >
                  Sonraki Siteyi Dene ({matches[matchIdx + 1].providerName})
                </button>
              )}
              <button
                type="button"
                onClick={() => void resolveStream(true)}
                className="rounded-lg border border-line px-4 py-2 text-xs text-fg hover:border-accent"
              >
                Tekrar Dene
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-line px-4 py-2 text-xs text-muted hover:text-fg"
              >
                Kapat
              </button>
            </div>
          </div>
        )}

        <video
          ref={videoRef}
          playsInline
          crossOrigin="anonymous"
          onClick={togglePlay}
          onDoubleClick={toggleFullscreen}
          onPlay={() => {
            setPlaying(true);
            setAutoNextSec(null);
          }}
          onPause={() => {
            setPlaying(false);
            flushProgress();
          }}
          onEnded={() => {
            flushProgress();
            if (nextEp && onSwitchRequest) {
              setAutoNextSec(7);
            }
          }}
          onSeeked={handleTimeUpdate}
          onTimeUpdate={handleTimeUpdate}
          className={`relative z-0 h-full w-full object-contain ${status || error ? "hidden" : "block"}`}
        />

        {osd && !status && !error && (
          <div className="pointer-events-none absolute left-1/2 top-20 z-30 -translate-x-1/2 rounded-full border border-line bg-black/80 px-4 py-1.5 text-xs font-semibold text-fg shadow-xl backdrop-blur">
            {osd}
          </div>
        )}

        {!status && !error && (
          <SubtitleOverlay
            text={activeSubtitleText}
            size={subSize}
            bg={subBg}
            controlsRaised={controlsVisible || settingsOpen}
          />
        )}

        {/* Sıradaki Bölüm (Auto-Next) */}
        {showNextBanner && nextEp && (
          <div className="absolute bottom-24 right-6 z-30 flex items-center gap-3 rounded-2xl border border-accent/40 bg-surface/95 p-4 shadow-2xl backdrop-blur">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-accent">
                {autoNextSec !== null ? `${autoNextSec} sn sonra sıradaki bölüm` : "Sıradaki Bölüm"}
              </p>
              <p className="text-sm font-semibold text-fg">
                S{nextEp.season}E{nextEp.episode} {nextEp.title ? `· ${nextEp.title}` : ""}
              </p>
            </div>
            {autoNextSec !== null && (
              <button
                type="button"
                onClick={() => setAutoNextSec(null)}
                className="rounded-xl border border-line px-3 py-2 text-xs text-muted hover:text-fg"
              >
                İptal
              </button>
            )}
            <button
              type="button"
              onClick={goNextEpisode}
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-ink hover:brightness-110"
            >
              <SkipForward className="h-4 w-4" /> Şimdi Geç
            </button>
          </div>
        )}

        {sleepMin > 0 && (
          <div className="pointer-events-none absolute right-5 top-20 inline-flex items-center gap-1.5 rounded-full bg-black/75 px-3 py-1 text-xs text-accent">
            <Moon className="h-3.5 w-3.5" />
            Uyku: {sleepMin} dk
          </div>
        )}

        {settingsOpen && !status && !error && (
          <PlayerSettingsMenu
            audioPref={audioPref}
            onAudioPrefChange={handleAudioPrefChange}
            levels={levels}
            activeLevel={activeLevel}
            onQualityChange={handleQualityChange}
            playbackRate={playbackRate}
            onPlaybackRateChange={(rate) => {
              setPlaybackRate(rate);
              flashOsd(`Hız ${rate}x`);
            }}
            hasSubtitles={Boolean(externalSub || activeSource?.subtitles.length)}
            externalSubName={externalSub?.name ?? null}
            onUploadExternalSub={(file) => void loadExternalSubtitleFile(file)}
            onClearExternalSub={() => setExternalSub(null)}
            subSize={subSize}
            onSubSizeChange={handleSubSizeChange}
            subBg={subBg}
            onSubBgChange={handleSubBgChange}
            subOffset={subOffset}
            onSubOffsetDelta={(d) => setSubOffset((o) => Math.round((o + d) * 10) / 10)}
            sleepMin={sleepMin}
            onSleepMinChange={setSleepMin}
          />
        )}
      </div>

      {/* Alt özel sinematik kontrol çubuğu */}
      {!status && !error && (
        <div
          className={`absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/95 via-black/70 to-transparent px-5 pb-4 pt-10 transition-opacity duration-200 ${
            controlsVisible || settingsOpen ? "opacity-100" : "pointer-events-none opacity-0"
          }`}
        >
          <div className="relative mb-3 flex items-center">
            <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/20">
              <div
                className="absolute inset-y-0 left-0 bg-white/30"
                style={{ width: duration > 0 ? `${Math.min(100, (buffered / duration) * 100)}%` : "0%" }}
              />
              <div
                className="absolute inset-y-0 left-0 bg-accent"
                style={{
                  width: duration > 0 ? `${Math.min(100, (currentTime / duration) * 100)}%` : "0%",
                }}
              />
            </div>
            <input
              type="range"
              min={0}
              max={duration || 100}
              step={0.5}
              value={currentTime}
              onChange={(e) => {
                const t = Number(e.target.value);
                if (videoRef.current) videoRef.current.currentTime = t;
                setCurrentTime(t);
              }}
              className="absolute inset-0 h-4 w-full cursor-pointer opacity-0"
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={togglePlay}
                className="rounded-lg bg-accent p-2 text-accent-ink hover:brightness-110"
                title="Oynat / Duraklat (Space)"
              >
                {playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
              </button>

              <button
                type="button"
                onClick={() => {
                  if (videoRef.current) {
                    videoRef.current.currentTime = Math.max(0, videoRef.current.currentTime - 10);
                    flashOsd("-10 sn");
                  }
                }}
                className="rounded-lg p-2 text-fg/90 hover:bg-white/10"
                title="10 saniye geri"
              >
                <RotateCcw className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  if (videoRef.current) {
                    videoRef.current.currentTime += 10;
                    flashOsd("+10 sn");
                  }
                }}
                className="rounded-lg p-2 text-fg/90 hover:bg-white/10"
                title="10 saniye ileri"
              >
                <RotateCw className="h-4 w-4" />
              </button>

              <div className="flex items-center gap-1.5 pl-1">
                <button
                  type="button"
                  onClick={() => {
                    const v = videoRef.current;
                    if (!v) return;
                    v.muted = !v.muted;
                    setMuted(v.muted);
                  }}
                  className="rounded-lg p-1.5 text-fg/90 hover:bg-white/10"
                  title="Sesi kapat/aç (M)"
                >
                  {muted || volume === 0 ? (
                    <VolumeX className="h-4 w-4" />
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={muted ? 0 : volume}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setVolume(val);
                    setMuted(val === 0);
                    if (videoRef.current) {
                      videoRef.current.volume = val;
                      videoRef.current.muted = val === 0;
                    }
                  }}
                  className="w-20 accent-[var(--accent)]"
                />
              </div>

              <span className="ml-2 text-xs tabular-nums text-fg/80">
                {formatTime(currentTime)} / {formatTime(duration)}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {nextEp && onSwitchRequest && (
                <button
                  type="button"
                  onClick={goNextEpisode}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface/80 px-2.5 py-1.5 text-xs text-fg hover:border-accent"
                  title="Sıradaki bölüm"
                >
                  <SkipForward className="h-3.5 w-3.5 text-accent" />
                  S{nextEp.season}E{nextEp.episode}
                </button>
              )}

              {activeSource && activeSource.subtitles.length > 0 && !externalSub && (
                <div className="flex items-center gap-1 rounded-lg border border-line bg-surface/80 px-2 py-1 text-xs">
                  <Subtitles className="h-3.5 w-3.5 text-accent" />
                  <select
                    value={activeSub}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setActiveSub(val);
                      if (val >= 0) lastSubIdxRef.current = val;
                    }}
                    className="bg-transparent text-xs text-fg focus:outline-none"
                  >
                    <option value={-1}>Kapalı</option>
                    {activeSource.subtitles.map((sub, i) => (
                      <option key={`${sub.file}-${i}`} value={i}>
                        {sub.label || sub.language || `Altyazı ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {isTauriRuntime() && activeSource && (
                <button
                  type="button"
                  onClick={() => setCastOpen(true)}
                  className="rounded-lg p-2 text-fg/90 hover:bg-white/10"
                  title="TV / Chromecast’e yansıt"
                >
                  <Cast className="h-4 w-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setSettingsOpen((o) => !o)}
                className={`rounded-lg p-2 transition ${
                  settingsOpen ? "bg-accent text-accent-ink" : "text-fg/90 hover:bg-white/10"
                }`}
                title="Oynatıcı ayarları"
              >
                <Settings2 className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={toggleFullscreen}
                className="rounded-lg p-2 text-fg/90 hover:bg-white/10"
                title="Tam ekran (F)"
              >
                {fullscreen ? (
                  <Minimize2 className="h-4 w-4" />
                ) : (
                  <Maximize2 className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {castOpen && activeSource && (
        <CastModal
          streamUrl={activeSource.streamUrl}
          title={request.title}
          poster={request.poster}
          isHls={activeSource.isHls}
          isLive={Boolean(request.directUrl)}
          startAt={currentTime}
          onClose={() => setCastOpen(false)}
        />
      )}
    </div>
  );
}
