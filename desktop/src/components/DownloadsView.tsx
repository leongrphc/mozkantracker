import {
  AlertCircle,
  CheckCircle2,
  Download,
  Film,
  HardDrive,
  Loader2,
  Play,
  RotateCcw,
  Subtitles,
  Trash2,
  Tv,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { desktopApi, isTauriRuntime, type OfflineItem } from "@/lib/tauri-api";
import type { PlayRequest } from "./HlsPlayerModal";

interface DownloadsViewProps {
  onPlay: (req: PlayRequest) => void;
}

function formatBytes(bytes: number): string {
  if (!bytes) return "0 MB";
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function DownloadsView({ onPlay }: DownloadsViewProps) {
  const [items, setItems] = useState<OfflineItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const list = await desktopApi.offlineList();
      setItems(list);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "İndirilenler listelenemedi.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const hasActive = items.some((i) => i.status === "downloading");
  useEffect(() => {
    if (!hasActive) return;
    const timer = window.setInterval(() => {
      void refresh();
    }, 1500);
    return () => window.clearInterval(timer);
  }, [hasActive, refresh]);

  const totalBytes = items.reduce((acc, i) => acc + (i.bytes || 0), 0);

  if (!isTauriRuntime()) {
    return (
      <div className="mx-auto max-w-4xl px-6 py-10 text-sm text-muted">
        Çevrimdışı indirme yalnızca Tauri masaüstü uygulamasında kullanılabilir.
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-6 py-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 font-display text-4xl text-fg">
            <Download className="h-7 w-7 text-accent" /> Çevrimdışı İndirilenler
          </h1>
          <p className="mt-1 text-xs text-muted">
            Oynatıcıda sağ üstteki İndir simgesine basarak film ve bölümleri internetsiz izlemek üzere kaydedebilirsin.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs text-fg">
          <HardDrive className="h-3.5 w-3.5 text-accent" />
          <span>Toplam Kullanım:</span>
          <span className="font-mono font-semibold text-accent">{formatBytes(totalBytes)}</span>
        </div>
      </div>

      {error && (
        <p className="rounded-xl border border-danger/40 bg-danger/10 px-4 py-2.5 text-xs text-danger">
          {error}
        </p>
      )}

      {loading ? (
        <div className="py-16 text-center">
          <Loader2 className="mx-auto h-7 w-7 animate-spin text-accent" />
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line p-12 text-center text-sm text-muted">
          Henüz çevrimdışı kaydedilmiş film veya bölüm yok.
        </div>
      ) : (
        <div className="grid gap-3">
          {items.map((item) => {
            const posterSrc = item.posterUrl || item.poster;
            const epTag =
              item.season && item.episode ? `S${item.season}E${item.episode}` : null;
            return (
              <div
                key={item.id}
                className="flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-surface p-3.5"
              >
                {posterSrc ? (
                  <img
                    src={posterSrc}
                    alt={item.title}
                    className="h-20 w-14 shrink-0 rounded-xl border border-line object-cover"
                  />
                ) : (
                  <div className="flex h-20 w-14 shrink-0 items-center justify-center rounded-xl border border-line bg-surface-2 text-muted">
                    {item.mediaType === "tv" ? <Tv className="h-5 w-5" /> : <Film className="h-5 w-5" />}
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate text-sm font-semibold text-fg">{item.title}</h3>
                    {epTag && (
                      <span className="rounded bg-accent/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-accent">
                        {epTag}
                      </span>
                    )}
                    {item.quality && (
                      <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[10px] text-muted">
                        {item.quality}
                      </span>
                    )}
                    {item.hasSubtitle && (
                      <span className="inline-flex items-center gap-1 rounded bg-surface-2 px-1.5 py-0.5 text-[10px] text-good">
                        <Subtitles className="h-3 w-3" />
                        {item.subtitleLabel || "Altyazı"}
                      </span>
                    )}
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-muted">
                    {item.status === "downloading" ? (
                      <span className="inline-flex items-center gap-1.5 text-accent">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        İndiriliyor · %{item.progress}
                        {item.totalSegments > 0
                          ? ` (${item.doneSegments}/${item.totalSegments} parça)`
                          : ""}
                      </span>
                    ) : item.status === "error" ? (
                      <span className="inline-flex items-center gap-1 text-danger">
                        <AlertCircle className="h-3.5 w-3.5" />
                        {item.error || "İndirme başarısız"}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-good">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Çevrimdışı Hazır
                      </span>
                    )}
                    {item.bytes > 0 && <span className="tabular-nums">{formatBytes(item.bytes)}</span>}
                  </div>

                  {item.status === "downloading" && (
                    <div className="mt-2 h-1.5 w-full max-w-md overflow-hidden rounded-full bg-surface-2">
                      <div
                        className="h-full bg-accent transition-all"
                        style={{ width: `${Math.max(4, item.progress)}%` }}
                      />
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {item.status === "done" && item.playUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        onPlay({
                          title: item.title,
                          tmdbId: item.tmdbId,
                          mediaType: item.mediaType === "tv" ? "tv" : "movie",
                          season: item.season,
                          episode: item.episode,
                          poster: posterSrc,
                          directUrl: item.playUrl!,
                          directLabel: "Çevrimdışı",
                          directSubUrl: item.subtitleUrl ?? undefined,
                          directSubLabel: item.subtitleLabel ?? undefined,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-xs font-semibold text-accent-ink hover:brightness-110"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" /> Çevrimdışı İzle
                    </button>
                  )}

                  {item.status === "error" && item.canRetry && (
                    <button
                      type="button"
                      onClick={() => void desktopApi.offlineRetry(item.id).then(refresh)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-accent/50 bg-accent/15 px-3 py-2 text-xs font-semibold text-accent hover:bg-accent hover:text-accent-ink"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Tekrar Dene
                    </button>
                  )}

                  {item.status === "downloading" ? (
                    <button
                      type="button"
                      onClick={() => void desktopApi.offlineCancel(item.id).then(refresh)}
                      className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-muted hover:text-danger"
                    >
                      <X className="h-3.5 w-3.5" /> İptal
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void desktopApi.offlineDelete(item.id).then(refresh)}
                      className="rounded-xl border border-line bg-surface-2 p-2 text-muted hover:border-danger/50 hover:text-danger"
                      title="İndirileni sil"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
