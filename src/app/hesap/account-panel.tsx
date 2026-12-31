"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  belongsToAnother, connect, disconnect, forgetAccount, syncNow, useAccount, type AccountUser,
} from "@/lib/account-sync";
import { firstBackup } from "@/lib/sync-store";
import type { SyncErrorCode } from "@/lib/sync-engine";
import { exportData } from "@/lib/tracker";

interface ServerAccount {
  enabled: boolean;
  google: boolean;
  devLogin: boolean;
  user: AccountUser | null;
}

const ERRORS: Record<SyncErrorCode, string> = {
  signed_out: "Oturumun kapanmış. Listen bu cihazda duruyor; eşitlemek için yeniden giriş yap.",
  too_large: "Listen hesap sınırını (1 MB) aştı, eşitlenemiyor. Bu cihazdaki listen duruyor.",
  rate_limited: "Çok sık eşitleme yapıldı. Bir dakika sonra yeniden dene.",
  unreadable: "Listede okunamayan bir kayıt var. Veri kaybı olmasın diye eşitleme durduruldu.",
  storage: "Tarayıcı depolaması dolu; hesaptaki liste bu cihaza yazılamadı.",
  network: "Sunucuya ulaşılamadı. Değişikliklerin bu cihazda duruyor, sonra yeniden denenecek.",
};

const button = "rounded-lg border border-line px-4 py-2 font-medium hover:border-fg/60 disabled:opacity-60";
const primary = "rounded-lg bg-fg px-4 py-2 font-medium text-bg disabled:opacity-60";

async function post(path: string, body: unknown = {}) {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as { url?: string };
}

function download(json: string, name: string) {
  const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export function AccountPanel() {
  const account = useAccount();
  const [server, setServer] = useState<ServerAccount | "loading" | "offline">("loading");
  const [conflict, setConflict] = useState<AccountUser | null>(null);
  const [leaving, setLeaving] = useState<"sign-out" | "delete" | null>(null);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [backup, setBackup] = useState<string | null>(null);

  async function refresh() {
    try {
      const res = await fetch("/api/account", { cache: "no-store" });
      if (!res.ok) throw new Error();
      const next = (await res.json()) as ServerAccount;
      if (next.user && belongsToAnother(next.user)) setConflict(next.user);
      else if (next.user) await connect(next.user);
      else if (next.enabled && (await disconnect(false))) setMessage(ERRORS.signed_out);
      setServer(next);
      setBackup(await firstBackup.get().catch(() => null));
    } catch {
      setServer("offline");
    }
  }

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("error")) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMessage("Giriş tamamlanamadı. Yeni hesap açma şu an kapalı olabilir; biraz sonra yeniden dene.");
      window.history.replaceState(null, "", "/hesap");
    }
    void refresh();
  }, []);

  async function act(action: () => Promise<void>) {
    setWorking(true);
    setMessage(null);
    try {
      await action();
    } catch {
      setMessage("İşlem tamamlanamadı. Bağlantını kontrol edip yeniden dene.");
    } finally {
      setWorking(false);
    }
  }

  const google = () =>
    act(async () => {
      const { url } = await post("/api/auth/sign-in/social", {
        provider: "google", callbackURL: "/hesap", errorCallbackURL: "/hesap",
      });
      if (!url) throw new Error();
      window.location.assign(url);
    });

  const testLogin = (who: "a" | "b") =>
    act(async () => {
      await post("/api/account/dev-login", { who });
      await refresh();
    });

  const signOut = (clear: boolean) =>
    act(async () => {
      const synced = await syncNow(false);
      if (clear && !synced &&
        !window.confirm("Son değişikliklerin hesaba gönderilemedi. Yine de bu cihazdaki liste silinsin mi?")) return;
      await post("/api/auth/sign-out");
      await disconnect(clear);
      setLeaving(null);
      setConflict(null);
      await refresh();
    });

  const remove = () =>
    act(async () => {
      await post("/api/auth/delete-user");
      await forgetAccount();
      setLeaving(null);
      await refresh();
      setMessage("Hesabın ve sunucudaki listen silindi. Bu cihazdaki listen duruyor.");
    });

  const resolveConflict = (user: AccountUser, mode: "merge" | "discard-local") =>
    act(async () => {
      await connect(user, mode);
      setConflict(null);
      setBackup(await firstBackup.get().catch(() => null));
    });

  const status = message && <p role="status" className="mt-4 rounded-lg border border-line bg-surface p-3">{message}</p>;

  if (server === "loading") return <p className="mt-6 text-muted">Hesap bilgisi alınıyor…</p>;

  if (conflict) {
    return (
      <section className="mt-6 text-sm">
        <h2 className="text-lg font-semibold">Bu cihazdaki liste başka bir hesaba ait</h2>
        <p className="mt-2 text-muted">
          <strong className="text-fg">{conflict.email}</strong> ile giriş yaptın. Buradaki listeyle ne yapalım?
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" disabled={working} className={primary} onClick={() => void resolveConflict(conflict, "discard-local")}>
            Yalnızca bu hesabın listesini göster
          </button>
          <button type="button" disabled={working} className={button} onClick={() => void resolveConflict(conflict, "merge")}>
            İki listeyi birleştir
          </button>
          <button type="button" disabled={working} className={button}
            onClick={() => void act(async () => { await post("/api/auth/sign-out"); setConflict(null); await refresh(); })}>
            Vazgeç, çıkış yap
          </button>
        </div>
        {status}
      </section>
    );
  }

  if (!account.user) {
    const open = typeof server === "object" && server.enabled;
    return (
      <section className="mt-6 text-sm leading-relaxed">
        <p>
          Giriş yaparsan listen, izlediğin bölümler ve kaldığın yer cihazların arasında kendiliğinden eşitlenir.
          Hesap isteğe bağlı; girişsiz kullanımda her şey bu tarayıcıda kalır.
        </p>
        <p className="mt-2 text-muted">
          İlk girişte bu cihazdaki liste hesabındakiyle birleşir. Neyi sakladığımız:{" "}
          <Link href="/gizlilik" className="underline hover:text-fg">Gizlilik</Link>
        </p>
        {account.error === "signed_out" && <p className="mt-3 text-amber-400">{ERRORS.signed_out}</p>}
        <div className="mt-5 flex flex-wrap gap-3">
          {open && server.google && (
            <button type="button" disabled={working} className={primary} onClick={() => void google()}>
              Google ile giriş yap
            </button>
          )}
          {open && server.devLogin && (["a", "b"] as const).map((who) => (
            <button key={who} type="button" disabled={working} className={button} onClick={() => void testLogin(who)}>
              Test {who.toUpperCase()} ile gir (yalnızca yerel)
            </button>
          ))}
        </div>
        {!open && (
          <p className="mt-3 text-muted">
            {server === "offline" ? "Sunucuya ulaşılamadı; listen bu cihazda çalışmaya devam ediyor." : "Hesaplar şu an kapalı. Listen bu cihazda çalışmaya devam ediyor."}
          </p>
        )}
        {status}
      </section>
    );
  }

  return (
    <section className="mt-6 text-sm leading-relaxed">
      <p className="text-lg font-semibold">{account.user.name}</p>
      <p className="text-muted">{account.user.email}</p>

      <p role="status" className={`mt-4 ${account.error ? "text-amber-400" : "text-muted"}`}>
        {account.busy ? "Eşitleniyor…"
          : account.error ? ERRORS[account.error]
            : account.syncedAt ? `Son eşitleme: ${new Date(account.syncedAt).toLocaleString("tr-TR")}` : "Henüz eşitlenmedi."}
      </p>

      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" disabled={working || account.busy} className={primary} onClick={() => void syncNow(true)}>
          Şimdi eşitle
        </button>
        <button type="button" className={button} onClick={() => download(exportData(), "mozkantracker-verilerim.json")}>
          Verilerimi indir
        </button>
        {backup && (
          <button type="button" className={button} onClick={() => download(backup, "mozkantracker-giris-oncesi.json")}>
            Girişten önceki listeyi indir
          </button>
        )}
        <button type="button" className={button} onClick={() => setLeaving("sign-out")}>Çıkış yap</button>
      </div>

      {leaving === "sign-out" && (
        <div className="mt-4 rounded-lg border border-line bg-surface p-4">
          <p className="font-medium">Bu cihazdaki liste kalsın mı?</p>
          <p className="mt-1 text-muted">Hesabındaki liste her durumda durur. Ortak bir bilgisayardaysan silmeyi seç.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button type="button" disabled={working} className={button} onClick={() => void signOut(false)}>Kalsın, çıkış yap</button>
            <button type="button" disabled={working} className={button} onClick={() => void signOut(true)}>Cihazdan sil, çıkış yap</button>
            <button type="button" disabled={working} className={button} onClick={() => setLeaving(null)}>Vazgeç</button>
          </div>
        </div>
      )}

      <div className="mt-10 border-t border-line pt-5">
        {leaving === "delete" ? (
          <>
            <p className="font-medium">Hesabın ve sunucudaki listen kalıcı olarak silinsin mi?</p>
            <p className="mt-1 text-muted">Geri alınamaz. Bu cihazdaki liste silinmez.</p>
            <div className="mt-3 flex flex-wrap gap-3">
              <button type="button" disabled={working} onClick={() => void remove()}
                className="rounded-lg bg-red-600 px-4 py-2 font-medium text-white disabled:opacity-60">
                Hesabımı kalıcı olarak sil
              </button>
              <button type="button" disabled={working} className={button} onClick={() => setLeaving(null)}>Vazgeç</button>
            </div>
          </>
        ) : (
          <button type="button" className="text-red-400 underline underline-offset-2" onClick={() => setLeaving("delete")}>
            Hesabımı sil
          </button>
        )}
      </div>
      {status}
    </section>
  );
}
