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
  SUBTITLE_FONT_PX,
  getAudioPref,
  getSubtitleLangPref,
  getSubtitleSize,
  markSourceFailed,
  markSourceWorking,
  pickBestSubtitleIndex,
  setAudioPref,
  setSubtitleSize,
  sortSources,
  type AudioPref,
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
import { cueAt, parseWebVTT, type SubtitleCue } from "@/lib/vtt";
import { CastModal } from "./CastModal";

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
  const playbackRateRef = useRef(1);
  const lastSavedSecRef = useRef(-1);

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
  const [controlsVisible, setControlsVisible] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [castOpen, setCastOpen] = useState(false);

  // Kalite, hız, altyazı ve tercihler
  const [levels, setLevels] = useState<{ index: number; height: number }[]>([]);
  const [activeLevel, setActiveLevel] = useState<number>(-1);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [audioPref, setAudioPrefState] = useState<AudioPref>(getAudioPref);
  const [activeSub, setActiveSub] = useState<number>(0);
  const [cues, setCues] = useState<SubtitleCue[]>([]);
  const [subSize, setSubSizeState] = useState<SubtitleSize>(getSubtitleSize);
  const [subOffset, setSubOffset] = useState<number>(0);
  const [sleepMin, setSleepMin] = useState<number>(0);
  const [markedWatched, setMarkedWatched] = useState(false);
  const [inferredNext, setInferredNext] = useState<PlayRequest["nextEpisode"] | null>(null);

  const activeSource = sources[activeIdx] ?? null;
  const nextEp = request.nextEpisode ?? inferredNext;
  const showNextBanner =
    Boolean(nextEp && onSwitchRequest) &&
    duration > 90 &&
    duration - currentTime <= 35 &&
    !status &&
    !error;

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
    async (matched: ScraperMediaItem, forceRefresh: boolean) => {
      setError(null);
      setSources([]);
      setActiveIdx(0);
      setMarkedWatched(false);
      setInferredNext(null);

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
            setError(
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
            setError("Çalışan bir video akışı bulunamadı.");
            return;
          }
          setSources(list);
          setStatus("");
        } else {
          setStatus(`${matched.providerName} · ${matched.title} akışları çözülüyor…`);
          const stream = await desktopApi.movieStream(matched, forceRefresh);
          const list = sortSources(playableSources(stream), audioPref);
          if (!list.length) {
            setError("Çalışan bir video akışı bulunamadı.");
            return;
          }
          setSources(list);
          setStatus("");
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Akış çözülürken hata oluştu.");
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
      setMatchIdx(0);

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
          setMatches([request.scraperItem]);
          await loadForMatch(request.scraperItem, forceRefresh);
          return;
        }

        setStatus(`18 kaynakta “${request.title}” aranıyor…`);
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

        setMatches(ranked.slice(0, 12));
        setMatchIdx(0);
        await loadForMatch(ranked[0], forceRefresh);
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
        if (data.fatal) {
          markSourceFailed(activeSource);
          if (activeIdx + 1 < sources.length) {
            setActiveIdx((i) => i + 1);
          } else {
            setError("Akış oynatılamadı. Başka bir kaynak veya eşleşme deneyebilirsiniz.");
          }
        }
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
  }, [activeSource, activeIdx, sources.length, request.resumeAt]);

  // Kaynak değiştiğinde Ayarlar'daki Varsayılan Altyazı tercihine göre seç
  useEffect(() => {
    const subs = activeSource?.subtitles ?? [];
    setActiveSub(pickBestSubtitleIndex(subs, getSubtitleLangPref()));
  }, [activeSource]);

  // Altyazı VTT dosyasını doğrudan indirip parse et (tarayıcı <track> bug'larını tamamen atlar)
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
        if (!ctrl.signal.aborted) setCues(parseWebVTT(text));
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setCues([]);
      });
    return () => ctrl.abort();
  }, [activeSub, activeSource]);

  const activeSubtitleText = cueAt(cues, currentTime - subOffset);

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
      if (isTauriRuntime()) {
        void getCurrentWindow().setFullscreen(false).catch(() => {});
      }
    };
  }, []);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) void v.play().catch(() => {});
    else v.pause();
    pokeControls();
  }, [pokeControls]);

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
        pokeControls();
      } else if (e.key === "ArrowLeft") {
        video.currentTime = Math.max(0, video.currentTime - 10);
        pokeControls();
      } else if (e.key.toLowerCase() === "f") {
        toggleFullscreen();
      } else if (e.key.toLowerCase() === "m") {
        video.muted = !video.muted;
        setMuted(video.muted);
        pokeControls();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, castOpen, settingsOpen, togglePlay, toggleFullscreen, pokeControls]);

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

  const goNextEpisode = () => {
    if (!nextEp || !onSwitchRequest) return;
    onSwitchRequest({
      ...request,
      season: nextEp.season,
      episode: nextEp.episode,
      resumeAt: 0,
      nextEpisode: undefined,
      scraperItem: matches[matchIdx] ?? request.scraperItem,
    });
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

  return (
    <div
      ref={containerRef}
      onMouseMove={pokeControls}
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
                setMatchIdx(idx);
                void loadForMatch(matches[idx], false);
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
                    const next = matchIdx + 1;
                    setMatchIdx(next);
                    void loadForMatch(matches[next], false);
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
          onPlay={() => setPlaying(true)}
          onPause={() => {
            setPlaying(false);
            flushProgress();
          }}
          onSeeked={handleTimeUpdate}
          onTimeUpdate={handleTimeUpdate}
          className={`relative z-0 h-full w-full object-contain ${status || error ? "hidden" : "block"}`}
        />

        {/* Özel altyazı katmanı (doğrudan WebVTT parser ile çizilir) */}
        {activeSubtitleText && !status && !error && (
          <div
            className={`pointer-events-none absolute inset-x-0 z-30 flex justify-center px-6 transition-all duration-200 ${
              controlsVisible || settingsOpen ? "bottom-24" : "bottom-12"
            }`}
          >
            <div
              className="max-w-4xl whitespace-pre-line rounded-xl bg-black/80 px-4 py-1.5 text-center font-medium leading-snug text-fg shadow-lg"
              style={{
                fontSize: `${SUBTITLE_FONT_PX[subSize]}px`,
                textShadow: "0 2px 6px rgba(0,0,0,0.95)",
              }}
            >
              {activeSubtitleText}
            </div>
          </div>
        )}

        {/* Sıradaki Bölüm (Auto-Next) */}
        {showNextBanner && nextEp && (
          <div className="absolute bottom-24 right-6 z-30 flex items-center gap-3 rounded-2xl border border-accent/40 bg-surface/95 p-4 shadow-2xl backdrop-blur">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-accent">Sıradaki Bölüm</p>
              <p className="text-sm font-semibold text-fg">
                S{nextEp.season}E{nextEp.episode} {nextEp.title ? `· ${nextEp.title}` : ""}
              </p>
            </div>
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

        {/* Ayarlar açılır menüsü */}
        {settingsOpen && !status && !error && (
          <div className="absolute bottom-20 right-5 z-30 w-72 space-y-3 rounded-2xl border border-line bg-surface/95 p-4 text-xs shadow-2xl backdrop-blur">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                Ses / Altyazı Önceliği
              </p>
              <div className="mt-1.5 grid grid-cols-3 gap-1">
                {(
                  [
                    ["any", "Varsayılan"],
                    ["sub", "Altyazı"],
                    ["dub", "Dublaj"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleAudioPrefChange(id)}
                    className={`rounded-lg py-1.5 font-medium ${
                      audioPref === id
                        ? "bg-accent text-accent-ink"
                        : "bg-surface-2 text-muted hover:text-fg"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {levels.length > 0 && (
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Video Kalitesi
                </p>
                <select
                  value={activeLevel}
                  onChange={(e) => handleQualityChange(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-line bg-surface-2 px-2.5 py-1.5 text-fg"
                >
                  <option value={-1}>Otomatik</option>
                  {levels.map((l) => (
                    <option key={l.index} value={l.index}>
                      {l.height}p
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                Oynatma Hızı
              </p>
              <div className="mt-1.5 grid grid-cols-5 gap-1">
                {[0.75, 1, 1.25, 1.5, 2].map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => setPlaybackRate(rate)}
                    className={`rounded-lg py-1 font-medium ${
                      playbackRate === rate
                        ? "bg-accent text-accent-ink"
                        : "bg-surface-2 text-muted hover:text-fg"
                    }`}
                  >
                    {rate}x
                  </button>
                ))}
              </div>
            </div>

            {activeSource && activeSource.subtitles.length > 0 && (
              <>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Altyazı Boyutu
                  </p>
                  <div className="mt-1.5 grid grid-cols-4 gap-1">
                    {(["sm", "md", "lg", "xl"] as SubtitleSize[]).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => handleSubSizeChange(sz)}
                        className={`rounded-lg py-1 uppercase font-medium ${
                          subSize === sz
                            ? "bg-accent text-accent-ink"
                            : "bg-surface-2 text-muted hover:text-fg"
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-muted">Altyazı Senkron</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSubOffset((o) => Math.round((o - 0.5) * 10) / 10)}
                      className="rounded bg-surface-2 px-2 py-1 text-fg hover:bg-line"
                    >
                      -0.5s
                    </button>
                    <span className="w-11 text-center tabular-nums text-accent">
                      {subOffset > 0 ? `+${subOffset}s` : `${subOffset}s`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSubOffset((o) => Math.round((o + 0.5) * 10) / 10)}
                      className="rounded bg-surface-2 px-2 py-1 text-fg hover:bg-line"
                    >
                      +0.5s
                    </button>
                  </div>
                </div>
              </>
            )}

            <div className="flex items-center justify-between">
              <span className="text-muted">Uyku Zamanlayıcı</span>
              <select
                value={sleepMin}
                onChange={(e) => setSleepMin(Number(e.target.value))}
                className="rounded-lg border border-line bg-surface-2 px-2 py-1 text-fg"
              >
                <option value={0}>Kapalı</option>
                <option value={15}>15 dk</option>
                <option value={30}>30 dk</option>
                <option value={45}>45 dk</option>
                <option value={60}>60 dk</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Alt özel sinematik kontrol çubuğu */}
      {!status && !error && (
        <div
          className={`absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/95 via-black/70 to-transparent px-5 pb-4 pt-10 transition-opacity duration-200 ${
            controlsVisible || settingsOpen ? "opacity-100" : "pointer-events-none opacity-0"
          }`}
        >
          {/* Zaman çubuğu */}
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
                  if (videoRef.current)
                    videoRef.current.currentTime = Math.max(0, videoRef.current.currentTime - 10);
                }}
                className="rounded-lg p-2 text-fg/90 hover:bg-white/10"
                title="10 saniye geri"
              >
                <RotateCcw className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  if (videoRef.current) videoRef.current.currentTime += 10;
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

              {activeSource && activeSource.subtitles.length > 0 && (
                <div className="flex items-center gap-1 rounded-lg border border-line bg-surface/80 px-2 py-1 text-xs">
                  <Subtitles className="h-3.5 w-3.5 text-accent" />
                  <select
                    value={activeSub}
                    onChange={(e) => setActiveSub(Number(e.target.value))}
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
