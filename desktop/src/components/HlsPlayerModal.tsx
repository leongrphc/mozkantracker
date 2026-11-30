import Hls from "hls.js";
import {
  AlertCircle,
  Loader2,
  Maximize2,
  Moon,
  RefreshCw,
  Subtitles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  desktopApi,
  isTauriRuntime,
  playableSources,
  type ScraperMediaItem,
  type StreamVariant,
} from "@/lib/tauri-api";
import type { TmdbMediaType } from "@/lib/tmdb";
import { savePlaybackProgress, toggleEpisodeWatched } from "@/lib/tracker";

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
}

interface HlsPlayerModalProps {
  request: PlayRequest;
  onClose: () => void;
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

export function HlsPlayerModal({ request, onClose }: HlsPlayerModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [status, setStatus] = useState<string>("Kaynaklar taranıyor…");
  const [error, setError] = useState<string | null>(null);
  const [sources, setSources] = useState<StreamVariant[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [activeSub, setActiveSub] = useState<number>(0);
  const [muted, setMuted] = useState(false);
  const [sleepMin, setSleepMin] = useState<number>(0);
  const [markedWatched, setMarkedWatched] = useState(false);

  const activeSource = sources[activeIdx] ?? null;

  const resolveStream = useCallback(
    async (forceRefresh = false) => {
      setError(null);
      setSources([]);
      setActiveIdx(0);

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
        let matched: ScraperMediaItem | null = request.scraperItem ?? null;

        if (!matched) {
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

          const sameType = allResults.filter((r) => r.mediaType === wantedType);
          const pool = sameType.length > 0 ? sameType : allResults;

          matched =
            pool.find((r) => targetNorms.includes(normalizeTitle(r.title))) ??
            pool.find((r) =>
              targetNorms.some((t) => normalizeTitle(r.title).includes(t) || t.includes(normalizeTitle(r.title))),
            ) ??
            pool[0] ??
            null;
        }

        if (!matched) {
          setError("Bu içerik için Türkçe kaynaklarda eşleşme bulunamadı.");
          return;
        }

        if (request.mediaType === "tv" && request.season && request.episode) {
          setStatus(`S${request.season}B${request.episode} akışları çözülüyor…`);
          const detailed = (await desktopApi.details(matched)) ?? matched;
          const ep = detailed.episodes.find(
            (e) => e.season === request.season && e.episode === request.episode,
          );
          if (!ep) {
            setError(
              `${detailed.title} için Sezon ${request.season} Bölüm ${request.episode} kaynaklarda bulunamadı.`,
            );
            return;
          }
          const stream = await desktopApi.episodeStream(detailed, ep, forceRefresh);
          const list = playableSources(stream);
          if (!list.length) {
            setError("Çalışan bir video akışı bulunamadı.");
            return;
          }
          setSources(list);
          setStatus("");
        } else {
          setStatus(`${matched.title} akışları çözülüyor…`);
          const stream = await desktopApi.movieStream(matched, forceRefresh);
          const list = playableSources(stream);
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
    [request],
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
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        applyResume();
        void video.play().catch(() => {});
      });
      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (data.fatal) {
          if (activeIdx + 1 < sources.length) {
            setActiveIdx((i) => i + 1);
          } else {
            setError("Akış oynatılamadı. Başka bir kaynak deneyebilirsiniz.");
          }
        }
      });
    } else {
      video.src = url;
      video.addEventListener("loadedmetadata", applyResume, { once: true });
      void video.play().catch(() => {});
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [activeSource, activeIdx, sources.length, request.resumeAt]);

  useEffect(() => {
    if (!sleepMin) return;
    const timer = window.setTimeout(() => {
      videoRef.current?.pause();
      setSleepMin(0);
    }, sleepMin * 60_000);
    return () => window.clearTimeout(timer);
  }, [sleepMin]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      const video = videoRef.current;
      if (!video) return;
      if (e.key === " ") {
        e.preventDefault();
        if (video.paused) void video.play();
        else video.pause();
      } else if (e.key === "ArrowRight") {
        video.currentTime += 10;
      } else if (e.key === "ArrowLeft") {
        video.currentTime = Math.max(0, video.currentTime - 10);
      } else if (e.key.toLowerCase() === "f") {
        if (document.fullscreenElement) void document.exitFullscreen();
        else void containerRef.current?.requestFullscreen();
      } else if (e.key.toLowerCase() === "m") {
        video.muted = !video.muted;
        setMuted(video.muted);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video || !request.tmdbId || !request.mediaType) return;

    if (Math.floor(video.currentTime) % 10 === 0) {
      savePlaybackProgress(
        request.mediaType,
        request.tmdbId,
        video.currentTime,
        video.duration,
        request.season,
        request.episode,
      );
    }

    if (
      !markedWatched &&
      request.mediaType === "tv" &&
      request.season &&
      request.episode &&
      video.duration > 120 &&
      video.currentTime / video.duration >= 0.9
    ) {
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
    }
  };

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-50 flex flex-col bg-black/95 backdrop-blur-md"
    >
      <div className="flex items-center justify-between border-b border-line/60 bg-bg/90 px-4 py-3">
        <div className="min-w-0">
          <h2 className="truncate font-display text-xl text-fg">
            {request.title}
            {request.season && request.episode ? (
              <span className="ml-2 font-sans text-sm text-accent">
                S{request.season}E{request.episode}
              </span>
            ) : null}
          </h2>
          {activeSource && (
            <p className="truncate text-xs text-muted">
              Kaynak: {activeSource.label} {activeSource.quality ? `· ${activeSource.quality}` : ""}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2">
          {sources.length > 1 && (
            <select
              value={activeIdx}
              onChange={(e) => setActiveIdx(Number(e.target.value))}
              className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-fg"
              title="Kaynak seç"
            >
              {sources.map((s, idx) => (
                <option key={`${s.label}-${idx}`} value={idx}>
                  {s.label} {s.quality ? `(${s.quality})` : ""}
                </option>
              ))}
            </select>
          )}

          {activeSource && activeSource.subtitles.length > 0 && (
            <div className="flex items-center gap-1 rounded-lg border border-line bg-surface px-2 py-1 text-xs">
              <Subtitles className="h-3.5 w-3.5 text-accent" />
              <select
                value={activeSub}
                onChange={(e) => setActiveSub(Number(e.target.value))}
                className="bg-transparent text-xs text-fg focus:outline-none"
              >
                <option value={-1}>Altyazı Kapalı</option>
                {activeSource.subtitles.map((sub, i) => (
                  <option key={`${sub.file}-${i}`} value={i}>
                    {sub.label || sub.language || `Altyazı ${i + 1}`}
                  </option>
                ))}
              </select>
            </div>
          )}

          <select
            value={sleepMin}
            onChange={(e) => setSleepMin(Number(e.target.value))}
            className="rounded-lg border border-line bg-surface px-2 py-1.5 text-xs text-muted"
            title="Uyku zamanlayıcısı"
          >
            <option value={0}>Uyku: Kapalı</option>
            <option value={15}>15 dk</option>
            <option value={30}>30 dk</option>
            <option value={45}>45 dk</option>
            <option value={60}>60 dk</option>
          </select>

          <button
            type="button"
            onClick={() => void resolveStream(true)}
            className="rounded-lg border border-line bg-surface p-2 text-muted hover:text-fg"
            title="Kaynakları yenile"
          >
            <RefreshCw className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              const v = videoRef.current;
              if (!v) return;
              v.muted = !v.muted;
              setMuted(v.muted);
            }}
            className="rounded-lg border border-line bg-surface p-2 text-muted hover:text-fg"
            title="Sesi kapat/aç (M)"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => {
              if (document.fullscreenElement) void document.exitFullscreen();
              else void containerRef.current?.requestFullscreen();
            }}
            className="rounded-lg border border-line bg-surface p-2 text-muted hover:text-fg"
            title="Tam ekran (F)"
          >
            <Maximize2 className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-surface-2 p-2 text-fg hover:bg-danger/20 hover:text-danger"
            title="Kapat (ESC)"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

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
            <div className="mt-4 flex justify-center gap-2">
              <button
                type="button"
                onClick={() => void resolveStream(true)}
                className="rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-accent-ink"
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
          controls
          playsInline
          crossOrigin="anonymous"
          onTimeUpdate={handleTimeUpdate}
          className={`h-full w-full max-h-[calc(100vh-64px)] ${status || error ? "hidden" : "block"}`}
        >
          {activeSource?.subtitles.map((sub, i) => (
            <track
              key={`${sub.file}-${i}`}
              kind="subtitles"
              src={sub.file}
              srcLang={sub.language || "tr"}
              label={sub.label || "Türkçe"}
              default={i === activeSub}
            />
          ))}
        </video>

        {sleepMin > 0 && (
          <div className="pointer-events-none absolute bottom-16 right-4 inline-flex items-center gap-1.5 rounded-full bg-black/75 px-3 py-1 text-xs text-accent">
            <Moon className="h-3.5 w-3.5" />
            Uyku zamanlayıcısı: {sleepMin} dk
          </div>
        )}
      </div>
    </div>
  );
}
