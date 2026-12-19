import { Check, Loader2, RefreshCw, Send, ShieldAlert, Wifi, X } from "lucide-react";
import { useEffect, useState } from "react";
import { desktopApi, isTauriRuntime, type ReceiveInfo } from "@/lib/tauri-api";
import {
  exportTrackerJson,
  importTrackerJson,
  previewTrackerImport,
  type ImportPreview,
} from "@/lib/tracker";

interface TransferModalProps {
  onClose: () => void;
  onImported: (count: number) => void;
}

export function TransferModal({ onClose, onImported }: TransferModalProps) {
  const [mode, setMode] = useState<"receive" | "send">("receive");
  const [receiveInfo, setReceiveInfo] = useState<ReceiveInfo | null>(null);
  const [codeInput, setCodeInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  /** Gelen yedek: kullanıcı onaylayana kadar listeye eklenmez. */
  const [pending, setPending] = useState<{ payload: string; preview: ImportPreview } | null>(null);
  const [locked, setLocked] = useState(false);
  /** Yeni kod almak için alıcıyı yeniden başlatır. */
  const [session, setSession] = useState(0);

  useEffect(() => {
    if (mode !== "receive" || !isTauriRuntime()) return;
    let alive = true;
    let pollTimer: number | null = null;

    setErr(null);
    setMsg(null);
    setPending(null);
    setLocked(false);
    setReceiveInfo(null);
    const stopPolling = () => {
      if (pollTimer) window.clearInterval(pollTimer);
      pollTimer = null;
    };
    desktopApi
      .transferReceiveStart()
      .then((info) => {
        if (!alive) return;
        setReceiveInfo(info);
        pollTimer = window.setInterval(() => {
          void desktopApi.transferReceivePoll().then(({ payload, locked: isLocked }) => {
            if (!alive) return;
            if (isLocked) {
              stopPolling();
              setLocked(true);
              return;
            }
            if (!payload) return;
            stopPolling();
            try {
              setPending({ payload, preview: previewTrackerImport(payload) });
            } catch (err) {
              setErr(err instanceof Error ? err.message : "Alınan veri okunamadı.");
            }
          });
        }, 1200);
      })
      .catch((e) => {
        if (alive) setErr(e instanceof Error ? e.message : "Alıcı başlatılamadı.");
      });

    return () => {
      alive = false;
      stopPolling();
      void desktopApi.transferReceiveStop();
    };
  }, [mode, session]);

  const acceptPending = () => {
    if (!pending) return;
    try {
      const count = importTrackerJson(pending.payload, "merge");
      setMsg(`${count} içerik Wi-Fi üzerinden mevcut listeyle birleştirildi!`);
      onImported(count);
    } catch (err) {
      setErr(err instanceof Error ? err.message : "Alınan veri okunamadı.");
    }
    setPending(null);
  };

  const rejectPending = () => {
    setPending(null);
    setMsg("Gelen liste reddedildi; listende değişiklik yapılmadı.");
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!codeInput.trim()) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await desktopApi.transferSend(codeInput.trim(), exportTrackerJson());
      setMsg("Listeniz diğer cihaza başarıyla gönderildi!");
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Gönderim başarısız oldu.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-sheet className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div data-sheet-panel className="w-full max-w-md rounded-md border border-line bg-bg p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Wifi className="h-5 w-5 text-accent" />
            <h2 className="font-display text-2xl text-fg">Wi-Fi ile Liste Aktarımı</h2>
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

        <p className="mt-1 text-xs text-muted">
          Aynı Wi-Fi ağındaki başka bir bilgisayarla sunucusuz, tek kodla listeni eşitle.
        </p>

        <div className="mt-4 grid grid-cols-2 gap-1 rounded-md border border-line bg-surface p-1">
          <button
            type="button"
            onClick={() => setMode("receive")}
            className={`rounded-lg py-2 text-xs font-medium ${
              mode === "receive" ? "bg-accent text-accent-ink" : "text-muted hover:text-fg"
            }`}
          >
            Bu Cihaza Al
          </button>
          <button
            type="button"
            onClick={() => setMode("send")}
            className={`rounded-lg py-2 text-xs font-medium ${
              mode === "send" ? "bg-accent text-accent-ink" : "text-muted hover:text-fg"
            }`}
          >
            Başka Cihaza Gönder
          </button>
        </div>

        {!isTauriRuntime() ? (
          <p className="mt-4 text-xs text-muted">
            Wi-Fi aktarımı yalnızca Tauri masaüstü uygulamasında çalışır.
          </p>
        ) : mode === "receive" ? (
          <div className="mt-5 rounded-md border border-line bg-surface p-5 text-center">
            {pending ? (
              <div className="text-left">
                <p className="text-sm font-semibold text-fg">Bir liste geldi. Eklensin mi?</p>
                <ul className="mt-2 space-y-0.5 text-xs text-muted">
                  <li>
                    {pending.preview.titles} yapım, {pending.preview.newTitles} tanesi listende yok
                  </li>
                  <li>{pending.preview.watchedEpisodes} izlenmiş bölüm</li>
                  {pending.preview.customLists > 0 && <li>{pending.preview.customLists} özel liste</li>}
                </ul>
                {pending.preview.sample.length > 0 && (
                  <p className="mt-2 line-clamp-2 text-[11px] text-fg/70">
                    Örnek: {pending.preview.sample.join(", ")}
                  </p>
                )}
                <p className="mt-2 text-[11px] text-muted">
                  Göndereni tanımıyorsan reddet. Birleştirme mevcut listeni silmez.
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={rejectPending}
                    className="rounded-md border border-line bg-surface-2 py-2 text-xs text-fg hover:border-danger/50 hover:text-danger"
                  >
                    Reddet
                  </button>
                  <button
                    type="button"
                    onClick={acceptPending}
                    className="rounded-md bg-accent py-2 text-xs font-semibold text-accent-ink"
                  >
                    Listeme Ekle
                  </button>
                </div>
              </div>
            ) : locked ? (
              <div>
                <ShieldAlert className="mx-auto h-6 w-6 text-danger" />
                <p className="mt-2 text-xs text-fg">
                  Kod birkaç kez yanlış girildi; güvenlik için alıcı kapatıldı.
                </p>
                <button
                  type="button"
                  onClick={() => setSession((n) => n + 1)}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-line bg-surface-2 px-3 py-1.5 text-xs text-fg hover:border-accent"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Yeni Kod Al
                </button>
              </div>
            ) : receiveInfo ? (
              <>
                <p className="text-xs text-muted">Diğer cihazda bu kodu girin:</p>
                <p className="mt-2 font-mono text-3xl font-bold tracking-widest text-accent">
                  {receiveInfo.code}
                </p>
                <p className="mt-2 text-[11px] text-muted">Ağ adresi: {receiveInfo.address}</p>
              </>
            ) : (
              <Loader2 className="mx-auto h-6 w-6 animate-spin text-accent" />
            )}
          </div>
        ) : (
          <form onSubmit={handleSend} className="mt-5 space-y-3">
            <input
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value)}
              placeholder="Örn: 23-07-482193"
              className="w-full rounded-md border border-line bg-surface px-4 py-2.5 text-center font-mono text-lg tracking-wider text-fg focus:border-accent focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-accent py-2.5 text-xs font-semibold text-accent-ink disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Listeyi Gönder
            </button>
          </form>
        )}

        {msg && (
          <p className="mt-4 inline-flex w-full items-center gap-1.5 rounded-lg border border-good/40 bg-good/10 px-3 py-2 text-xs text-good">
            <Check className="h-4 w-4" /> {msg}
          </p>
        )}
        {err && (
          <p className="mt-4 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
            {err}
          </p>
        )}
      </div>
    </div>
  );
}
