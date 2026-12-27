"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  itemKey,
  setEpisodes,
  useTracker,
  type Card,
} from "@/lib/tracker";
import {
  readPlayback,
  resumeTime,
  savePlayback,
} from "@/lib/playback";
import type { PlayerSource } from "@/lib/player";
import { MediaClock } from "@/lib/media-clock";
import { embedUrl, readPlayerEvent, seekMessage } from "@/lib/player-events";
import { readSubtitlePrefs } from "@/lib/subtitle-store";
import { useSubtitles, type SubtitleMedia } from "@/lib/use-subtitles";
import { PAGE_FULLSCREEN, SubtitleBar, SubtitleOverlay, SubtitleSheet, useSubtitlePanel } from "@/components/subtitles";

interface PlayerProps {
  sources: PlayerSource[];
  playbackId: string;
  /** Altyazı aramasında kullanılan yapım. */
  media: SubtitleMedia;
  title: string;
  subtitle?: string;
  overview?: string;
  backHref: string;
  poster: string | null;
  /** Sıradaki bölüm sayfası (film ise null). */
  nextHref: string | null;
  nextLabel: string | null;
  /** Bölüm oynatılıyorsa izlendi işaretleme bilgisi. */
  watch: { card: Card; epKey: string } | null;
}

const AUTO_NEXT_SECONDS = 10;
const subscribeNoop = () => () => {};

/** İlk okunan değeri saklar; `_key` değişince çağıran yeni bir tane oluşturur. */
function once<T>(_key: string, read: () => T) {
  let result: { value: T } | null = null;
  return () => (result ??= { value: read() }).value;
}

export function Player({
  sources,
  playbackId,
  media,
  title,
  subtitle,
  overview,
  backHref,
  poster,
  nextHref,
  nextLabel,
  watch,
}: PlayerProps) {
  const router = useRouter();
  const frame = useRef<HTMLIFrameElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const playback = useRef({ currentTime: 0, duration: 0, lastSavedAt: 0 });
  const restored = useRef(false);
  const resumeTarget = useRef(0);
  const resumeTries = useRef(0);
  const [clock] = useState(() => new MediaClock());

  const [active, setActive] = useState(0);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [finished, setFinished] = useState(false);
  const [countdown, setCountdown] = useState(AUTO_NEXT_SECONDS);
  const [autoNextCanceled, setAutoNextCanceled] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [sourceHealth, setSourceHealth] = useState<
    Record<string, "up" | "down">
  >({});

  const source = sources[active] ?? sources[0];

  const subs = useSubtitles(media, source.id, clock);
  const panel = useSubtitlePanel(subs, frame, stage);
  const frameKey = `${source.id}-${retry}`;
  // Adres yalnızca çerçeve değişince hesaplanır; altyazıyı açıp kapatmak videoyu baştan yüklemesin.
  const { id: sourceId, src: sourceUrl } = source;
  const readFrameUrl = useMemo(
    () =>
      once(frameKey, () =>
        embedUrl(
          { id: sourceId, src: sourceUrl },
          {
            ownSubtitles: readSubtitlePrefs().enabled,
            startAt: resumeTime(readPlayback(playbackId)),
          },
        ),
      ),
    [frameKey, playbackId, sourceId, sourceUrl],
  );
  const frameUrl = useSyncExternalStore(subscribeNoop, readFrameUrl, () => source.src);

  const report = useCallback(
    (event: string, detail?: string) => {
      if (typeof navigator === "undefined") return;
      const payload = JSON.stringify({ source: source.id, event, detail });
      try {
        if (navigator.sendBeacon) {
          navigator.sendBeacon(
            "/api/player-event",
            new Blob([payload], { type: "application/json" }),
          );
        } else {
          void fetch("/api/player-event", {
            method: "POST",
            body: payload,
            headers: { "Content-Type": "application/json" },
            keepalive: true,
          });
        }
      } catch {
        /* telemetri kritik değil */
      }
    },
    [source.id],
  );

  useEffect(() => {
    let cancelled = false;
    fetch("/api/sources/health")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { sources?: Record<string, "up" | "down"> } | null) => {
        if (!cancelled && data?.sources) setSourceHealth(data.sources);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const { watched } = useTracker();
  const marked = watch
    ? (watched[itemKey(watch.card.type, watch.card.id)] ?? []).includes(
        watch.epKey,
      )
    : false;

  const markWatched = useCallback(() => {
    if (watch) setEpisodes(watch.card, [watch.epKey], true);
  }, [watch]);

  const persistProgress = useCallback(
    (completed = false) => {
      const { currentTime, duration } = playback.current;
      if (currentTime <= 0 || duration <= 0) return;
      savePlayback(playbackId, currentTime, duration, completed);
    },
    [playbackId],
  );

  const resetPlayback = useCallback(() => {
    restored.current = false;
    resumeTarget.current = 0;
    resumeTries.current = 0;
    playback.current = { currentTime: 0, duration: 0, lastSavedAt: 0 };
    clock.reset();
  }, [clock]);

  const switchTo = useCallback(
    (index: number, note?: string) => {
      if (index < 0 || index >= sources.length) return;
      persistProgress();
      resetPlayback();
      setActive(index);
      setReady(false);
      setFailed(false);
      setFinished(false);
      setAutoNextCanceled(false);
      const target = sources[index];
      setNotice(
        note ??
          (target.ads
            ? `${target.name} reklam açabilir; açılan sekmeleri kapatman önerilir.`
            : null),
      );
    },
    [persistProgress, resetPlayback, sources],
  );

  const tryNextSource = useCallback(() => {
    const next = sources.findIndex((s, i) => i > active && s.auto);
    if (next !== -1) {
      report("fallback", sources[next].id);
      switchTo(
        next,
        `${source.name} bu içeriği açamadı, ${sources[next].name} deneniyor…`,
      );
    } else {
      setReady(false);
      setFailed(true);
      setNotice(null);
    }
  }, [active, report, source.name, sources, switchTo]);

  const restoreSavedPosition = useCallback(() => {
    if (!source.events || restored.current) return;
    const target = resumeTime(readPlayback(playbackId));
    if (target <= 0) {
      restored.current = true;
      resumeTarget.current = 0;
      return;
    }
    resumeTarget.current = target;
    const message = seekMessage(source.id, target);
    if (message) frame.current?.contentWindow?.postMessage(message, source.origin);
  }, [playbackId, source.events, source.id, source.origin]);

  useEffect(() => {
    /** Kaldığı yere varıldı mı; varılmadıysa kaydın üzerine başlangıcı yazma. */
    const arrived = (time: number) => {
      if (!restored.current && resumeTarget.current <= 0) restoreSavedPosition();
      if (restored.current) return;
      const target = resumeTarget.current;
      if (target > 0 && Math.abs(time - target) > 5) {
        // Oynatıcı hazır olmadan gelen komut kaybolur: oynarken birkaç kez daha dene.
        if (time <= 0) return;
        if (resumeTries.current < 3) {
          resumeTries.current += 1;
          restoreSavedPosition();
          return;
        }
      }
      restored.current = true;
      resumeTarget.current = 0;
      playback.current.lastSavedAt = time;
    };

    const onMessage = (event: MessageEvent) => {
      if (!source.events) return;
      if (event.origin !== source.origin) return;
      if (event.source !== frame.current?.contentWindow) return;

      const data = readPlayerEvent(source.id, event.data);
      if (!data) return;
      if (data.kind !== "error" && data.kind !== "close") {
        // Çerçeve sayfadan önce yüklenirse onLoad ve "ready" kaçar; konuşan oynatıcı hazırdır.
        setReady(true);
        setFailed(false);
      }
      const { time } = data;
      if (time !== undefined) playback.current.currentTime = time;
      if (data.duration !== undefined) playback.current.duration = data.duration;

      switch (data.kind) {
        case "ready":
          setNotice(null);
          restoreSavedPosition();
          break;
        case "meta":
          restoreSavedPosition();
          break;
        case "time": {
          if (time === undefined) break;
          clock.report(time, data.coarse);
          arrived(time);
          const { duration, lastSavedAt } = playback.current;
          if (restored.current && duration > 0 && time > 0 && Math.abs(time - lastSavedAt) >= 5) {
            playback.current.lastSavedAt = time;
            savePlayback(playbackId, time, duration);
          }
          break;
        }
        case "seeked":
          if (time === undefined) break;
          clock.seek(time);
          arrived(time);
          break;
        case "play":
          clock.play();
          break;
        case "pause":
          clock.pause();
          if (restored.current) persistProgress();
          break;
        case "rate":
          if (data.rate) clock.setRate(data.rate);
          break;
        case "ended": {
          clock.pause();
          const { currentTime, duration } = playback.current;
          // Reklam veya fragman bitişi bölümü bitmiş saymasın.
          if (source.id !== "cinesrc" && !(duration > 0 && currentTime >= duration * 0.9)) break;
          persistProgress(true);
          markWatched();
          setFinished(true);
          setCountdown(AUTO_NEXT_SECONDS);
          setAutoNextCanceled(false);
          break;
        }
        case "next":
          persistProgress(true);
          markWatched();
          if (nextHref) router.push(nextHref);
          break;
        case "error":
          report("error");
          tryNextSource();
          break;
        case "close":
          persistProgress();
          router.back();
          break;
      }
    };

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [
    clock,
    markWatched,
    nextHref,
    persistProgress,
    playbackId,
    report,
    restoreSavedPosition,
    router,
    source.events,
    source.id,
    source.origin,
    tryNextSource,
  ]);

  useEffect(() => {
    const flush = () => persistProgress();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") persistProgress();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [persistProgress]);

  useEffect(() => {
    if (!finished || !nextHref || autoNextCanceled) return;
    const timer = window.setInterval(
      () => setCountdown((value) => Math.max(0, value - 1)),
      1000,
    );
    return () => window.clearInterval(timer);
  }, [autoNextCanceled, finished, nextHref]);

  useEffect(() => {
    if (finished && nextHref && !autoNextCanceled && countdown === 0)
      router.push(nextHref);
  }, [autoNextCanceled, countdown, finished, nextHref, router]);

  const retryPlayer = () => {
    resetPlayback();
    setReady(false);
    setFailed(false);
    setFinished(false);
    setNotice(null);
    setRetry((value) => value + 1);
  };

  const safeSources = sources
    .map((s, i) => ({ s, i }))
    .filter((x) => !x.s.ads);
  const adSources = sources
    .map((s, i) => ({ s, i }))
    .filter((x) => x.s.ads);

  const sourceButton = (s: PlayerSource, i: number) => {
    const down = sourceHealth[s.id] === "down";
    return (
      <button
        key={s.id}
        type="button"
        onClick={() => switchTo(i)}
        aria-pressed={i === active}
        title={
          s.ads
            ? "Reklam açabilir; sandbox kapalı"
            : down
              ? "Kaynağa şu an ulaşılamıyor"
              : undefined
        }
        className={
          i === active
            ? "rounded-full bg-accent px-3 py-1.5 font-medium text-accent-ink"
            : "rounded-full border border-line bg-surface px-3 py-1.5 text-muted hover:border-fg/60 hover:text-fg"
        }
      >
        {s.ads ? "⚠ " : ""}
        {s.name}
        {down ? (
          <span
            aria-hidden
            className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-[#e5484d] align-middle"
          />
        ) : null}
      </button>
    );
  };

  return (
    <div className="px-gutter py-6 sm:py-8">
      <Link href={backHref} prefetch={false} className="text-sm text-muted hover:text-accent">
        ← Geri
      </Link>

      <SubtitleBar subs={subs} panel={panel} />
      <div
        ref={stage}
        className={
          panel.fullscreen === "page"
            ? PAGE_FULLSCREEN
            : "relative aspect-video w-full overflow-hidden rounded-b-md border border-line bg-black"
        }
      >
        <iframe
          key={frameKey}
          ref={frame}
          src={frameUrl}
          title={`${title} video oynatıcısı`}
          className="absolute inset-0 h-full w-full"
          allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
          sandbox={
            source.sandbox
              ? "allow-scripts allow-same-origin allow-forms allow-presentation"
              : undefined
          }
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          onError={() => report("iframe-error")}
          onLoad={() => {
            setReady(true);
            setFailed(false);
            if (source.events) {
              setNotice(null);
              window.setTimeout(restoreSavedPosition, 600);
              window.setTimeout(restoreSavedPosition, 1600);
            }
          }}
        />

        <SubtitleOverlay subs={subs} panel={panel} visible={ready && !failed && !finished} />

        {!ready && !failed ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-bg/80 text-sm text-muted">
            <span className="h-8 w-8 animate-spin rounded-full border-2 border-line border-t-accent" />
            {source.name} yükleniyor…
          </div>
        ) : null}

        {failed ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-bg/90 px-6 text-center">
            <h2 className="font-display text-2xl">İçerik açılamadı</h2>
            <p className="max-w-md text-sm text-muted">
              Tüm kaynaklar denendi. Kaynaklardan birini seçerek yeniden
              deneyebilirsin.
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {safeSources.map(({ s, i }) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => switchTo(i)}
                  className="rounded-full border border-line bg-surface px-4 py-2 text-sm hover:border-fg/60"
                >
                  {s.name}
                </button>
              ))}
              {adSources.map(({ s, i }) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => switchTo(i)}
                  title="Reklam açabilir"
                  className="rounded-full border border-line bg-surface px-4 py-2 text-sm text-muted hover:border-fg/60 hover:text-fg"
                >
                  ⚠ {s.name}
                </button>
              ))}
            </div>
            {adSources.length ? (
              <p className="max-w-sm text-xs text-muted">
                ⚠ işaretli kaynaklar sandbox kapalı olduğu için yeni sekme/reklam
                açabilir.
              </p>
            ) : null}
            <button
              type="button"
              onClick={retryPlayer}
              className="rounded-full bg-accent px-5 py-2 text-sm font-semibold text-accent-ink hover:brightness-110"
            >
              Yeniden dene
            </button>
          </div>
        ) : null}

        {finished && !failed ? (
          <aside className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-bg/90 px-6 text-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-accent">
              {nextHref ? "Sıradaki bölüm" : "Tamamlandı"}
            </p>
            {nextHref ? (
              <>
                <strong className="font-display text-2xl">{nextLabel}</strong>
                <p className="text-sm text-muted">
                  {autoNextCanceled
                    ? "Otomatik geçiş iptal edildi."
                    : `${countdown} saniye sonra otomatik başlayacak.`}
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <Link
                    href={nextHref}
                    prefetch={false}
                    className="rounded-full bg-accent px-5 py-2 text-sm font-semibold text-accent-ink hover:brightness-110"
                  >
                    ▶ Şimdi oynat
                  </Link>
                  <button
                    type="button"
                    onClick={() => setAutoNextCanceled(true)}
                    className="rounded-full border border-line px-5 py-2 text-sm hover:border-fg/60"
                  >
                    İptal
                  </button>
                </div>
              </>
            ) : (
              <>
                <strong className="font-display text-2xl">
                  İzleme tamamlandı
                </strong>
                <Link
                  href={backHref}
                  prefetch={false}
                  className="rounded-full bg-accent px-5 py-2 text-sm font-semibold text-accent-ink hover:brightness-110"
                >
                  Detaylara dön
                </Link>
              </>
            )}
          </aside>
        ) : null}
      </div>

      <SubtitleSheet subs={subs} panel={panel} />

      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
        <span className="text-muted">Kaynak:</span>
        {safeSources.map(({ s, i }) => sourceButton(s, i))}
        {adSources.length ? (
          <span className="ml-1 text-muted">· Reklamlı:</span>
        ) : null}
        {adSources.map(({ s, i }) => sourceButton(s, i))}
      </div>

      {notice ? <p className="mt-2 text-xs text-accent">{notice}</p> : null}

      <div className="mt-5 flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 gap-3">
          {poster ? (
            <div className="relative hidden aspect-[2/3] w-16 shrink-0 overflow-hidden rounded-lg border border-line bg-surface-2 sm:block">
              <Image src={poster} alt="" fill sizes="64px" className="object-cover" />
            </div>
          ) : null}
          <div className="min-w-0">
            <h1 className="font-display text-3xl leading-tight sm:text-4xl">
              {title}
            </h1>
            {subtitle ? <p className="mt-1 text-sm text-muted">{subtitle}</p> : null}
            {overview ? (
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-fg/85">
                {overview}
              </p>
            ) : null}
            <p className="mt-2 text-xs text-muted">
              Oynatıcı: {source.name} · Video harici kaynaktan gömülü olarak
              oynatılır.
              {source.ads
                ? " Bu kaynak reklam açabilir; açılan sekmeleri kapatman önerilir."
                : ""}
              {!source.events
                ? " Otomatik ilerleme takibi yok; izlediğini elle işaretleyebilirsin."
                : ""}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {watch ? (
            <button
              type="button"
              onClick={() => setEpisodes(watch.card, [watch.epKey], !marked)}
              aria-pressed={marked}
              className={
                marked
                  ? "rounded-full bg-good px-4 py-2 text-sm font-medium text-bg"
                  : "rounded-full border border-line bg-surface px-4 py-2 text-sm hover:border-good hover:text-good"
              }
            >
              ✓ {marked ? "İzlendi" : "İzlendi işaretle"}
            </button>
          ) : null}
          {nextHref ? (
            <Link
              href={nextHref}
              prefetch={false}
              className="rounded-full border border-line bg-surface px-4 py-2 text-sm hover:border-fg/60"
            >
              {nextLabel} →
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  );
}
