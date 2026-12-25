import { getCurrentWindow } from "@tauri-apps/api/window";
import Hls from "hls.js";
import {
  AlertCircle,
  AudioLines,
  Cast,
  Download,
  Loader2,
  Maximize2,
  Minimize2,
  Moon,
  Pause,
  PictureInPicture2,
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
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchSkipSegments, type SkipSegment } from "@/lib/intro";
import {
  fetchOnlineSubtitleVtt,
  searchOnlineSubtitles,
  type OnlineSubtitle,
} from "@/lib/online-subs";
import {
  getAudioBoost,
  getAudioPref,
  getAutoSubSync,
  getMediaLangMemory,
  getNightMode,
  getSecondarySubLangPref,
  getSubtitleBg,
  getSubtitleColor,
  getSubtitleLangPref,
  getSubtitleOutline,
  getSubtitlePos,
  getSubtitleSize,
  getVideoFitMode,
  markSourceFailed,
  markSourceWorking,
  pickBestAudioTrackIndex,
  pickBestSubtitleIndex,
  setAudioBoost,
  setAudioPref,
  setAutoSubSync,
  setMediaLangMemory,
  setNightMode,
  setSecondarySubLangPref,
  setSubtitleBg,
  setSubtitleColor,
  setSubtitleOutline,
  setSubtitlePos,
  setSubtitleSize,
  setVideoFitMode,
  sortSources,
  subtitleTrackMatchesLang,
  type AudioPref,
  type SubtitleBg,
  type SubtitleColor,
  type SubtitleLangPref,
  type SubtitleOutline,
  type SubtitlePos,
  type SubtitleSize,
  type VideoFitMode,
} from "@/lib/player-prefs";
import {
  desktopApi,
  isIOS,
  isTauriRuntime,
  playableSources,
  type ScraperMediaItem,
  type StreamVariant,
  type SubtitleTrack,
} from "@/lib/tauri-api";
import type { TmdbMediaType } from "@/lib/tmdb";
import { useSchedules } from "@/lib/use-schedules";
import { nextAired } from "../../../shared/episodes";
import { subtitleTime } from "../../../shared/subtitle-sync";
import {
  savePlaybackProgress,
  setItemStatus,
  toggleEpisodeWatched,
} from "@/lib/tracker";
import type { SpeechCurve } from "@/lib/auto-sync";
import { cueAt, cuesToVtt, parseSubtitleText, type SubtitleCue } from "@/lib/vtt";
import { CastModal } from "./CastModal";
import {
  canPlayHlsNatively,
  embeddedTextTracks,
  enterNativeFullscreen,
  nativeAudioTracks,
  onNativeTracksChange,
  selectNativeAudioTrack,
  syncFullscreenTrack,
} from "./player/native-media";
import { PlayerSettingsMenu } from "./player/PlayerSettingsMenu";
import { useAudioEffects } from "./player/use-audio-effects";
import { useDiscordPresence } from "./player/use-discord-presence";
import { useMediaSession } from "./player/use-media-session";
import { SubtitleOverlay } from "./player/SubtitleOverlay";
import { formatOffset, SubtitleSyncPanel } from "./player/SubtitleSyncPanel";
import { useReferenceCurves, useSpeech, useSubtitleSync } from "./player/use-subtitle-sync";
import { WindowControls } from "./WindowControls";

const EMPTY_CUES: SubtitleCue[] = [];
const NO_REFERENCES: SpeechCurve[] = [];

export interface PlayRequest {
  title: string;
  originalTitle?: string;
  originalLanguage?: string;
  tmdbId?: number;
  mediaType?: TmdbMediaType;
  season?: number;
  episode?: number;
  poster?: string | null;
  runtime?: number;
  directUrl?: string;
  directLabel?: string;
  directSubUrl?: string;
  directSubLabel?: string;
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
  const mediaKey =
    request.tmdbId && request.mediaType ? `${request.mediaType}:${request.tmdbId}` : null;
  const mediaMem = useMemo(() => getMediaLangMemory(mediaKey), [mediaKey]);

  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  /** iPhone'da WebKit'in çalamadığı akışlar: bunlar hls.js ile yeniden denenir. */
  const nativeFailedRef = useRef(new Set<string>());
  const [nativeRetry, setNativeRetry] = useState(0);
  /** Akış WebKit'in kendi HLS oynatıcısıyla mı çalıyor (iPhone)? */
  const [nativeHls, setNativeHls] = useState(false);
  /** iPhone'un yerel tam ekranı (webkitEnterFullscreen) açık mı? */
  const [nativeFullscreen, setNativeFullscreen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const hideTimerRef = useRef<number | null>(null);
  const osdTimerRef = useRef<number | null>(null);
  const playbackRateRef = useRef(1);
  const lastSavedSecRef = useRef(-1);
  const matchesRef = useRef<ScraperMediaItem[]>([]);
  const matchIdxRef = useRef(0);
  const autoFailCountRef = useRef(0);
  const lastSubIdxRef = useRef<number>(0);
  const outroDismissedRef = useRef(false);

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
  // Dokunmatikte videoya dokunmak kontrolleri açar/kapatır; parmak indiğindeki durum.
  const controlsVisibleRef = useRef(true);
  controlsVisibleRef.current = controlsVisible;
  const touchSawControlsRef = useRef<boolean | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [castOpen, setCastOpen] = useState(false);
  const [osd, setOsd] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  // Kalite, ses, hız, altyazı ve tercihler
  const [levels, setLevels] = useState<{ index: number; height: number }[]>([]);
  const [activeLevel, setActiveLevel] = useState<number>(-1);
  const [audioTracks, setAudioTracks] = useState<{ index: number; label: string }[]>([]);
  const [activeAudioTrack, setActiveAudioTrack] = useState<number>(0);
  const [hlsSubTracks, setHlsSubTracks] = useState<SubtitleTrack[]>([]);
  const [hlsCues, setHlsCues] = useState<SubtitleCue[]>([]);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [audioPref, setAudioPrefState] = useState<AudioPref>(
    () => mediaMem?.audioPref ?? getAudioPref(),
  );
  const [activeSub, setActiveSub] = useState<number>(0);
  const [cues, setCues] = useState<SubtitleCue[]>([]);
  const [secondarySubLang, setSecondarySubLangState] = useState<SubtitleLangPref>(
    () => mediaMem?.secondarySubLang ?? getSecondarySubLangPref(),
  );
  const [secondaryCues, setSecondaryCues] = useState<SubtitleCue[]>([]);
  const [externalSub, setExternalSub] = useState<{ name: string; cues: SubtitleCue[] } | null>(null);
  const [externalSubBytes, setExternalSubBytes] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [externalEncoding, setExternalEncoding] = useState<"utf-8" | "windows-1254">("utf-8");
  const [subSize, setSubSizeState] = useState<SubtitleSize>(getSubtitleSize);
  const [subBg, setSubBgState] = useState<SubtitleBg>(getSubtitleBg);
  const [subColor, setSubColorState] = useState<SubtitleColor>(getSubtitleColor);
  const [subPos, setSubPosState] = useState<SubtitlePos>(getSubtitlePos);
  const [subOutline, setSubOutlineState] = useState<SubtitleOutline>(getSubtitleOutline);
  const [autoSync, setAutoSync] = useState<boolean>(getAutoSubSync);
  const [syncOpen, setSyncOpen] = useState(false);
  const [sleepMin, setSleepMin] = useState<number>(0);
  const [markedWatched, setMarkedWatched] = useState(false);
  const [inferredNext, setInferredNext] = useState<PlayRequest["nextEpisode"] | null>(null);
  const [autoNextSec, setAutoNextSec] = useState<number | null>(null);
  const [skipSegments, setSkipSegments] = useState<SkipSegment[]>([]);
  const [audioBoost, setAudioBoostState] = useState<number>(getAudioBoost);
  const [nightMode, setNightModeState] = useState<boolean>(getNightMode);
  const [videoFit, setVideoFitState] = useState<VideoFitMode>(getVideoFitMode);
  const [activeHeight, setActiveHeight] = useState<number>(0);
  const [pipActive, setPipActive] = useState(false);

  const activeSource = sources[activeIdx] ?? null;
  const activeSkipSegment = useMemo(
    () =>
      skipSegments.find(
        (s) => s.kind !== "outro" && currentTime >= s.start && currentTime < s.end - 1,
      ) ?? null,
    [skipSegments, currentTime],
  );
  const inOutroSegment = useMemo(
    () =>
      skipSegments.some(
        (s) => s.kind === "outro" && currentTime >= s.start && currentTime < s.end,
      ),
    [skipSegments, currentTime],
  );
  const bufferAhead = Math.max(0, Math.round(buffered - currentTime));
  const combinedSubtitles = useMemo(
    () => [...(activeSource?.subtitles ?? []), ...hlsSubTracks],
    [activeSource, hlsSubTracks],
  );
  const seriesId = request.mediaType === "tv" ? request.tmdbId : undefined;
  const schedules = useSchedules(seriesId ? [seriesId] : []);
  const schedule = seriesId && schedules[seriesId];
  const nextEp = useMemo(() => {
    const suggested = request.nextEpisode ?? inferredNext;
    if (!schedule || !request.season || !request.episode) return suggested;
    const next = nextAired(schedule, { season: request.season, episode: request.episode });
    if (!next) return null;
    return { ...next, title: suggested?.season === next.season && suggested.episode === next.episode
      ? suggested.title : undefined };
  }, [schedule, request.season, request.episode, request.nextEpisode, inferredNext]);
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
      outroDismissedRef.current = false;
      matchIdxRef.current = idx;
      setMatchIdx(idx);

      const effectiveAudio =
        request.originalLanguage === "tr" ? "dub" : audioPref;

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
          const list = sortSources(playableSources(stream), effectiveAudio);
          if (!list.length) {
            tryFailoverOrError("Çalışan bir video akışı bulunamadı.");
            return;
          }
          setSources(list);
          setStatus("");
        } else {
          setStatus(`${matched.providerName} · ${matched.title} akışları çözülüyor…`);
          const stream = await desktopApi.movieStream(matched, forceRefresh);
          const list = sortSources(playableSources(stream), effectiveAudio);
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
      outroDismissedRef.current = false;

      if (request.directUrl) {
        setSources([
          {
            label: request.directLabel || "Canlı Yayın",
            streamUrl: request.directUrl,
            referer: "",
            quality: "Canlı",
            isHls: request.directUrl.includes(".m3u8"),
            subtitles: request.directSubUrl
              ? [
                  {
                    file: request.directSubUrl,
                    label: request.directSubLabel || "Türkçe",
                    language: "tr",
                    default: true,
                  },
                ]
              : [],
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

  // Jenerik / özet atlama segmentlerini getir
  useEffect(() => {
    if (!request.tmdbId || !request.mediaType) {
      setSkipSegments([]);
      return;
    }
    let alive = true;
    void fetchSkipSegments({
      tmdbId: request.tmdbId,
      mediaType: request.mediaType,
      season: request.season,
      episode: request.episode,
    }).then((segs) => {
      if (alive) setSkipSegments(segs);
    });
    return () => {
      alive = false;
    };
  }, [request.tmdbId, request.mediaType, request.season, request.episode]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activeSource) return;

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    setLevels([]);
    setActiveLevel(-1);
    setActiveHeight(0);
    setAudioTracks([]);
    setActiveAudioTrack(0);
    setHlsSubTracks([]);
    setHlsCues([]);

    const url = activeSource.streamUrl;
    const isHls = activeSource.isHls || url.includes(".m3u8") || url.includes("/hls");
    // iPhone: önce WebKit'in kendi HLS oynatıcısı (gerçek tam ekran, PiP, kilit
    // ekranı); çalamazsa aynı kaynak hls.js ile denenir.
    const preferNative =
      isIOS() && isHls && canPlayHlsNatively(video) && !nativeFailedRef.current.has(url);
    const useHlsJs = isHls && Hls.isSupported() && !preferNative;
    setNativeHls(!useHlsJs && isHls);
    const retryWithHlsJs = () => {
      if (!preferNative || !Hls.isSupported()) return false;
      nativeFailedRef.current.add(url);
      setNativeRetry((n) => n + 1);
      return true;
    };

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

    let ready = false;
    const clearWatchdog = () => {
      ready = true;
      window.clearTimeout(watchdog);
    };
    const watchdog = window.setTimeout(() => {
      if (ready) return;
      if (retryWithHlsJs()) return;
      if (activeIdx + 1 < sources.length || matchIdxRef.current + 1 < matchesRef.current.length) {
        flashOsd("Kaynak yanıt vermedi, sıradaki deneniyor…");
        handleFatalFailure();
      }
    }, 8000);

    video.addEventListener("canplay", clearWatchdog, { once: true });

    let stopNativeTracks: (() => void) | null = null;
    const onNativeError = () => {
      if (!retryWithHlsJs()) handleFatalFailure();
    };

    if (useHlsJs) {
      const hls = new Hls({
        maxBufferLength: 60,
        maxMaxBufferLength: 120,
        enableWorker: true,
      });
      hlsRef.current = hls;
      hls.subtitleDisplay = false;
      hls.loadSource(url);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
        clearWatchdog();
        markSourceWorking(activeSource);
        const lvls = data.levels
          .map((l, index) => ({ index, height: l.height }))
          .filter((l) => l.height > 0);
        setLevels(lvls);
        if (lvls.length > 0) {
          const top = Math.max(...lvls.map((l) => l.height));
          setActiveHeight(top);
        }
        applyResume();
        video.playbackRate = playbackRateRef.current;
        void video.play().catch(() => {});
      });
      hls.on(Hls.Events.LEVEL_SWITCHED, (_evt, data) => {
        const h = hls.levels[data.level]?.height ?? 0;
        if (h > 0) setActiveHeight(h);
      });
      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, (_evt, data) => {
        if (!data.audioTracks.length) return;
        const mapped = data.audioTracks.map((t, index) => ({
          index,
          label: t.name || t.lang || `Ses ${index + 1}`,
        }));
        setAudioTracks(mapped);
        const idx = pickBestAudioTrackIndex(
          data.audioTracks,
          mediaMem?.audioPref ?? getAudioPref(),
          request.originalLanguage,
        );
        if (idx >= 0) {
          hls.audioTrack = idx;
          setActiveAudioTrack(idx);
        } else {
          setActiveAudioTrack(hls.audioTrack >= 0 ? hls.audioTrack : 0);
        }
      });
      hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, (_evt, data) => {
        const mapped: SubtitleTrack[] = data.subtitleTracks.map((t, idx) => ({
          file: `hls:${idx}`,
          label: t.name || t.lang || `Gömülü ${idx + 1}`,
          language: t.lang ?? "",
          default: Boolean(t.default),
        }));
        setHlsSubTracks(mapped);
      });
      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (data.fatal) handleFatalFailure();
      });
    } else {
      video.src = url;
      video.addEventListener(
        "loadedmetadata",
        () => {
          clearWatchdog();
          markSourceWorking(activeSource);
          if (video.videoHeight > 0) setActiveHeight(video.videoHeight);
          applyResume();
          video.playbackRate = playbackRateRef.current;
        },
        { once: true },
      );
      video.addEventListener("error", onNativeError, { once: true });
      if (isHls) {
        // WebKit HLS içindeki ses ve altyazı izlerini kendisi sunar.
        let audioPicked = false;
        const syncNativeTracks = () => {
          setHlsSubTracks(
            embeddedTextTracks(video).map((t, idx) => ({
              file: `hls:${idx}`,
              label: t.label || t.language || `Gömülü ${idx + 1}`,
              language: t.language ?? "",
              default: false,
            })),
          );
          const audio = nativeAudioTracks(video);
          if (audio.length < 2) return;
          setAudioTracks(
            audio.map((t, index) => ({ index, label: t.label || t.language || `Ses ${index + 1}` })),
          );
          if (!audioPicked) {
            audioPicked = true;
            const idx = pickBestAudioTrackIndex(
              audio.map((t) => ({ name: t.label, lang: t.language })),
              mediaMem?.audioPref ?? getAudioPref(),
              request.originalLanguage,
            );
            if (idx >= 0) selectNativeAudioTrack(video, idx);
          }
          setActiveAudioTrack(Math.max(0, nativeAudioTracks(video).findIndex((t) => t.enabled)));
        };
        stopNativeTracks = onNativeTracksChange(video, syncNativeTracks);
        video.addEventListener("loadedmetadata", syncNativeTracks, { once: true });
      }
      void video.play().catch(() => {});
    }

    return () => {
      window.clearTimeout(watchdog);
      video.removeEventListener("canplay", clearWatchdog);
      video.removeEventListener("error", onNativeError);
      stopNativeTracks?.();
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [
    activeSource,
    activeIdx,
    sources.length,
    request.resumeAt,
    request.originalLanguage,
    mediaMem?.audioPref,
    loadForMatch,
    flashOsd,
    nativeRetry,
  ]);

  // Kaynak ve gömülü altyazılar güncellendiğinde en uygun altyazıyı seç + gerekirse online yedek çek
  useEffect(() => {
    const desiredLang = mediaMem?.subLang ?? getSubtitleLangPref();
    const best = pickBestSubtitleIndex(
      combinedSubtitles,
      desiredLang,
      request.originalLanguage,
      !mediaMem?.subLang,
    );
    setActiveSub(best);
    if (best >= 0) lastSubIdxRef.current = best;

    const hasDesiredTrack =
      desiredLang === "off" ||
      (request.originalLanguage === "tr" && desiredLang === "tr" && !mediaMem?.subLang) ||
      combinedSubtitles.some((s) => subtitleTrackMatchesLang(s, desiredLang));

    if (
      activeSource &&
      !hasDesiredTrack &&
      !externalSub &&
      request.tmdbId &&
      request.mediaType
    ) {
      let alive = true;
      void searchOnlineSubtitles({
        tmdbId: request.tmdbId,
        mediaType: request.mediaType,
        season: request.season,
        episode: request.episode,
        lang: desiredLang,
      }).then(async (list) => {
        if (!alive || !list.length) return;
        const vtt = await fetchOnlineSubtitleVtt(list[0].vttUrl);
        if (!alive || !vtt) return;
        const parsed = parseSubtitleText(vtt);
        if (parsed.length > 0) {
          setExternalSub({ name: `${list[0].label} (Online)`, cues: parsed });
        }
      });
      return () => {
        alive = false;
      };
    }
  }, [
    activeSource,
    combinedSubtitles,
    mediaMem?.subLang,
    request.originalLanguage,
    request.tmdbId,
    request.mediaType,
    request.season,
    request.episode,
    externalSub,
  ]);

  // Seçili altyazı harici VTT ise indir, HLS gömülü ise textTracks üzerinden oku
  useEffect(() => {
    const sub = activeSub >= 0 ? combinedSubtitles[activeSub] : null;
    if (!sub?.file) {
      setCues([]);
      setHlsCues([]);
      if (hlsRef.current) hlsRef.current.subtitleTrack = -1;
      return;
    }

    if (sub.file.startsWith("hls:")) {
      setCues([]);
      const hlsIdx = Number(sub.file.slice(4));
      if (hlsRef.current && Number.isFinite(hlsIdx)) {
        hlsRef.current.subtitleTrack = hlsIdx;
      }
      const video = videoRef.current;
      if (!video) return;
      const syncTextTracks = () => {
        // Sayfanın tam ekran izi ve meta veri izleri sayılmaz (native-media.ts).
        const tracks = embeddedTextTracks(video);
        for (let i = 0; i < tracks.length; i++) {
          const t = tracks[i]!;
          if (i === hlsIdx) {
            t.mode = "hidden";
            const list: SubtitleCue[] = [];
            if (t.cues) {
              for (let c = 0; c < t.cues.length; c++) {
                const cue = t.cues[c] as VTTCue;
                if (cue.text) {
                  list.push({ start: cue.startTime, end: cue.endTime, text: cue.text });
                }
              }
            }
            setHlsCues(list);
          } else {
            t.mode = "disabled";
          }
        }
      };
      syncTextTracks();
      const timer = window.setInterval(syncTextTracks, 1000);
      return () => window.clearInterval(timer);
    }

    if (hlsRef.current) hlsRef.current.subtitleTrack = -1;
    setHlsCues([]);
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
  }, [activeSub, combinedSubtitles]);

  const activeCues = externalSub ? externalSub.cues : hlsCues.length ? hlsCues : cues;
  const shownCues = externalSub || activeSub >= 0 ? activeCues : EMPTY_CUES;

  // Eşitleme: film dinlenir, dışarıdan gelen altyazı ayrıca kaynağın kendi altyazılarıyla
  // karşılaştırılır. Elle ayar yapılırsa otomatik o altyazıya karışmaz.
  const autoWanted = autoSync && Boolean(request.tmdbId) && !status && !error;
  const speech = useSpeech(
    activeSource?.streamUrl,
    autoWanted && (shownCues.length > 0 || secondaryCues.length > 0),
    playing,
  );
  const references = useReferenceCurves(
    combinedSubtitles.filter((s) => !s.file.startsWith("hls:")).map((s) => s.file),
    autoWanted && Boolean(externalSub),
  );
  const syncBase =
    mediaKey && activeSource
      ? `${mediaKey}:${request.season ?? 0}:${request.episode ?? 0}|${activeSource.label}|`
      : "";
  const primarySync = useSubtitleSync({
    id: syncBase && syncBase + (externalSub?.name ?? combinedSubtitles[activeSub]?.label ?? ""),
    cues: shownCues,
    speech,
    references,
    auto: autoWanted,
    videoRef,
    onAutoSync: () => flashOsd("Altyazı kendiliğinden eşitlendi"),
  });
  const secondarySync = useSubtitleSync({
    id: syncBase && `${syncBase}2:${secondarySubLang}`,
    cues: secondarySubLang === "off" ? EMPTY_CUES : secondaryCues,
    speech,
    references: NO_REFERENCES,
    auto: autoWanted,
    videoRef,
  });
  const primaryTime = subtitleTime(primarySync.sync, currentTime);
  const activeSubtitleText = cueAt(shownCues, primaryTime);
  const secondarySubtitleText =
    secondarySubLang === "off"
      ? ""
      : cueAt(
          secondaryCues,
          // Otomatik henüz oturtmadıysa elle yapılan ayar iki altyazıya birden uygulanır.
          secondarySync.state === "waiting" && primarySync.state === "manual"
            ? primaryTime
            : subtitleTime(secondarySync.sync, currentTime),
        );
  const moveSubtitle = primarySync.move;

  // iPhone yerel tam ekranı: sayfadaki altyazı katmanı orada görünmez, aynı
  // satırlar videonun kendi altyazı izine yazılır (yalnızca tam ekranda gösterilir).
  const fullscreenTrackKey = useRef("");
  const { sync } = primarySync;
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !isIOS()) return;
    const first = shownCues[0];
    const last = shownCues[shownCues.length - 1];
    // Gömülü altyazı her saniye yeniden okunuyor; içerik aynıysa izi baştan kurma.
    const key = `${shownCues.length}:${first?.start}:${last?.end}:${sync.offset}:${sync.scale}:${nativeFullscreen}`;
    if (key === fullscreenTrackKey.current) return;
    fullscreenTrackKey.current = key;
    syncFullscreenTrack(video, shownCues, sync, nativeFullscreen);
  }, [shownCues, sync, nativeFullscreen]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !isIOS()) return;
    const begin = () => setNativeFullscreen(true);
    const end = () => setNativeFullscreen(false);
    video.addEventListener("webkitbeginfullscreen", begin);
    video.addEventListener("webkitendfullscreen", end);
    return () => {
      video.removeEventListener("webkitbeginfullscreen", begin);
      video.removeEventListener("webkitendfullscreen", end);
    };
  }, []);

  // İkincil altyazıyı (Çift Altyazı) kaynaktan veya online'dan yükle
  useEffect(() => {
    if (secondarySubLang === "off" || !activeSource) {
      setSecondaryCues([]);
      return;
    }
    let alive = true;
    const localIdx = combinedSubtitles.findIndex(
      (s, i) => i !== activeSub && !s.file.startsWith("hls:") && subtitleTrackMatchesLang(s, secondarySubLang),
    );
    if (localIdx >= 0) {
      const sub = combinedSubtitles[localIdx];
      fetch(sub.file)
        .then((r) => (r.ok ? r.text() : ""))
        .then((txt) => {
          if (alive) setSecondaryCues(parseSubtitleText(txt));
        })
        .catch(() => {
          if (alive) setSecondaryCues([]);
        });
    } else if (request.tmdbId && request.mediaType) {
      void searchOnlineSubtitles({
        tmdbId: request.tmdbId,
        mediaType: request.mediaType,
        season: request.season,
        episode: request.episode,
        lang: secondarySubLang,
      }).then(async (list) => {
        if (!alive || !list.length) return;
        const vtt = await fetchOnlineSubtitleVtt(list[0].vttUrl);
        if (alive && vtt) setSecondaryCues(parseSubtitleText(vtt));
      });
    } else {
      setSecondaryCues([]);
    }
    return () => {
      alive = false;
    };
  }, [
    secondarySubLang,
    activeSource,
    combinedSubtitles,
    activeSub,
    request.tmdbId,
    request.mediaType,
    request.season,
    request.episode,
  ]);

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
    const video = videoRef.current;
    const onEnterPip = () => setPipActive(true);
    const onLeavePip = () => setPipActive(false);
    document.addEventListener("fullscreenchange", onFs);
    video?.addEventListener("enterpictureinpicture", onEnterPip);
    video?.addEventListener("leavepictureinpicture", onLeavePip);
    return () => {
      document.removeEventListener("fullscreenchange", onFs);
      video?.removeEventListener("enterpictureinpicture", onEnterPip);
      video?.removeEventListener("leavepictureinpicture", onLeavePip);
      if (osdTimerRef.current) window.clearTimeout(osdTimerRef.current);
      if (isTauriRuntime()) {
        void getCurrentWindow().setFullscreen(false).catch(() => {});
        void getCurrentWindow().setAlwaysOnTop(false).catch(() => {});
      }
    };
  }, []);

  useDiscordPresence(videoRef, {
    playing,
    title: request.title,
    mediaType: request.mediaType,
    season: request.season,
    episode: request.episode,
  });
  useAudioEffects(videoRef, { boost: audioBoost, nightMode, sourceKey: activeSource, nativeHls });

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
    // iPhone'da öğe tam ekranı yok: videonun kendi tam ekranı açılır (döner, PiP ve
    // AirPlay sunar; altyazı native-media.ts'teki izle gelir). WebKit reddederse
    // oynatıcı CSS ile yatay çevrilir (index.css → .player-rotated).
    if (isIOS()) {
      const video = videoRef.current;
      if (!fullscreen && video && enterNativeFullscreen(video)) return;
      setFullscreen((f) => !f);
      return;
    }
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
  }, [fullscreen]);

  const togglePin = useCallback(() => {
    if (!isTauriRuntime()) return;
    const win = getCurrentWindow();
    const next = !pinned;
    setPinned(next);
    void win.setAlwaysOnTop(next).catch(() => {});
    flashOsd(next ? "Üstte Sabitlendi" : "Sabitleme Kaldırıldı");
  }, [pinned, flashOsd]);

  const togglePip = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !document.pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await video.requestPictureInPicture();
      }
    } catch {
      flashOsd("Mini pencere açılamadı");
    }
  }, [flashOsd]);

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

  // Jenerik / son 30 sn başladığında sıradaki bölüm geri sayımını otomatik başlat
  useEffect(() => {
    if (!nextEp || !onSwitchRequest || status || error || outroDismissedRef.current) return;
    if (autoNextSec !== null) return;
    const nearEnd = duration > 180 && duration - currentTime <= 30 && duration - currentTime > 1;
    if (inOutroSegment || nearEnd) {
      setAutoNextSec(10);
    }
  }, [
    nextEp,
    onSwitchRequest,
    status,
    error,
    autoNextSec,
    inOutroSegment,
    duration,
    currentTime,
  ]);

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

  // Windows donanım medya tuşları, MediaSession kartı ve iPhone kilit ekranı
  useMediaSession(videoRef, {
    title: request.title,
    season: request.season,
    episode: request.episode,
    poster: request.poster,
    sourceLabel: activeSource?.label,
    onNext: nextEp && onSwitchRequest ? goNextEpisode : null,
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (castOpen) setCastOpen(false);
        else if (settingsOpen) setSettingsOpen(false);
        else if (syncOpen) setSyncOpen(false);
        else onClose();
        return;
      }
      // Replik aranırken harfler kısayol sayılmasın.
      if (e.target instanceof HTMLInputElement && /^(search|text)$/.test(e.target.type)) return;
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
        } else if (combinedSubtitles.length) {
          if (activeSub >= 0) {
            lastSubIdxRef.current = activeSub;
            setActiveSub(-1);
            setMediaLangMemory(mediaKey, { subLang: "off" });
            flashOsd("Altyazı Kapalı");
          } else {
            const restore = lastSubIdxRef.current >= 0 ? lastSubIdxRef.current : 0;
            setActiveSub(restore);
            flashOsd("Altyazı Açık");
          }
        }
        pokeControls();
      } else if (e.key.toLowerCase() === "g") {
        flashOsd(`Altyazı: ${formatOffset(moveSubtitle(-0.25).offset)}`);
      } else if (e.key.toLowerCase() === "h") {
        flashOsd(`Altyazı: ${formatOffset(moveSubtitle(0.25).offset)}`);
      } else if (e.key.toLowerCase() === "f") {
        toggleFullscreen();
      } else if (e.key.toLowerCase() === "z") {
        setVideoFitState((prev) => {
          const next: VideoFitMode =
            prev === "contain" ? "cover" : prev === "cover" ? "zoom" : "contain";
          setVideoFitMode(next);
          flashOsd(
            next === "contain" ? "Oran: Sığdır" : next === "cover" ? "Oran: Doldur" : "Oran: Yakınlaştır",
          );
          return next;
        });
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
    syncOpen,
    moveSubtitle,
    togglePlay,
    toggleFullscreen,
    pokeControls,
    flashOsd,
    externalSub,
    combinedSubtitles.length,
    activeSub,
    mediaKey,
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
      const bytes = new Uint8Array(await file.arrayBuffer());
      const enc: "utf-8" | "windows-1254" = "utf-8";
      const text = new TextDecoder(enc).decode(bytes);
      const parsed = parseSubtitleText(text);
      if (!parsed.length) {
        flashOsd("Altyazı dosyası okunamadı");
        return;
      }
      setExternalEncoding(enc);
      setExternalSubBytes({ name: file.name, bytes });
      setExternalSub({ name: file.name, cues: parsed });
      flashOsd(`Altyazı yüklendi: ${file.name}`);
    } catch {
      flashOsd("Altyazı dosyası açılamadı");
    }
  };

  const toggleExternalEncoding = () => {
    if (!externalSubBytes) return;
    const nextEnc: "utf-8" | "windows-1254" =
      externalEncoding === "utf-8" ? "windows-1254" : "utf-8";
    const text = new TextDecoder(nextEnc).decode(externalSubBytes.bytes);
    const parsed = parseSubtitleText(text);
    setExternalEncoding(nextEnc);
    setExternalSub({ name: externalSubBytes.name, cues: parsed });
    flashOsd(`Kodlama: ${nextEnc.toUpperCase()}`);
  };

  const handleSelectOnlineSub = async (sub: OnlineSubtitle) => {
    const vtt = await fetchOnlineSubtitleVtt(sub.vttUrl);
    if (!vtt) {
      flashOsd("Altyazı indirilemedi");
      return;
    }
    const parsed = parseSubtitleText(vtt);
    if (!parsed.length) {
      flashOsd("Altyazı boş");
      return;
    }
    setExternalSub({ name: `${sub.label} (${sub.source})`, cues: parsed });
    const langCode = sub.language.toLowerCase().slice(0, 2);
    if (langCode === "tr" || langCode === "en" || langCode === "de" || langCode === "fr" || langCode === "es") {
      setMediaLangMemory(mediaKey, { subLang: langCode as SubtitleLangPref });
    }
    flashOsd(`Altyazı yüklendi: ${sub.label}`);
  };

  const handleQualityChange = (levelIdx: number) => {
    setActiveLevel(levelIdx);
    if (hlsRef.current) hlsRef.current.currentLevel = levelIdx;
  };

  const handleAudioTrackChange = (trackIdx: number) => {
    setActiveAudioTrack(trackIdx);
    if (hlsRef.current) hlsRef.current.audioTrack = trackIdx;
    else if (videoRef.current) selectNativeAudioTrack(videoRef.current, trackIdx);
    const label = audioTracks.find((t) => t.index === trackIdx)?.label ?? "";
    const inferredPref: AudioPref = /\btr\b|türk|turk/i.test(label) ? "dub" : "sub";
    setMediaLangMemory(mediaKey, { audioPref: inferredPref });
    if (label) flashOsd(`Ses: ${label}`);
  };

  const handleAudioPrefChange = (pref: AudioPref) => {
    setAudioPrefState(pref);
    setAudioPref(pref);
    setMediaLangMemory(mediaKey, { audioPref: pref });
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

  const handleSubColorChange = (color: SubtitleColor) => {
    setSubColorState(color);
    setSubtitleColor(color);
  };

  const handleSubPosChange = (pos: SubtitlePos) => {
    setSubPosState(pos);
    setSubtitlePos(pos);
  };

  const handleSubOutlineChange = (outline: SubtitleOutline) => {
    setSubOutlineState(outline);
    setSubtitleOutline(outline);
  };

  const handleSecondarySubLangChange = (lang: SubtitleLangPref) => {
    setSecondarySubLangState(lang);
    setSecondarySubLangPref(lang);
    setMediaLangMemory(mediaKey, { secondarySubLang: lang });
  };

  const handleAudioBoostChange = (boost: number) => {
    setAudioBoostState(boost);
    setAudioBoost(boost);
    flashOsd(`Ses Düzeyi %${Math.round(boost * 100)}`);
  };

  const handleNightModeChange = (enabled: boolean) => {
    setNightModeState(enabled);
    setNightMode(enabled);
    flashOsd(enabled ? "Gece Modu Açık" : "Gece Modu Kapalı");
  };

  const handleVideoFitChange = (mode: VideoFitMode) => {
    setVideoFitState(mode);
    setVideoFitMode(mode);
  };

  const handleOpenExternalPlayer = (player: "vlc" | "mpv") => {
    if (!activeSource) return;
    void desktopApi
      .openExternalPlayer(player, activeSource.streamUrl)
      .then(() => {
        videoRef.current?.pause();
        flashOsd(`${player.toUpperCase()} içinde açıldı`);
      })
      .catch((err) => {
        flashOsd(err instanceof Error ? err.message : `${player} açılamadı`);
      });
  };

  const handleStartOfflineDownload = () => {
    if (!activeSource || !isTauriRuntime()) return;
    const dlId = request.tmdbId
      ? `${request.mediaType ?? "movie"}-${request.tmdbId}${
          request.season && request.episode ? `-s${request.season}e${request.episode}` : ""
        }`
      : `dl-${Date.now().toString(36)}`;
    const selectedSub = activeSub >= 0 ? combinedSubtitles[activeSub] : undefined;
    const subVtt = activeCues.length > 0 ? cuesToVtt(activeCues) : undefined;
    const subLabel = externalSub?.name || selectedSub?.label || (subVtt ? "Altyazı" : undefined);

    void desktopApi
      .offlineStart({
        id: dlId,
        title: request.title,
        tmdbId: request.tmdbId,
        mediaType: request.mediaType,
        season: request.season,
        episode: request.episode,
        poster: request.poster ?? undefined,
        quality: activeHeight > 0 ? `${activeHeight}p` : activeSource.quality || undefined,
        streamUrl: activeSource.streamUrl,
        isHls: activeSource.isHls || activeSource.streamUrl.includes(".m3u8"),
        subtitleUrl:
          !subVtt && selectedSub?.file && selectedSub.file.startsWith("http")
            ? selectedSub.file
            : undefined,
        subtitleVtt: subVtt,
        subtitleLabel: subLabel,
      })
      .then(() => {
        flashOsd("Çevrimdışı indirme başlatıldı (İndirilenler sekmesi)");
      })
      .catch((err) => {
        flashOsd(err instanceof Error ? err.message : "İndirme başlatılamadı");
      });
  };

  return (
    <div
      ref={containerRef}
      onMouseMove={pokeControls}
      onPointerDown={(e) => {
        if (e.pointerType === "touch") touchSawControlsRef.current = controlsVisibleRef.current;
      }}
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
      data-player-root
      className={`fixed inset-0 z-50 flex flex-col bg-black select-none ${isIOS() && fullscreen ? "player-rotated" : ""}`}
    >
      {/* Üst çubuk. Pencerenin yerel başlık çubuğu yok (decorations: false) ve
          oynatıcı uygulamanın başlığını örtüyor; pencere buradan taşınır. "deep":
          başlık yazısı dahil her yer sürükler, düğmeler ve seçim kutusu sürüklemez.
          Tam ekranda taşınacak pencere yok. */}
      <div
        data-tauri-drag-region={fullscreen ? undefined : "deep"}
        className={`absolute inset-x-0 top-0 z-20 player-safe-top flex flex-wrap items-center justify-between gap-3 bg-gradient-to-b from-black/90 via-black/60 to-transparent px-5 py-4 transition-opacity max-sm:gap-2 max-sm:px-3 max-sm:py-2 duration-200 ${
          controlsVisible || Boolean(status) || Boolean(error)
            ? "opacity-100"
            : "pointer-events-none opacity-0"
        }`}
      >
        <div className="min-w-0">
          <h2 className="truncate font-display text-2xl text-fg max-sm:text-base">
            {request.title}
            {request.season && request.episode ? (
              <span className="ml-2 font-sans text-sm font-semibold text-accent">
                S{request.season}E{request.episode}
              </span>
            ) : null}
          </h2>
          {activeSource && (
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted">
              <span className="truncate">{activeSource.label}</span>
              <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-fg/85">
                {activeHeight > 0 ? `${activeHeight}p` : activeSource.quality || "Akış"} ·{" "}
                {activeSource.isHls ? "HLS" : "MP4"}
                {bufferAhead > 0 ? ` · +${bufferAhead}s` : ""}
              </span>
            </div>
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
              className="max-w-[180px] rounded-lg border max-sm:max-w-[38vw] border-line bg-surface/90 px-2.5 py-1.5 text-xs text-fg backdrop-blur"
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
              className="max-w-[200px] rounded-lg border max-sm:max-w-[38vw] border-line bg-surface/90 px-2.5 py-1.5 text-xs text-fg backdrop-blur"
              title="Akış kaynağı seç"
            >
              {sources.map((s, idx) => (
                <option key={`${s.label}-${idx}`} value={idx}>
                  {s.label} {s.quality ? `(${s.quality})` : ""}
                </option>
              ))}
            </select>
          )}

          {isTauriRuntime() && activeSource && !request.directUrl && !activeSource.streamUrl.includes("/offline/") && (
            <button
              type="button"
              onClick={handleStartOfflineDownload}
              className="rounded-lg border border-line bg-surface/80 p-2 text-muted backdrop-blur hover:border-accent hover:text-accent"
              title="Çevrimdışı izlemek için indir"
            >
              <Download className="h-4 w-4" />
            </button>
          )}

          {isTauriRuntime() && !isIOS() && (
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
            title="Oynatıcıyı kapat (ESC)"
            aria-label="Oynatıcıyı kapat"
          >
            <X className="h-4 w-4" />
          </button>

          {/* Oynatıcı uygulamanın başlığını örttüğü için pencere düğmeleri burada da var.
              Ayraç, oynatıcıyı kapatan X ile pencereyi kapatan X'i ayırır. */}
          {!fullscreen && <WindowControls className="ml-1 border-l border-white/15 pl-1" />}
        </div>
      </div>

      {/* Video alanı */}
      <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-black">
        {dragOver && (
          <div className="pointer-events-none absolute inset-4 z-40 flex items-center justify-center rounded-md border-2 border-dashed border-accent bg-black/75 text-sm font-medium text-accent">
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
          <div className="mx-4 max-w-md rounded-md border border-danger/40 bg-surface p-6 text-center">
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
          onClick={() => {
            const sawControls = touchSawControlsRef.current;
            touchSawControlsRef.current = null;
            if (sawControls === null) {
              togglePlay();
              return;
            }
            // Dokunma: kontroller kapalıysa aç, açıksa gizle (oynat/duraklat düğmeden)
            if (sawControls && videoRef.current && !videoRef.current.paused) {
              if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
              setControlsVisible(false);
            } else {
              pokeControls();
            }
          }}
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
          className={`relative z-0 h-full w-full transition-transform duration-300 ${
            videoFit === "cover"
              ? "object-cover"
              : videoFit === "zoom"
                ? "scale-[1.15] object-cover"
                : "object-contain"
          } ${status || error ? "hidden" : "block"}`}
        />

        {osd && !status && !error && (
          <div className="pointer-events-none absolute left-1/2 top-20 z-30 -translate-x-1/2 rounded-full border border-line bg-black/80 px-4 py-1.5 text-xs font-semibold text-fg shadow-xl backdrop-blur">
            {osd}
          </div>
        )}

        {!status && !error && (
          <SubtitleOverlay
            text={activeSubtitleText}
            secondaryText={secondarySubtitleText}
            size={subSize}
            bg={subBg}
            color={subColor}
            pos={subPos}
            outline={subOutline}
            controlsRaised={controlsVisible || settingsOpen}
          />
        )}

        {/* Jeneriği / Özeti Atla */}
        {activeSkipSegment && !status && !error && !showNextBanner && (
          <button
            type="button"
            onClick={() => {
              if (videoRef.current) videoRef.current.currentTime = activeSkipSegment.end;
              flashOsd(activeSkipSegment.kind === "recap" ? "Özet Atlandı" : "Jenerik Atlandı");
            }}
            className="absolute bottom-24 right-6 z-30 max-sm:bottom-36 max-sm:right-3 inline-flex items-center gap-1.5 rounded-md border border-accent/60 bg-surface/95 px-4 py-2.5 text-xs font-semibold text-accent shadow-2xl backdrop-blur transition hover:bg-accent hover:text-accent-ink"
          >
            <SkipForward className="h-4 w-4" />
            {activeSkipSegment.kind === "recap" ? "Özeti Atla" : "Jeneriği Atla"}
          </button>
        )}

        {/* Sıradaki Bölüm (Auto-Next) */}
        {showNextBanner && nextEp && (
          <div className="absolute bottom-24 right-6 z-30 max-sm:bottom-36 max-sm:right-3 flex items-center gap-3 rounded-md border border-accent/40 bg-surface/95 p-4 shadow-2xl backdrop-blur">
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
                onClick={() => {
                  outroDismissedRef.current = true;
                  setAutoNextSec(null);
                }}
                className="rounded-md border border-line px-3 py-2 text-xs text-muted hover:text-fg"
              >
                İptal
              </button>
            )}
            <button
              type="button"
              onClick={goNextEpisode}
              className="inline-flex items-center gap-1.5 rounded-md bg-accent px-4 py-2 text-xs font-semibold text-accent-ink hover:brightness-110"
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

        {syncOpen && shownCues.length > 0 && !status && !error && (
          <SubtitleSyncPanel
            cues={shownCues}
            time={primaryTime}
            offset={sync.offset}
            state={primarySync.state}
            auto={autoSync}
            autoPossible={speech.available || references.length > 0}
            unsure={speech.minutes >= 10}
            onAutoChange={(on) => {
              setAutoSync(on);
              setAutoSubSync(on);
            }}
            onMove={moveSubtitle}
            onTap={(cue) => {
              primarySync.tapLine(cue);
              flashOsd("Altyazı eşitlendi");
            }}
            onRelease={primarySync.release}
            onClose={() => setSyncOpen(false)}
          />
        )}

        {settingsOpen && !status && !error && (
          <PlayerSettingsMenu
            audioPref={audioPref}
            onAudioPrefChange={handleAudioPrefChange}
            audioTracks={audioTracks}
            activeAudioTrack={activeAudioTrack}
            onAudioTrackChange={handleAudioTrackChange}
            levels={levels}
            activeLevel={activeLevel}
            onQualityChange={handleQualityChange}
            playbackRate={playbackRate}
            onPlaybackRateChange={(rate) => {
              setPlaybackRate(rate);
              flashOsd(`Hız ${rate}x`);
            }}
            hasSubtitles={Boolean(externalSub || combinedSubtitles.length || secondaryCues.length)}
            externalSubName={externalSub?.name ?? null}
            hasExternalBytes={Boolean(externalSubBytes)}
            externalEncoding={externalEncoding}
            onToggleExternalEncoding={toggleExternalEncoding}
            onUploadExternalSub={(file) => void loadExternalSubtitleFile(file)}
            onClearExternalSub={() => {
              setExternalSub(null);
              setExternalSubBytes(null);
            }}
            canSearchOnlineSub={Boolean(request.tmdbId && request.mediaType)}
            onSearchOnlineSub={(lang) =>
              searchOnlineSubtitles({
                tmdbId: request.tmdbId!,
                mediaType: request.mediaType!,
                season: request.season,
                episode: request.episode,
                lang,
              })
            }
            onSelectOnlineSub={(sub) => void handleSelectOnlineSub(sub)}
            secondarySubLang={secondarySubLang}
            onSecondarySubLangChange={handleSecondarySubLangChange}
            subSize={subSize}
            onSubSizeChange={handleSubSizeChange}
            subBg={subBg}
            onSubBgChange={handleSubBgChange}
            subColor={subColor}
            onSubColorChange={handleSubColorChange}
            subPos={subPos}
            onSubPosChange={handleSubPosChange}
            subOutline={subOutline}
            onSubOutlineChange={handleSubOutlineChange}
            subOffset={sync.offset}
            onSubOffsetDelta={moveSubtitle}
            onOpenSync={
              shownCues.length > 0
                ? () => {
                    setSettingsOpen(false);
                    setSyncOpen(true);
                  }
                : undefined
            }
            sleepMin={sleepMin}
            onSleepMinChange={setSleepMin}
            audioBoost={audioBoost}
            onAudioBoostChange={handleAudioBoostChange}
            nightMode={nightMode}
            onNightModeChange={handleNightModeChange}
            audioEffectsAvailable={!nativeHls}
            videoFit={videoFit}
            onVideoFitChange={handleVideoFitChange}
            canOpenExternal={isTauriRuntime() && !isIOS() && Boolean(activeSource)}
            onOpenExternalPlayer={handleOpenExternalPlayer}
          />
        )}
      </div>

      {/* Alt özel sinematik kontrol çubuğu */}
      {!status && !error && (
        <div
          className={`player-safe-bottom absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/95 via-black/70 to-transparent px-5 pb-4 pt-10 transition-opacity max-sm:px-3 max-sm:pb-3 duration-200 ${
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

          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <div className="flex items-center gap-2 max-sm:gap-1">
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
                  className="w-20 accent-[var(--accent)] ios:hidden"
                />
              </div>

              <span className="ml-2 text-xs tabular-nums text-fg/80">
                {formatTime(currentTime)} / {formatTime(duration)}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 max-sm:gap-1">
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

              {audioTracks.length > 1 && (
                <select
                  value={activeAudioTrack}
                  onChange={(e) => handleAudioTrackChange(Number(e.target.value))}
                  className="max-w-[130px] rounded-lg border border-line bg-surface/80 px-2 py-1 text-xs text-fg focus:outline-none"
                  title="Ses dili"
                >
                  {audioTracks.map((t) => (
                    <option key={t.index} value={t.index}>
                      {t.label}
                    </option>
                  ))}
                </select>
              )}

              {combinedSubtitles.length > 0 && !externalSub && (
                <div className="flex items-center gap-1 rounded-lg border border-line bg-surface/80 px-2 py-1 text-xs">
                  <Subtitles className="h-3.5 w-3.5 text-accent" />
                  <select
                    value={activeSub}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setActiveSub(val);
                      if (val >= 0) {
                        lastSubIdxRef.current = val;
                        const sub = combinedSubtitles[val];
                        const lang = sub?.language.toLowerCase().slice(0, 2);
                        if (lang === "tr" || lang === "en" || lang === "de" || lang === "fr" || lang === "es") {
                          setMediaLangMemory(mediaKey, { subLang: lang });
                        }
                      } else {
                        setMediaLangMemory(mediaKey, { subLang: "off" });
                      }
                    }}
                    className="bg-transparent text-xs text-fg focus:outline-none"
                  >
                    <option value={-1}>Kapalı</option>
                    {combinedSubtitles.map((sub, i) => (
                      <option key={`${sub.file}-${i}`} value={i}>
                        {sub.label || sub.language || `Altyazı ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {shownCues.length > 0 && (
                <button
                  type="button"
                  aria-expanded={syncOpen}
                  onClick={() => {
                    setSettingsOpen(false);
                    setSyncOpen((o) => !o);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs ${
                    syncOpen
                      ? "border-accent bg-accent text-accent-ink"
                      : "border-line bg-surface/80 text-fg hover:border-accent"
                  }`}
                  title="Altyazı kayıyorsa eşitle"
                >
                  <AudioLines className={`h-3.5 w-3.5 ${syncOpen ? "" : "text-accent"}`} />
                  Eşitle
                </button>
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

              {typeof document !== "undefined" && document.pictureInPictureEnabled && (
                <button
                  type="button"
                  onClick={() => void togglePip()}
                  className={`rounded-lg p-2 transition ${
                    pipActive ? "bg-accent text-accent-ink" : "text-fg/90 hover:bg-white/10"
                  }`}
                  title="Resim İçinde Resim (PiP)"
                >
                  <PictureInPicture2 className="h-4 w-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setSyncOpen(false);
                  setSettingsOpen((o) => !o);
                }}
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
