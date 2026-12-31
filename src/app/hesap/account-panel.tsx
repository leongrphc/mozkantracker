"use client";

import { useEffect, useState } from "react";
import {
  belongsToAnother, connect, disconnect, forgetAccount, syncNow, useAccount, type AccountUser,
} from "@/lib/account-sync";
import { firstBackup } from "../../../shared/sync-store";
import type { SyncErrorCode } from "@/lib/sync-engine";
import { exportData, useTracker } from "@/lib/tracker";
import { ConnectAppDialog } from "./connect-app-dialog";
import { ConflictView, LoginView } from "./login-view";
import { ProfileView } from "./profile-view";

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

async function post(path: string, body: unknown = {}) {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as { url?: string };
}

/** Google'dan dönünce uygulamanın kodu kaybolmasın. */
const backTo = (code: string | null) => (code ? `/hesap?user_code=${encodeURIComponent(code)}` : "/hesap");

function download(json: string, name: string) {
  const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export function AccountPanel({ posters }: { posters: string[] }) {
  const account = useAccount();
  const localCount = Object.keys(useTracker().list).length;
  const [server, setServer] = useState<ServerAccount | "loading" | "offline">("loading");
  const [conflict, setConflict] = useState<AccountUser | null>(null);
  const [leaving, setLeaving] = useState<"sign-out" | "delete" | null>(null);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [backup, setBackup] = useState<string | null>(null);
  /** Uygulamadan gelen giriş kodu; boş metin: kod elle yazılacak. */
  const [appCode, setAppCode] = useState<string | null>(null);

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
    const params = new URLSearchParams(window.location.search);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAppCode(params.get("user_code"));
    if (params.has("error")) {
      setMessage("Giriş tamamlanamadı. Yeni hesap açma şu an kapalı olabilir; biraz sonra yeniden dene.");
      window.history.replaceState(null, "", backTo(params.get("user_code")));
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
        provider: "google", callbackURL: backTo(appCode), errorCallbackURL: backTo(appCode),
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
      setLeaving(null);
      await disconnect(clear);
      setConflict(null);
      await refresh();
    });

  const remove = () =>
    act(async () => {
      await post("/api/auth/delete-user");
      setLeaving(null);
      await forgetAccount();
      await refresh();
      setMessage("Hesabın ve sunucudaki listen silindi. Bu cihazdaki listen duruyor.");
    });

  const resolveConflict = (user: AccountUser, mode: "merge" | "discard-local") =>
    act(async () => {
      await connect(user, mode);
      setConflict(null);
      setBackup(await firstBackup.get().catch(() => null));
    });

  if (conflict) {
    return (
      <ConflictView
        posters={posters}
        email={conflict.email}
        working={working}
        status={message}
        onReplace={() => void resolveConflict(conflict, "discard-local")}
        onMerge={() => void resolveConflict(conflict, "merge")}
        onCancel={() => void act(async () => {
          await post("/api/auth/sign-out");
          setConflict(null);
          await refresh();
        })}
      />
    );
  }

  if (account.user) {
    return (
      <>
      <ProfileView
        user={account.user}
        account={account}
        errorText={account.error && ERRORS[account.error]}
        status={message}
        working={working}
        leaving={leaving}
        setLeaving={setLeaving}
        actions={{
          sync: () => void syncNow(true),
          download: () => download(exportData(), "mozkantracker-verilerim.json"),
          downloadBackup: backup ? () => download(backup, "mozkantracker-giris-oncesi.json") : null,
          signOut: (clear) => void signOut(clear),
          remove: () => void remove(),
          connectApp: () => setAppCode(""),
        }}
      />
      {appCode !== null && typeof server === "object" && server.user && (
        <ConnectAppDialog initialCode={appCode} email={server.user.email} onClose={() => {
          setAppCode(null);
          window.history.replaceState(null, "", "/hesap");
        }} />
      )}
      </>
    );
  }

  const ready = typeof server === "object" ? server : null;
  return (
    <LoginView
      posters={posters}
      loading={server === "loading"}
      google={Boolean(ready?.google)}
      devLogin={Boolean(ready?.enabled && ready.devLogin)}
      notice={
        server === "offline" ? "Sunucuya ulaşılamadı. Listen bu cihazda çalışmaya devam ediyor, giriş için biraz sonra yeniden dene."
          : ready && !ready.enabled ? "Hesaplar şu an kapalı. Listen bu cihazda çalışmaya devam ediyor."
            : null
      }
      status={message ?? (account.error === "signed_out" ? ERRORS.signed_out : appCode ? "Uygulamayı bağlamak için önce giriş yap." : null)}
      working={working}
      localCount={localCount}
      onGoogle={() => void google()}
      onTestLogin={(who) => void testLogin(who)}
    />
  );
}
