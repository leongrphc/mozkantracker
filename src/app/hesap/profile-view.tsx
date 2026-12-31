"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Avatar } from "@/components/avatar";
import { LandscapeCard } from "@/components/poster-card";
import type { AccountState, AccountUser } from "@/lib/account-sync";
import { useAvatarSync, useCover } from "@/lib/photo";
import { isCover } from "@/lib/photo-format";
import { useTracker, type ListItem, type TrackerState } from "@/lib/tracker";
import { formatHours, watchStats } from "@/lib/watch-stats";
import { AvatarDialog } from "./avatar-dialog";
import { CoverDialog } from "./cover-dialog";
import { Dialog } from "./dialog";
import { Insights } from "./insights";
import { NameDialog } from "./name-dialog";
import { danger, primary, secondary } from "./ui";

/** Geniş görseli olan yapımlar, en son dokunulan önce; izlemeye başlananlar üstte. */
function latestScenes({ list, progress = {} }: TrackerState) {
  const touched = (item: ListItem) => {
    const key = `${item.type}:${item.id}`;
    return Object.entries(progress).reduce(
      (at, [k, p]) => (k === key || k.startsWith(`${key}:`) ? Math.max(at, p.updatedAt) : at),
      item.updatedAt,
    );
  };
  return Object.values(list)
    .filter((item) => item.backdrop)
    .map((item) => ({ item, started: Number(item.status !== "plan"), at: touched(item) }))
    .sort((a, b) => b.started - a.started || b.at - a.at)
    .map(({ item }) => item);
}

/** Geniş ekranda içerik ortada kalır; sağda boşluk oluşmaz. */
const column = "px-gutter mx-auto w-full max-w-[calc(72rem+2*var(--gutter))]";
const heading = "text-lg font-bold sm:text-xl lg:text-2xl";

const SHELF_COLUMNS: Record<number, string> = {
  1: "max-w-md grid-cols-1", 2: "grid-cols-2", 3: "grid-cols-2 sm:grid-cols-3",
};

const CameraIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true" className="size-4">
    <path d="M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z" />
    <circle cx="12" cy="13" r="4" />
  </svg>
);

const Num = ({ children }: { children: ReactNode }) => (
  <strong className="whitespace-nowrap font-black tabular-nums text-fg">{children}</strong>
);

/** Sayılar kutularda değil, tek bir cümlede. Sıfır olan parça söylenmez. */
function Story({ state }: { state: TrackerState }) {
  const { episodes, movies, minutes } = watchStats(state);
  const total = Object.keys(state.list).length;
  const line = "max-w-4xl text-2xl font-medium leading-snug tracking-tight text-fg/60 text-balance sm:text-4xl sm:leading-tight";

  if (!episodes && !movies) {
    return (
      <div>
        <p className={line}>
          {total ? <>Listende <Num>{total} yapım</Num> var, henüz izlediğin bir şey yok.</> : "Listen henüz boş. İzlediğin ilk diziyi ekle, buradan takip et."}
        </p>
        <Link href={total ? "/listem" : "/kesfet"} prefetch={false} className={`${primary} mt-6`}>
          {total ? "Listeme git" : "Dizi ve film keşfet"}
        </Link>
      </div>
    );
  }
  return (
    <p className={line}>
      Bugüne kadar{" "}
      {episodes > 0 && <Num>{episodes.toLocaleString("tr-TR")} bölüm</Num>}
      {episodes > 0 && movies > 0 && " ve "}
      {movies > 0 && <Num>{movies.toLocaleString("tr-TR")} film</Num>}
      {" "}izledin. Bu, ekran başında yaklaşık <Num>{formatHours(minutes)}</Num> demek.
    </p>
  );
}

function SettingRow({ title, children, action }: { title: string; children: ReactNode; action: ReactNode }) {
  return (
    <li className="flex flex-col gap-3 border-t border-line py-5 sm:flex-row sm:items-center sm:justify-between sm:gap-8">
      <div className="min-w-0">
        <h3 className="font-bold">{title}</h3>
        <div className="mt-1 text-sm leading-relaxed text-muted">{children}</div>
      </div>
      <div className="shrink-0">{action}</div>
    </li>
  );
}

export interface ProfileActions {
  sync: () => void;
  download: () => void;
  downloadBackup: (() => void) | null;
  signOut: (clear: boolean) => void;
  remove: () => void;
  connectApp: () => void;
}

export function ProfileView({
  user, account, errorText, status, working, leaving, setLeaving, actions,
}: {
  user: AccountUser;
  account: AccountState;
  errorText: string | null;
  status: string | null;
  working: boolean;
  leaving: "sign-out" | "delete" | null;
  setLeaving: (next: "sign-out" | "delete" | null) => void;
  actions: ProfileActions;
}) {
  const tracker = useTracker();
  const { cover, save } = useCover(user.id);
  const avatar = useAvatarSync(user.id);
  const [editing, setEditing] = useState<"avatar" | "cover" | "name" | null>(null);
  const scenes = latestScenes(tracker);
  // Kapak seçilmediyse son izlenen yapımın sahnesi gösterilir.
  const scene = cover === null ? scenes[0] : undefined;
  const backdrop = cover ?? scene?.backdrop;
  const watching = Object.values(tracker.list)
    .filter((item) => item.status === "watching")
    .sort((a, b) => b.updatedAt - a.updatedAt);
  // Tek yapım izleniyorsa zaten vitrinde duruyor; altında bir daha gösterme.
  const shelf = watching.length === 1 && scene?.id === watching[0].id && scene.type === watching[0].type ? []
    // Yarım satır kalmasın: ya tek sıra ya iki dolu sıra.
    : watching.slice(0, watching.length < 8 ? 4 : 8);
  const syncText = account.busy ? "Eşitleniyor…"
    : errorText ?? (account.syncedAt ? `Son eşitleme: ${new Date(account.syncedAt).toLocaleString("tr-TR", { dateStyle: "medium", timeStyle: "short" })}` : "Henüz eşitlenmedi.");
  const close = () => setLeaving(null);

  return (
    <>
      <section className="relative isolate -mt-16 flex min-h-[48svh] items-end overflow-hidden classic:mt-0 sm:min-h-[56svh]">
        {backdrop ? (
          <Image src={backdrop.replace("/w780/", "/w1280/")} alt="" fill priority sizes="100vw"
            className="-z-20 object-cover object-[center_25%]" />
        ) : (
          <div className="absolute inset-0 -z-20 bg-gradient-to-br from-surface-2 to-bg" />
        )}
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/80 via-black/30 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 -z-10 h-3/4 bg-gradient-to-t from-bg via-bg/60 to-transparent" />
        <div className={`${column} pb-8 pt-28`}>
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:gap-7">
            <button type="button" disabled={!avatar.ready} onClick={() => setEditing("avatar")}
              aria-label={account.avatar ? "Profil resmini değiştir" : "Profil resmi ekle"}
              className="group relative size-20 shrink-0 rounded-md shadow-2xl sm:size-32">
              <Avatar user={user} image={account.avatar} className="size-full rounded-md text-5xl font-black sm:text-7xl" />
              <span aria-hidden="true"
                className="absolute -bottom-2 -right-2 flex size-8 items-center justify-center rounded-full bg-fg text-black shadow-lg transition group-hover:scale-110 sm:size-10">
                <CameraIcon />
              </span>
            </button>
            <div className="min-w-0 flex-1">
              <h1 className="font-display break-words text-4xl leading-none tracking-tight drop-shadow-[0_2px_12px_rgba(0,0,0,0.6)] sm:text-6xl">
                {user.name || "Hesabım"}
              </h1>
              <button type="button" onClick={() => setEditing("name")}
                className="mt-1 min-h-11 text-sm font-bold text-fg/80 underline-offset-4 hover:text-fg hover:underline">
                Adını değiştir
              </button>
              <p className="break-all text-sm text-fg/80 sm:text-base">{user.email}</p>
            </div>
            <div className="flex shrink-0 flex-col items-start gap-3 sm:max-w-60 sm:items-end sm:text-right">
              {scene && (
                <Link href={`/${scene.type}/${scene.id}`} prefetch={false} className="text-sm text-fg/70 hover:text-fg">
                  Son sahnen: <span className="font-bold text-fg">{scene.title}</span>
                </Link>
              )}
              <button type="button" disabled={cover === undefined} onClick={() => setEditing("cover")}
                className="inline-flex min-h-11 items-center gap-2 rounded bg-black/60 px-4 text-sm font-bold ring-1 ring-white/25 backdrop-blur transition hover:bg-black/80 disabled:opacity-60">
                <CameraIcon />
                {cover ? "Kapağı değiştir" : "Kapak fotoğrafı ekle"}
              </button>
            </div>
          </div>
        </div>
      </section>

      <div className={`${column} space-y-10 pb-4 pt-6 classic:pb-14 sm:space-y-12 sm:pt-10`}>
        <Story state={tracker} />

        {shelf.length > 0 && (
          <section>
            <h2 className={heading}>Şu an izlediklerin</h2>
            <ul className={`mt-4 grid gap-3 sm:gap-4 ${SHELF_COLUMNS[shelf.length] ?? "grid-cols-2 sm:grid-cols-4"}`}>
              {shelf.map((item) => <li key={`${item.type}-${item.id}`} className="min-w-0"><LandscapeCard item={item} /></li>)}
            </ul>
          </section>
        )}

        <Insights tracker={tracker} userName={user.name} />

        <section>
          <h2 className={heading}>Hesap ayarları</h2>
        {status && <p role="status" className="mt-4 border-l-4 border-amber-400 bg-surface px-4 py-3 text-sm">{status}</p>}
        <ul className="mt-4 border-b border-line">
          <SettingRow title="Eşitleme"
            action={<button type="button" disabled={working || account.busy} className={primary} onClick={actions.sync}>Şimdi eşitle</button>}>
            <p role="status" className={errorText && !account.busy ? "text-amber-400" : ""}>{syncText}</p>
            <p>Değişikliklerin cihazların arasında kendiliğinden taşınır.</p>
          </SettingRow>
          <SettingRow title="Verilerin"
            action={
              <div className="flex flex-wrap gap-2">
                <button type="button" className={secondary} onClick={actions.download}>Verilerimi indir</button>
                {actions.downloadBackup && (
                  <button type="button" className={secondary} onClick={actions.downloadBackup}>Girişten önceki listeyi indir</button>
                )}
              </div>
            }>
            Listen, puanların ve notların tek dosyada.{" "}
            <Link href="/gizlilik" className="underline underline-offset-2 hover:text-fg">Neyi saklıyoruz?</Link>
          </SettingRow>
          <SettingRow title="Uygulamalar"
            action={<button type="button" className={secondary} onClick={actions.connectApp}>Kod gir</button>}>
            Bilgisayar ya da iPhone uygulamasında giriş yap, çıkan kodu buraya yaz.
          </SettingRow>
          <SettingRow title="Oturum"
            action={<button type="button" className={secondary} onClick={() => setLeaving("sign-out")}>Çıkış yap</button>}>
            Yalnızca bu cihazdaki oturum kapanır.
          </SettingRow>
          <SettingRow title="Hesabı kapat"
            action={<button type="button" className="min-h-11 text-sm font-bold text-red-400 hover:text-red-300" onClick={() => setLeaving("delete")}>Hesabımı sil</button>}>
            Hesabın ve sunucudaki listen kalıcı olarak silinir.
          </SettingRow>
        </ul>
        </section>
      </div>

      {editing === "name" && <NameDialog user={user} onClose={() => setEditing(null)} />}
      {editing === "avatar" && (
        <AvatarDialog user={user} image={account.avatar} save={avatar.save} onClose={() => setEditing(null)} />
      )}
      {editing === "cover" && (
        <CoverDialog cover={cover ?? null} scenes={scenes.filter((item) => isCover(item.backdrop!)).slice(0, 12)}
          save={save} onClose={() => setEditing(null)} />
      )}
      {leaving === "sign-out" && (
        <Dialog title="Bu cihazdaki liste kalsın mı?" onClose={close}>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Hesabındaki liste her durumda durur. Ortak bir bilgisayardaysan cihazdan sil.
          </p>
          <div className="mt-6 grid gap-2">
            <button type="button" disabled={working} className={primary} onClick={() => actions.signOut(false)}>Kalsın, çıkış yap</button>
            <button type="button" disabled={working} className={secondary} onClick={() => actions.signOut(true)}>Cihazdan sil, çıkış yap</button>
            <button type="button" disabled={working} className="min-h-11 text-sm text-muted hover:text-fg" onClick={close}>Vazgeç</button>
          </div>
        </Dialog>
      )}
      {leaving === "delete" && (
        <Dialog title="Hesabın kalıcı olarak silinsin mi?" onClose={close}>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Sunucudaki listen de silinir ve geri getirilemez. Bu cihazdaki liste kalır.
          </p>
          <div className="mt-6 grid gap-2">
            <button type="button" autoFocus disabled={working} className={secondary} onClick={close}>Vazgeç</button>
            <button type="button" disabled={working} className={danger} onClick={actions.remove}>Hesabımı kalıcı olarak sil</button>
          </div>
        </Dialog>
      )}
    </>
  );
}
