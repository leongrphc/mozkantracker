import { ExternalLink } from "lucide-react";
import { useEffect, useMemo, type ReactNode } from "react";
import { latestScenes } from "../../../shared/profile-insights";
import { formatHours, watchStats } from "../../../shared/watch-stats";
import { PROFILE_URL, refreshAccount, useAccount, useAccountCover } from "@/lib/account";
import { openExternal } from "@/lib/open-external";
import { isTauriRuntime } from "@/lib/platform";
import { useProfiles } from "@/lib/profiles";
import { cardFromTracked } from "@/lib/stats";
import { useAppDesign } from "@/lib/theme";
import type { TmdbCard } from "@/lib/tmdb";
import { useTracker, type TrackedItem } from "@/lib/tracker";
import { useTitleDetails, type ProfileItem } from "@/lib/use-title-details";
import { MediaCard } from "./MediaCard";
import { ProfileInsights, TitleButton } from "./ProfileInsights";

/** Geniş ekranda içerik ortada kalır; sağda boşluk oluşmaz. */
const column = "px-gutter mx-auto w-full max-w-[calc(72rem+2*var(--gutter))]";

const LANDSCAPE: Record<number, string> = {
  1: "max-w-md grid-cols-1", 2: "grid-cols-2", 3: "grid-cols-2 sm:grid-cols-3",
};

const Num = ({ children }: { children: ReactNode }) => (
  <strong className="whitespace-nowrap font-black tabular-nums text-fg">{children}</strong>
);

const primary = "min-h-11 rounded bg-fg px-5 text-sm font-bold text-black transition hover:bg-fg/80";
const overlay = "inline-flex min-h-11 items-center gap-2 rounded bg-black/60 px-4 text-sm font-bold text-fg ring-1 ring-white/25 backdrop-blur transition hover:bg-black/80";

interface ProfileViewProps {
  onSelectMedia: (card: TmdbCard) => void;
  onOpenList: () => void;
  onDiscover: () => void;
  onOpenAccount: () => void;
}

export function ProfileView({ onSelectMedia, onOpenList, onDiscover, onOpenAccount }: ProfileViewProps) {
  const tracker = useTracker();
  const classic = useAppDesign() === "classic";
  const { active } = useProfiles();
  const account = useAccount();
  const savedCover = useAccountCover();
  // Hesap başka bir profile bağlıysa burada yalnızca bu cihazdaki profil görünür.
  const user = account.profileId === active.id ? account.user : null;

  // Site tarayıcıda düzenlenip uygulamaya dönülünce yenilik görünsün.
  useEffect(() => {
    if (!user) return;
    const refresh = () => void refreshAccount();
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const all = useMemo<Record<string, ProfileItem>>(() => ({ ...tracker.webShows, ...tracker.list }), [tracker.webShows, tracker.list]);
  const list = useTitleDetails(all);
  const cover = user ? savedCover : null;
  // Kapak seçilmediyse son izlenen yapımın sahnesi gösterilir.
  const scene = cover === null ? latestScenes(list, tracker.progress)[0] : undefined;
  const backdrop = (cover ?? scene?.backdrop)?.replace("/w780/", "/w1280/");
  const name = user?.name || active.name;
  const open = (item: ProfileItem) => {
    if (item.type !== "tvm") onSelectMedia(cardFromTracked(item as TrackedItem));
  };

  const { episodes, movies, minutes } = watchStats({ list, watched: tracker.watched, watchEvents: tracker.watchEvents });
  const total = Object.keys(list).length;
  const watching = Object.values(list)
    .filter((item): item is TrackedItem => item.status === "watching" && item.type !== "tvm")
    .sort((a, b) => b.updatedAt - a.updatedAt);
  // Tek yapım izleniyorsa zaten vitrinde duruyor; altında bir daha gösterme.
  const alone = watching.length === 1 && scene?.id === watching[0].id && scene.type === watching[0].type;
  // Yarım satır kalmasın: ya tek sıra ya iki dolu sıra.
  const shelf = alone ? [] : classic ? watching.slice(0, 6) : watching.slice(0, watching.length < 8 ? 4 : 8);
  const shelfColumns = classic ? "grid-cols-2 sm:grid-cols-4 lg:grid-cols-6" : LANDSCAPE[shelf.length] ?? "grid-cols-2 sm:grid-cols-4";
  const line = "max-w-4xl text-2xl font-medium leading-snug tracking-tight text-fg/60 text-balance sm:text-4xl sm:leading-tight";

  return (
    <div className="pb-14">
      {/* Telefonda üst çubuk iki satır ve çentik kadar uzun; kapak onun da arkasına uzanır. */}
      <section className={`relative isolate flex items-end overflow-hidden sm:min-h-[56vh] ${classic ? "min-h-[48vh]" : "-mt-16 max-sm:-mt-40 max-sm:min-h-[calc(48vh+6rem)]"}`}>
        {backdrop
          ? <img src={backdrop} alt="" className="absolute inset-0 -z-20 h-full w-full object-cover object-[center_25%]" />
          : <div className="absolute inset-0 -z-20 bg-gradient-to-br from-surface-2 to-bg" />}
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/80 via-black/30 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 -z-10 h-3/4 bg-gradient-to-t from-bg via-bg/60 to-transparent" />
        <div className={`${column} pb-8 ${classic ? "pt-28" : "pt-28 max-sm:pt-52"}`}>
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:gap-7">
            <span aria-hidden="true" style={{ backgroundColor: active.color }}
              className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-md text-5xl font-black text-black shadow-2xl sm:size-32 sm:text-7xl">
              {user && account.avatar
                ? <img src={account.avatar} alt="" className="h-full w-full object-cover" />
                : name.trim().charAt(0).toLocaleUpperCase("tr")}
            </span>
            <div className="min-w-0 flex-1">
              <h1 className="font-display break-words text-4xl leading-none tracking-tight text-fg drop-shadow-[0_2px_12px_rgba(0,0,0,0.6)] sm:text-6xl">{name}</h1>
              <p className="mt-3 break-all text-sm text-fg/80 sm:text-base">{user ? user.email : "Bu profil yalnızca bu cihazda."}</p>
            </div>
            <div className="flex shrink-0 flex-col items-start gap-3 sm:max-w-60 sm:items-end sm:text-right">
              {scene && (
                <TitleButton item={scene} onOpen={open} className="text-sm text-fg/70 hover:text-fg sm:text-right">
                  Son sahnen: <span className="font-bold text-fg">{scene.title}</span>
                </TitleButton>
              )}
              {user ? (
                <button type="button" onClick={() => void openExternal(PROFILE_URL)} className={overlay}>
                  <ExternalLink className="h-4 w-4" /> Sitede düzenle
                </button>
              ) : isTauriRuntime() && !account.user && (
                <button type="button" onClick={onOpenAccount} className={overlay}>Hesapla giriş yap</button>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className={`${column} space-y-10 pt-6 sm:space-y-12 sm:pt-10`}>
        {episodes || movies ? (
          <p className={line}>
            Bugüne kadar{" "}
            {episodes > 0 && <Num>{episodes.toLocaleString("tr-TR")} bölüm</Num>}
            {episodes > 0 && movies > 0 && " ve "}
            {movies > 0 && <Num>{movies.toLocaleString("tr-TR")} film</Num>}
            {" "}izledin. Bu, ekran başında yaklaşık <Num>{formatHours(minutes)}</Num> demek.
          </p>
        ) : (
          <div>
            <p className={line}>
              {total ? <>Listende <Num>{total} yapım</Num> var, henüz izlediğin bir şey yok.</> : "Listen henüz boş. İzlediğin ilk diziyi ekle, buradan takip et."}
            </p>
            <button type="button" onClick={total ? onOpenList : onDiscover} className={`${primary} mt-6`}>
              {total ? "Listeme git" : "Dizi ve film keşfet"}
            </button>
          </div>
        )}

        {shelf.length > 0 && (
          <section>
            <h2 className="font-display text-lg text-fg sm:text-xl lg:text-2xl classic:text-3xl">Şu an izlediklerin</h2>
            <div className={`mt-4 grid gap-3 sm:gap-4 ${shelfColumns}`}>
              {shelf.map((item) => (
                <MediaCard key={`${item.type}-${item.id}`} variant="landscape" onSelect={onSelectMedia}
                  item={{ ...cardFromTracked(item), backdrop: item.backdrop ?? null }} />
              ))}
            </div>
          </section>
        )}

        <ProfileInsights tracker={tracker} list={list} userName={name} onOpen={open} onOpenList={onOpenList} />
      </div>
    </div>
  );
}
