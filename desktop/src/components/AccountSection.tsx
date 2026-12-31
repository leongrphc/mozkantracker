import { Loader2, UserRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { firstBackup } from "../../../shared/sync-store";
import type { SyncErrorCode } from "../../../shared/sync-engine";
import {
  belongsToAnother, connect, disconnect, login, LoginError, signOut, syncNow, useAccount,
  type LoginCode, type Session,
} from "@/lib/account";
import { openExternal } from "@/lib/open-external";
import { useProfiles } from "@/lib/profiles";
import { desktopApi } from "@/lib/tauri-api";
import { useTracker } from "@/lib/tracker";

const ERRORS: Record<SyncErrorCode, string> = {
  signed_out: "Oturumun kapanmış. Listen bu cihazda duruyor; eşitlemek için yeniden giriş yap.",
  too_large: "Listen hesap sınırını (1 MB) aştı, eşitlenemiyor. Bu cihazdaki listen duruyor.",
  rate_limited: "Çok sık eşitleme yapıldı. Bir dakika sonra yeniden dene.",
  unreadable: "Listede okunamayan bir kayıt var. Veri kaybı olmasın diye eşitleme durduruldu.",
  storage: "Bu cihazda yer kalmadı; hesaptaki liste yazılamadı.",
  network: "Sunucuya ulaşılamadı. Değişikliklerin bu cihazda duruyor, sonra yeniden denenecek.",
};

const primary = "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md bg-accent px-4 py-2 text-xs font-semibold text-accent-ink hover:brightness-110 disabled:opacity-60";
const secondary = "min-h-9 rounded-md border border-line bg-surface-2 px-3.5 py-2 text-xs text-fg hover:border-accent disabled:opacity-60";

export function AccountSection() {
  const account = useAccount();
  const { active, profiles } = useProfiles();
  const localCount = Object.keys(useTracker().list).length;
  const [code, setCode] = useState<LoginCode | null>(null);
  const [conflict, setConflict] = useState<Session | null>(null);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [backup, setBackup] = useState<string | null>(null);
  const attempt = useRef<AbortController | null>(null);

  useEffect(() => {
    void firstBackup.get().then(setBackup).catch(() => {});
    // Ayarlar kapanınca bekleyen giriş de biter.
    return () => attempt.current?.abort();
  }, []);

  const finish = async (session: Session, mode: "merge" | "discard-local") => {
    try {
      await connect(session, mode);
    } catch (e) {
      await signOut(session.token);
      throw e;
    }
    setConflict(null);
    setBackup(await firstBackup.get().catch(() => null));
  };

  const run = async (action: () => Promise<void>) => {
    setWorking(true);
    setMessage(null);
    try {
      await action();
    } catch (e) {
      setMessage(e instanceof LoginError ? e.message : "İşlem tamamlanamadı. Biraz sonra yeniden dene.");
    } finally {
      setWorking(false);
    }
  };

  const signIn = () => run(async () => {
    const controller = new AbortController();
    attempt.current = controller;
    try {
      const session = await login(setCode, controller.signal);
      if (!session) return;
      if (belongsToAnother(session.user)) setConflict(session);
      else await finish(session, "merge");
    } finally {
      setCode(null);
    }
  });

  const saveBackup = () => run(async () => {
    setMessage(`Kaydedildi: ${await desktopApi.saveBackup("mozkantracker-giris-oncesi.json", backup!)}`);
  });

  const linkedHere = account.profileId === active.id;
  const linkedName = profiles.find((p) => p.id === account.profileId)?.name;

  return (
    <section className="mt-6" aria-labelledby="account-heading">
      <h3 id="account-heading" className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
        <UserRound className="h-3.5 w-3.5 text-accent" /> Hesap
      </h3>

      {conflict ? (
        <div className="mt-2">
          <p className="text-sm text-fg">{active.name} profilindeki liste başka bir hesaba ait.</p>
          <p className="mt-1 text-xs text-muted">{conflict.user.email} ile giriş yaptın. Hangi listeyle devam edelim?</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" disabled={working} className={primary} onClick={() => void run(() => finish(conflict, "discard-local"))}>
              Yalnızca hesaptaki liste
            </button>
            <button type="button" disabled={working} className={secondary} onClick={() => void run(() => finish(conflict, "merge"))}>
              İki listeyi birleştir
            </button>
            <button type="button" disabled={working} className="px-2 text-xs text-muted hover:text-fg"
              onClick={() => void run(async () => { await signOut(conflict.token); setConflict(null); })}>
              Vazgeç
            </button>
          </div>
        </div>
      ) : account.user ? (
        <>
          <p className="mt-2 text-sm font-semibold text-fg">{account.user.name}</p>
          <p className="break-words text-xs text-muted">{account.user.email}</p>
          <p role="status" className={`mt-2 text-xs ${account.error && linkedHere ? "text-danger" : "text-muted"}`}>
            {!linkedHere
              ? `Hesap “${linkedName ?? "?"}” profiline bağlı. Bu profil yalnızca bu cihazda kalır.`
              : account.busy ? "Eşitleniyor…"
                : account.error ? ERRORS[account.error]
                  : account.syncedAt ? `Son eşitleme: ${new Date(account.syncedAt).toLocaleString("tr-TR")}` : "Henüz eşitlenmedi."}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {linkedHere && (
              <button type="button" disabled={working || account.busy} className={primary} onClick={() => void syncNow(true)}>
                {account.busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Şimdi eşitle
              </button>
            )}
            <button type="button" disabled={working || account.busy} className={secondary}
              onClick={() => void run(async () => {
                await syncNow(false);
                await disconnect();
                setMessage("Çıkış yapıldı. Listen bu cihazda duruyor.");
              })}>
              Çıkış yap
            </button>
            {backup && <button type="button" disabled={working} className={secondary} onClick={() => void saveBackup()}>Girişten önceki listeyi kaydet</button>}
          </div>
        </>
      ) : code ? (
        <div className="mt-2">
          <p className="text-xs text-muted">Tarayıcıda açılan sayfada giriş yap ve bu kodun aynısını gördüğünde onayla.</p>
          <p aria-label="Giriş kodu" className="mt-3 select-all rounded-md border border-line bg-surface py-4 text-center font-mono text-3xl font-bold tracking-[0.15em] text-fg">
            {code.code.slice(0, 4)}-{code.code.slice(4)}
          </p>
          <p role="status" className="mt-3 flex items-center gap-2 text-xs text-muted">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Onayın bekleniyor…
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={secondary} onClick={() => void openExternal(code.url)}>Sayfayı yeniden aç</button>
            <button type="button" className="px-2 text-xs text-muted hover:text-fg" onClick={() => attempt.current?.abort()}>Vazgeç</button>
          </div>
        </div>
      ) : (
        <>
          <p className="mt-1 text-xs text-muted">
            Listen ve kaldığın yer web sitesiyle ve öbür cihazlarınla aynı olsun.
            {localCount > 0 && ` ${active.name} profilindeki ${localCount} yapım hesabındaki listeyle birleşir.`}
          </p>
          <button type="button" disabled={working} className={`${primary} mt-3`} onClick={() => void signIn()}>
            {working && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Giriş yap
          </button>
          {account.error === "signed_out" && !message && <p role="status" className="mt-2 text-xs text-danger">{ERRORS.signed_out}</p>}
        </>
      )}
      {message && <p role="status" className="mt-2 break-words text-xs text-accent">{message}</p>}
    </section>
  );
}
