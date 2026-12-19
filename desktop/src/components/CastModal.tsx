import { Cast, Check, Copy, Loader2, Pause, Play, RefreshCw, Square, Tv, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  desktopApi,
  isIOS,
  type CastDevice,
  type CastStatus,
  type TvClient,
  type TvSession,
} from "@/lib/tauri-api";

interface CastModalProps {
  streamUrl: string;
  title: string;
  poster?: string | null;
  isHls: boolean;
  isLive?: boolean;
  startAt?: number;
  onClose: () => void;
}

const TV_CODE_KEY = "mozkantracker.desktop.tv_code";

function getOrCreateTvCode(): string {
  const existing = localStorage.getItem(TV_CODE_KEY);
  if (existing && /^[A-Z0-9]{4,12}$/.test(existing)) return existing;
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  localStorage.setItem(TV_CODE_KEY, code);
  return code;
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
  const onPhone = isIOS();
  const [tab, setTab] = useState<"chromecast" | "tvpage">("chromecast");
  const [devices, setDevices] = useState<CastDevice[]>([]);
  const [scanning, setScanning] = useState(true);
  const [status, setStatus] = useState<CastStatus | null>(null);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Akıllı TV tarayıcısı
  const [tvCode] = useState<string>(getOrCreateTvCode);
  const [tvUrl, setTvUrl] = useState<string | null>(null);
  const [tvClients, setTvClients] = useState<TvClient[]>([]);
  const [tvSession, setTvSession] = useState<TvSession | null>(null);
  const [copied, setCopied] = useState(false);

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
    if (tab === "chromecast") {
      void scan();
    }
  }, [tab, scan]);

  useEffect(() => {
    if (tab !== "tvpage") return;
    let alive = true;
    setError(null);

    desktopApi
      .tvPageStart(tvCode)
      .then((url) => {
        if (alive) setTvUrl(url);
      })
      .catch((e) => {
        if (alive) setError(e instanceof Error ? e.message : "TV sayfası başlatılamadı.");
      });

    const poll = () => {
      void Promise.all([desktopApi.tvPageClients(), desktopApi.tvPageSession()])
        .then(([clients, session]) => {
          if (!alive) return;
          setTvClients(clients);
          setTvSession(session);
        })
        .catch(() => {});
    };
    poll();
    const timer = window.setInterval(poll, 2000);

    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [tab, tvCode]);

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

  const sendToTvClient = async (clientId: string) => {
    setSendingId(clientId);
    setError(null);
    try {
      await desktopApi.tvPagePlay({
        target: clientId,
        url: streamUrl,
        title,
        poster: poster ?? undefined,
        isHls,
        isLive,
        startAt,
      });
      setTvSession(await desktopApi.tvPageSession());
    } catch (e) {
      setError(e instanceof Error ? e.message : "TV tarayıcısına gönderilemedi.");
    } finally {
      setSendingId(null);
    }
  };

  const copyTvUrl = async () => {
    if (!tvUrl) return;
    try {
      await navigator.clipboard.writeText(tvUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Pano erişimi başarısızsa sessiz geç
    }
  };

  const stopTvPage = async () => {
    await desktopApi.tvPageStop();
    setTvUrl(null);
    setTvClients([]);
    setTvSession(null);
  };

  return (
    <div data-sheet className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div data-sheet-panel className="w-full max-w-md rounded-md border border-line bg-bg p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Cast className="h-5 w-5 text-accent" />
            <h3 className="font-display text-2xl text-fg">TV / Chromecast’e Yansıt</h3>
          </div>
          <button
            data-sheet-close
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted hover:bg-surface hover:text-fg"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-1 rounded-md border border-line bg-surface p-1">
          <button
            type="button"
            onClick={() => setTab("chromecast")}
            className={`rounded-lg py-1.5 text-xs font-medium ${
              tab === "chromecast" ? "bg-accent text-accent-ink" : "text-muted hover:text-fg"
            }`}
          >
            Chromecast
          </button>
          <button
            type="button"
            onClick={() => setTab("tvpage")}
            className={`rounded-lg py-1.5 text-xs font-medium ${
              tab === "tvpage" ? "bg-accent text-accent-ink" : "text-muted hover:text-fg"
            }`}
          >
            Akıllı TV Tarayıcısı
          </button>
        </div>

        {error && (
          <p className="mt-3 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
            {error}
          </p>
        )}

        {tab === "chromecast" ? (
          <>
            <p className="mt-3 text-xs text-muted">
              Aynı Wi-Fi ağındaki Google Cast / Android TV cihazları otomatik taranır.
            </p>
            {onPhone && (
              <p className="mt-2 rounded-md border border-line bg-surface px-3 py-2 text-[11px] leading-relaxed text-muted">
                Yayın telefondaki yerel sunucudan akar: izlerken uygulamayı açık tut, ekranı
                kilitleme. Cihaz bulunmuyorsa Ayarlar → mozkantracker → Yerel Ağ iznini aç.
              </p>
            )}

            {status?.active && (
              <div className="mt-4 rounded-md border border-accent/40 bg-accent/10 p-3">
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
                <p className="rounded-md border border-dashed border-line py-6 text-center text-xs text-muted">
                  Ağda Chromecast / Cast destekli TV bulunamadı.
                </p>
              ) : (
                devices.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    disabled={sendingId === d.id}
                    onClick={() => void sendToDevice(d)}
                    className="flex w-full items-center justify-between rounded-md border border-line bg-surface px-3.5 py-2.5 text-left transition hover:border-accent"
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
          </>
        ) : (
          <div className="mt-3 space-y-4">
            <p className="text-xs text-muted">
              Chromecast yoksa televizyonun tarayıcısında aşağıdaki adresi aç; bağlı cihazlar burada görünecek.
            </p>

            {tvUrl ? (
              <div className="rounded-md border border-line bg-surface p-3.5">
                <p className="text-[11px] uppercase tracking-wider text-muted">TV Tarayıcı Adresi</p>
                <div className="mt-1.5 flex items-center gap-2">
                  <code className="flex-1 truncate rounded-lg bg-bg px-2.5 py-1.5 font-mono text-xs text-accent">
                    {tvUrl}
                  </code>
                  <button
                    type="button"
                    onClick={() => void copyTvUrl()}
                    className="rounded-lg border border-line bg-surface-2 p-2 text-fg hover:border-accent"
                    title="Adresi kopyala"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-good" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                </div>
                <div className="mt-2.5 flex items-center justify-between text-[11px] text-muted">
                  <span>Kod: <strong className="text-fg">{tvCode}</strong></span>
                  <button
                    type="button"
                    onClick={() => void stopTvPage()}
                    className="text-danger hover:underline"
                  >
                    Yayını Durdur
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void desktopApi.tvPageStart(tvCode).then(setTvUrl)}
                className="w-full rounded-md bg-accent py-2 text-xs font-semibold text-accent-ink"
              >
                TV Sayfasını Başlat
              </button>
            )}

            {tvSession?.active && (
              <div className="rounded-md border border-accent/40 bg-accent/10 p-3">
                <p className="text-xs font-semibold text-accent">
                  {tvSession.device || "TV"} üzerinde oynuyor
                </p>
                <p className="truncate text-xs text-fg">{tvSession.title || title}</p>
                <div className="mt-2.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void desktopApi.tvPageCommand("play")}
                    className="rounded-lg bg-surface px-2.5 py-1.5 text-xs text-fg hover:bg-surface-2"
                  >
                    <Play className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void desktopApi.tvPageCommand("pause")}
                    className="rounded-lg bg-surface px-2.5 py-1.5 text-xs text-fg hover:bg-surface-2"
                  >
                    <Pause className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void desktopApi.tvPageCommand("stop").then(() => desktopApi.tvPageSession().then(setTvSession))
                    }
                    className="rounded-lg bg-danger/20 px-2.5 py-1.5 text-xs text-danger hover:bg-danger/30"
                  >
                    <Square className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-2">
              {tvClients.length === 0 ? (
                <p className="rounded-md border border-dashed border-line py-5 text-center text-xs text-muted">
                  Henüz bağlanan bir TV tarayıcısı yok. Adresi TV’de açınca burada listelenir.
                </p>
              ) : (
                tvClients.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    disabled={sendingId === c.id}
                    onClick={() => void sendToTvClient(c.id)}
                    className="flex w-full items-center justify-between rounded-md border border-line bg-surface px-3.5 py-2.5 text-left transition hover:border-accent"
                  >
                    <div className="flex items-center gap-2.5">
                      <Tv className="h-4 w-4 text-accent" />
                      <div>
                        <p className="text-sm font-medium text-fg">{c.name}</p>
                        <p className="text-[11px] text-muted">{c.state || "Bağlı"}</p>
                      </div>
                    </div>
                    {sendingId === c.id ? (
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
          </div>
        )}
      </div>
    </div>
  );
}
