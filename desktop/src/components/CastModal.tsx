import { Cast, Loader2, Pause, Play, RefreshCw, Square, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { desktopApi, type CastDevice, type CastStatus } from "@/lib/tauri-api";

interface CastModalProps {
  streamUrl: string;
  title: string;
  poster?: string | null;
  isHls: boolean;
  isLive?: boolean;
  startAt?: number;
  onClose: () => void;
}

export function CastModal({
  streamUrl,
  title,
  poster,
  isHls,
  isLive,
  startAt,
  onClose,
}: CastModalProps) {
  const [devices, setDevices] = useState<CastDevice[]>([]);
  const [scanning, setScanning] = useState(true);
  const [status, setStatus] = useState<CastStatus | null>(null);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const scan = useCallback(async () => {
    setScanning(true);
    setError(null);
    try {
      const [found, st] = await Promise.all([
        desktopApi.castDiscover(),
        desktopApi.castStatus(),
      ]);
      setDevices(found);
      setStatus(st);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Cihazlar taranamadı.");
    } finally {
      setScanning(false);
    }
  }, []);

  useEffect(() => {
    void scan();
  }, [scan]);

  const sendToDevice = async (device: CastDevice) => {
    setSendingId(device.id);
    setError(null);
    try {
      await desktopApi.castPlay({
        device,
        url: streamUrl,
        title,
        poster: poster ?? undefined,
        isHls,
        isLive,
        startAt,
      });
      setStatus(await desktopApi.castStatus());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Cihaza gönderilemedi.");
    } finally {
      setSendingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-line bg-bg p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Cast className="h-5 w-5 text-accent" />
            <h3 className="font-display text-2xl text-fg">TV / Chromecast’e Yansıt</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted hover:bg-surface hover:text-fg"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-1 text-xs text-muted">
          Aynı Wi-Fi ağındaki Google Cast / Android TV cihazları otomatik taranır.
        </p>

        {error && (
          <p className="mt-3 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
            {error}
          </p>
        )}

        {status?.active && (
          <div className="mt-4 rounded-xl border border-accent/40 bg-accent/10 p-3">
            <p className="text-xs font-semibold text-accent">{status.device} üzerinde oynuyor</p>
            <p className="truncate text-xs text-fg">{status.title || title}</p>
            <div className="mt-2.5 flex items-center gap-2">
              <button
                type="button"
                onClick={() => void desktopApi.castCommand("play")}
                className="rounded-lg bg-surface px-2.5 py-1.5 text-xs text-fg hover:bg-surface-2"
              >
                <Play className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void desktopApi.castCommand("pause")}
                className="rounded-lg bg-surface px-2.5 py-1.5 text-xs text-fg hover:bg-surface-2"
              >
                <Pause className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() =>
                  void desktopApi.castCommand("stop").then(() => desktopApi.castStatus().then(setStatus))
                }
                className="rounded-lg bg-danger/20 px-2.5 py-1.5 text-xs text-danger hover:bg-danger/30"
              >
                <Square className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        <div className="mt-4 space-y-2">
          {scanning ? (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted">
              <Loader2 className="h-4 w-4 animate-spin text-accent" />
              Yerel ağ taranıyor…
            </div>
          ) : devices.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line py-6 text-center text-xs text-muted">
              Ağda Chromecast / Cast destekli TV bulunamadı.
            </p>
          ) : (
            devices.map((d) => (
              <button
                key={d.id}
                type="button"
                disabled={sendingId === d.id}
                onClick={() => void sendToDevice(d)}
                className="flex w-full items-center justify-between rounded-xl border border-line bg-surface px-3.5 py-2.5 text-left transition hover:border-accent"
              >
                <div>
                  <p className="text-sm font-medium text-fg">{d.name}</p>
                  <p className="text-[11px] text-muted">
                    {d.model || "Cast Cihazı"} · {d.host}
                  </p>
                </div>
                {sendingId === d.id ? (
                  <Loader2 className="h-4 w-4 animate-spin text-accent" />
                ) : (
                  <span className="rounded-lg bg-accent px-2.5 py-1 text-xs font-semibold text-accent-ink">
                    Yansıt
                  </span>
                )}
              </button>
            ))
          )}
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={() => void scan()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-muted hover:text-fg"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Tekrar Tara
          </button>
        </div>
      </div>
    </div>
  );
}
