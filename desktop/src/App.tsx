import type { Filters } from "../../shared/discovery";
import { listen } from "@tauri-apps/api/event";
import {
  BarChart3,
  Bookmark,
  Calendar,
  ChevronDown,
  Compass,
  Download,
  Home,
  Keyboard,
  Loader2,
  Play,
  Radio,
  RefreshCw,
  Settings,
  Sparkles,
  UserRound,
} from "lucide-react";
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { startAccountSync } from "./lib/account";
import { HeroBanner } from "./components/HeroBanner";
import type { PlayRequest } from "./components/HlsPlayerModal";
import { MediaCard, RankedCard } from "./components/MediaCard";
import { MediaRow } from "./components/MediaRow";
import { IosCardActions } from "./components/IosCardActions";
import { IosTabBar } from "./components/IosTabBar";
import { ProfileMenu } from "./components/ProfileMenu";
import { WindowControls } from "./components/WindowControls";
import { ClassicHeroBanner } from "./components/classic/HeroBanner";
import { ClassicSearchBar } from "./components/classic/SearchBar";
import { SearchBar } from "./components/SearchBar";

const CalendarView = lazy(() =>
  import("./components/CalendarView").then((m) => ({ default: m.CalendarView })),
);
const CommandPaletteModal = lazy(() =>
  import("./components/CommandPaletteModal").then((m) => ({ default: m.CommandPaletteModal })),
);
const DetailView = lazy(() =>
  import("./components/DetailView").then((m) => ({ default: m.DetailView })),
);
const ClassicDetailView = lazy(() =>
  import("./components/classic/DetailView").then((m) => ({ default: m.ClassicDetailView })),
);
const DiscoverView = lazy(() =>
  import("./components/DiscoverView").then((m) => ({ default: m.DiscoverView })),
);
const DownloadsView = lazy(() =>
  import("./components/DownloadsView").then((m) => ({ default: m.DownloadsView })),
);
const HlsPlayerModal = lazy(() =>
  import("./components/HlsPlayerModal").then((m) => ({ default: m.HlsPlayerModal })),
);
const LiveTvView = lazy(() =>
  import("./components/LiveTvView").then((m) => ({ default: m.LiveTvView })),
);
const MyListView = lazy(() =>
  import("./components/MyListView").then((m) => ({ default: m.MyListView })),
);
const OnboardingModal = lazy(() =>
  import("./components/OnboardingModal").then((m) => ({ default: m.OnboardingModal })),
);
const ProfileView = lazy(() =>
  import("./components/ProfileView").then((m) => ({ default: m.ProfileView })),
);
const RobotView = lazy(() =>
  import("./components/RobotView").then((m) => ({ default: m.RobotView })),
);
const RouletteModal = lazy(() =>
  import("./components/RouletteModal").then((m) => ({ default: m.RouletteModal })),
);
const SearchResultsView = lazy(() =>
  import("./components/SearchResultsView").then((m) => ({ default: m.SearchResultsView })),
);
const SettingsModal = lazy(() =>
  import("./components/SettingsModal").then((m) => ({ default: m.SettingsModal })),
);
const ShortcutsModal = lazy(() =>
  import("./components/ShortcutsModal").then((m) => ({ default: m.ShortcutsModal })),
);
const StatsView = lazy(() =>
  import("./components/StatsView").then((m) => ({ default: m.StatsView })),
);
import { checkNewEpisodeNotifications } from "./lib/notifications";
import { useT } from "./lib/i18n";
import { getDisabledProviders, getMinimizeToTray } from "./lib/player-prefs";
import { useProfiles } from "./lib/profiles";
import { cardFromTracked, computeNextEpisode } from "./lib/stats";
import { setPreviewPlayHandler } from "./lib/preview-play";
import { daysSince, freshEpisode, recentEpisode } from "../../shared/episodes";
import { useSchedules } from "./lib/use-schedules";
import { useDetailHistory } from "./lib/detail-history";
import { mediaGridClass, useAppDesign, useCardDensity } from "./lib/theme";
import {
  desktopApi,
  isIOS,
  isTauriRuntime,
  type ScraperMediaItem,
} from "./lib/tauri-api";
import {
  useCardLongPress,
  useEdgeSwipeBack,
  usePullToRefresh,
  useSheetDragToDismiss,
  type CardRef,
} from "./lib/ios";
import {
  hasTmdbKey,
  tmdbDiscover,
  tmdbRecommendations,
  tmdbSearch,
  tmdbTrending,
  type TmdbCard,
  type TmdbMediaType,
} from "./lib/tmdb";
import { blendPicks, recommendationSeeds } from "../../shared/recommendations";
import { FAVORITES_LIST_ID, itemKey, useTracker } from "./lib/tracker";
import {
  checkForAppUpdate,
  getAutoCheckUpdates,
  type UpdateCheckResult,
} from "./lib/updater";

type AvailableUpdate = Exclude<UpdateCheckResult, { kind: "up-to-date" }>;

type NavTab = "profile" | "home" | "discover" | "list" | "stats" | "calendar" | "robot" | "live" | "downloads";
export function App() {
  const t = useT();
  const design = useAppDesign();
  const density = useCardDensity();
  const gridClass = mediaGridClass(density);
  const { active: profile } = useProfiles();
  const tracker = useTracker();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchSeqRef = useRef(0);
  const trackedListRef = useRef(tracker.list);
  trackedListRef.current = tracker.list;

  const [tab, setTab] = useState<NavTab>("home");
  const history = useDetailHistory();
  const { selected, back: goBack, clear: clearHistory } = history;

  const [playReq, setPlayReq] = useState<PlayRequest | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [rouletteOpen, setRouletteOpen] = useState(false);
  const [tmdbTick, setTmdbTick] = useState(0);
  const [availableUpdate, setAvailableUpdate] = useState<AvailableUpdate | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<TmdbCard[] | null>(null);
  const [scraperSearch, setScraperSearch] = useState<ScraperMediaItem[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    searchSeqRef.current++;
    setSearchQuery("");
    setSearchResults(null);
    setScraperSearch([]);
    setSearching(false);
    clearHistory();
  }, [profile.id, clearHistory]);

  const [trending, setTrending] = useState<TmdbCard[]>([]);
  const [suggestions, setSuggestions] = useState<TmdbCard[][]>([]);
  const [popularTv, setPopularTv] = useState<TmdbCard[]>([]);
  const [popularMovies, setPopularMovies] = useState<TmdbCard[]>([]);
  const [headerSolid, setHeaderSolid] = useState(false);
  const [browseOpen, setBrowseOpen] = useState(false);
  const [scraperPopular, setScraperPopular] = useState<ScraperMediaItem[]>([]);
  const [loadingHome, setLoadingHome] = useState(false);

  // Keşfet filtreleri + sayfalama
  const [discovery, setDiscovery] = useState<Filters>({ tur: "movie", sirala: "popular", sayfa: 1 });

  const tmdbReady = hasTmdbKey();

  const openMedia = history.open;

  useEffect(() => {
    if (!isTauriRuntime()) return;
    void desktopApi.setDisabledProviders(getDisabledProviders());
    void desktopApi.setMinimizeToTray(getMinimizeToTray());
    let unlisten: (() => void) | undefined;
    void listen<boolean>("panic", (evt) => {
      if (evt.payload) setPlayReq(null);
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    try {
      if (localStorage.getItem("mozkantracker.desktop.onboarded") === "1") return;
      if (Object.keys(trackedListRef.current).length > 0) {
        localStorage.setItem("mozkantracker.desktop.onboarded", "1");
      } else {
        setOnboardingOpen(true);
      }
    } catch {
      // yoksay
    }
  }, []);

  useEffect(() => {
    if (!isTauriRuntime() || !getAutoCheckUpdates()) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      void checkForAppUpdate()
        .then((res) => {
          if (alive && res.kind !== "up-to-date") {
            setAvailableUpdate(res);
          }
        })
        .catch(() => {});
    }, 4000);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, []);

  // Gezinme çubuğu: üstte saydam, kaydırınca koyu
  useEffect(() => (isTauriRuntime() ? startAccountSync() : undefined), []);

  useEffect(() => {
    const onScroll = () => setHeaderSolid(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const loadHome = useCallback(async (force = false) => {
    setLoadingHome(true);
    const tmdbTask = hasTmdbKey()
      ? tmdbTrending("all").then((items) => setTrending(items))
      : Promise.resolve().then(() => setTrending([]));
    const tvTask = hasTmdbKey()
      ? tmdbDiscover({ type: "tv", sortBy: "popularity.desc", page: 1 }).then(setPopularTv)
      : Promise.resolve().then(() => setPopularTv([]));
    const movieTask = hasTmdbKey()
      ? tmdbDiscover({ type: "movie", sortBy: "popularity.desc", page: 1 }).then(setPopularMovies)
      : Promise.resolve().then(() => setPopularMovies([]));
    const scraperTask = isTauriRuntime()
      ? desktopApi.popular(force).then((pop) => setScraperPopular(pop.slice(0, 24)))
      : Promise.resolve();

    await Promise.allSettled([tmdbTask, tvTask, movieTask, scraperTask]);
    setLoadingHome(false);
  }, []);

  useEffect(() => {
    void loadHome();
  }, [loadHome, tmdbTick]);

  // Takip edilen dizilerin bugün yayınlanan bölümleri için masaüstü bildirimi (saatlik)
  useEffect(() => {
    void checkNewEpisodeNotifications(Object.values(trackedListRef.current));
    const timer = window.setInterval(() => {
      void checkNewEpisodeNotifications(Object.values(trackedListRef.current));
    }, 60 * 60_000);
    return () => window.clearInterval(timer);
  }, [tmdbTick, profile.id]);

  // "Sana Özel Öneriler" — 8+ puanlı veya favori içeriklerden TMDB önerilerini harmanla
  const favIds = tracker.customLists.find((l) => l.id === FAVORITES_LIST_ID)?.items ?? [];
  const tracked = Object.values(tracker.list);
  const recSeeds = recommendationSeeds(tracked, favIds);
  // Öneri kaynağı: suggestions[i] recSeeds[i]'den çekildi; tohumlar değişirken bir kare boyunca eşleşmeyebilir
  const forYou = blendPicks(suggestions, tracked).map(({ item, source }) => ({
    item,
    reason: recSeeds[source] ? t.similarTo.replace("{title}", recSeeds[source].title) : undefined,
  }));
  const recSeedKey = recSeeds.map((s) => `${s.type}:${s.id}`).join(",");

  useEffect(() => {
    if (!recSeedKey || !hasTmdbKey()) {
      setSuggestions([]);
      return;
    }
    const cacheKey = `mozkantracker.foryou.v2.${profile.id}.${recSeedKey}`;
    setSuggestions([]);
    try {
      const cached = sessionStorage.getItem(cacheKey);
      if (cached) {
        setSuggestions(JSON.parse(cached) as TmdbCard[][]);
        return;
      }
    } catch {
      // sessionStorage okunamazsa canlı çek
    }
    let alive = true;
    const seeds = recSeedKey.split(",").map((pair) => {
      const [tp, rawId] = pair.split(":");
      return { type: tp as TmdbMediaType, id: Number(rawId) };
    });
    void Promise.allSettled(seeds.map((s) => tmdbRecommendations(s.type, s.id))).then((results) => {
      if (!alive) return;
      const out = results.map((result) => result.status === "fulfilled" ? result.value : []);
      setSuggestions(out);
      try {
        if (results.every((r) => r.status === "fulfilled")) sessionStorage.setItem(cacheKey, JSON.stringify(out));
      } catch {
        // yoksay
      }
    });
    return () => {
      alive = false;
    };
  }, [recSeedKey, tmdbTick, profile.id]);

  // Global klavye kısayolları (/, ?, 1-8, Esc, Alt+Left) + fare geri tuşu
  useEffect(() => {
    const tabOrder: NavTab[] = ["home", "discover", "list", "stats", "calendar", "robot", "live", "downloads"];
    const onKey = (e: KeyboardEvent) => {
      if (playReq) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
        return;
      }
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;

      if (e.key === "Escape") {
        if (rouletteOpen) setRouletteOpen(false);
        else if (onboardingOpen) setOnboardingOpen(false);
        else if (paletteOpen) setPaletteOpen(false);
        else if (shortcutsOpen) setShortcutsOpen(false);
        else if (settingsOpen) setSettingsOpen(false);
        else if (history.depth > 0) goBack();
        return;
      }

      if (e.altKey && e.key === "ArrowLeft" && history.depth > 0) {
        e.preventDefault();
        goBack();
        return;
      }

      if (inInput) return;

      if (e.key === "/") {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === "?") {
        e.preventDefault();
        setShortcutsOpen((o) => !o);
      } else if (e.key >= "1" && e.key <= "8") {
        const next = tabOrder[Number(e.key) - 1];
        if (next) {
          clearHistory();
          setSearchResults(null);
          setTab(next);
        }
      }
    };
    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 3 && !playReq && history.depth > 0) {
        e.preventDefault();
        goBack();
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [playReq, rouletteOpen, onboardingOpen, paletteOpen, shortcutsOpen, settingsOpen, history.depth, goBack, clearHistory]);

  const runSearch = async (query: string) => {
    const q = query.trim();
    const seq = ++searchSeqRef.current;
    if (!q) {
      setSearchResults(null);
      setScraperSearch([]);
      setSearching(false);
      return;
    }
    clearHistory();
    setSearching(true);
    setSearchResults([]);
    setScraperSearch([]);

    const tmdbTask = hasTmdbKey()
      ? tmdbSearch(q).then((res) => {
          if (searchSeqRef.current === seq) setSearchResults(res);
        })
      : Promise.resolve();
    const scraperTask = isTauriRuntime()
      ? desktopApi.search(q).then((local) => {
          if (searchSeqRef.current === seq) setScraperSearch(local.slice(0, 24));
        })
      : Promise.resolve();

    await Promise.allSettled([tmdbTask, scraperTask]);
    if (searchSeqRef.current === seq) setSearching(false);
  };

  const quickPlayCard = (card: TmdbCard) => {
    const prog = tracker.progress[itemKey(card.type, card.id)];
    setPlayReq({
      title: card.title,
      originalTitle: card.originalTitle,
      originalLanguage: card.originalLanguage,
      tmdbId: card.id,
      mediaType: card.type,
      season: card.type === "tv" ? (prog?.season ?? 1) : undefined,
      episode: card.type === "tv" ? (prog?.episode ?? 1) : undefined,
      poster: card.poster,
      resumeAt: prog?.position,
    });
  };

  // Fragman önizlemesindeki "Oynat" bu işi kullanır (lib/preview-play.ts).
  useEffect(() => {
    setPreviewPlayHandler(quickPlayCard);
    return () => setPreviewPlayHandler(null);
  });

  const continueWatching = Object.values(tracker.list)
    .filter((i) => i.status === "watching")
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 6);

  const watchedShows = Object.values(tracker.list)
    .filter((i) => i.status === "watching" && i.type === "tv")
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 6);
  // Bitirdim denen dizilerin yeni sezonu/bölümü de "Bu hafta yeni bölüm"e girer.
  const finishedShows = Object.values(tracker.list)
    .filter((i) => i.status === "done" && i.type === "tv")
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 6);
  const schedules = useSchedules([...watchedShows, ...finishedShows].map((show) => show.id));
  const episodeRows = [...watchedShows, ...finishedShows].flatMap((show) => {
    const k = itemKey(show.type, show.id);
    const schedule = schedules[show.id];
    const seen = tracker.watched[k] ?? [];
    const next = computeNextEpisode(seen, tracker.progress[k], schedule);
    const fresh = schedule ? freshEpisode(show.status, recentEpisode(schedule), seen, next) : null;
    const ep = fresh ? { season: fresh.season, episode: fresh.episode } : show.status === "watching" ? next : null;
    if (!ep) return [];
    const resumeAt = tracker.progress[`${k}:s${ep.season}e${ep.episode}`]?.position;
    return [{ show, next: ep, fresh: fresh?.date, resumeAt }];
  });
  // Yeni çıkan bölüme yetişilmiş diziler ayrı rafta; geride kalınanlar "Sıradaki"de.
  const freshShows = episodeRows.filter((row) => row.fresh);
  const upNextShows = episodeRows.filter((row) => !row.fresh);
  const airedLabel = (date: string) => {
    const days = daysSince(date);
    return days <= 0 ? t.airedToday : days === 1 ? t.airedYesterday : t.airedDaysAgo.replace("{n}", String(days));
  };

  const renderEpisodeCard = ({ show, next, fresh, resumeAt }: (typeof episodeRows)[number]) => (
    <div
      key={`next:${show.id}`}
      className="group relative flex overflow-hidden rounded-md bg-surface shadow-lg ring-1 ring-white/5 transition hover:ring-white/25"
    >
      <button
        type="button"
        onClick={() => openMedia(cardFromTracked(show))}
        className="aspect-[2/3] w-20 shrink-0 bg-surface-2"
        aria-label={show.title}
      >
        {show.poster && (
          <img src={show.poster} alt="" className="h-full w-full object-cover" />
        )}
      </button>
      <div className="flex min-w-0 flex-1 flex-col p-3">
        <button
          type="button"
          onClick={() => openMedia(cardFromTracked(show))}
          className="truncate text-left font-bold text-fg hover:underline"
        >
          {show.title}
        </button>
        <p className="text-sm text-fg/70">
          {fresh ? `S${next.season}:B${next.episode} · ${airedLabel(fresh)}` : `Sıradaki: S${next.season}:B${next.episode}`}
        </p>
        <div className="mt-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setPlayReq({
                title: show.title,
                originalTitle: show.originalTitle,
                tmdbId: show.id,
                mediaType: "tv",
                season: next.season,
                episode: next.episode,
                resumeAt,
                poster: show.poster,
                runtime: show.runtime,
              })
            }
            className="inline-flex items-center gap-1.5 rounded bg-fg px-3 py-1.5 text-xs font-bold text-black transition hover:bg-fg/75"
            title={`S${next.season}E${next.episode} Oynat`}
          >
            <Play className="h-3.5 w-3.5 fill-current" /> Oynat
          </button>
          {fresh && (
            <span className="rounded-sm bg-accent px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-accent-ink">
              {t.newEpisode}
            </span>
          )}
        </div>
      </div>
    </div>
  );

  const navItems: { id: NavTab; label: string; icon: typeof Home }[] = [
    { id: "home", label: t.navHome, icon: Home },
    { id: "discover", label: t.navDiscover, icon: Compass },
    { id: "list", label: t.navList, icon: Bookmark },
    { id: "stats", label: t.navStats, icon: BarChart3 },
    { id: "calendar", label: t.navCalendar, icon: Calendar },
    { id: "robot", label: t.navRobot, icon: Sparkles },
    { id: "live", label: t.navLive, icon: Radio },
    { id: "downloads", label: t.navDownloads, icon: Download },
  ];

  // Sinema'nın üst menüsü dolu; orada profil, avatar menüsünden açılır.
  const profileItem = { id: "profile" as const, label: t.navProfile, icon: UserRound };

  const goTab = (id: NavTab) => {
    clearHistory();
    setSearchResults(null);
    setBrowseOpen(false);
    setTab(id);
    window.scrollTo({ top: 0 });
  };
  const activeTab = !selected && searchResults === null ? tab : null;
  const activeLabel = [...navItems, profileItem].find((n) => n.id === activeTab)?.label ?? t.navHome;
  const onHome = (activeTab === "home" && trending.length > 0) || activeTab === "profile" || Boolean(selected);

  // iPhone: soldan kaydırınca detaydan / arama sonuçlarından geri dön; paneller aşağı çekilince kapanır.
  useSheetDragToDismiss();
  useEdgeSwipeBack(Boolean(selected) || searchResults !== null, () => {
    if (selected) goBack();
    else {
      setSearchResults(null);
      setSearchQuery("");
    }
  });
  // iPhone: karta uzun basınca işlem paneli, ana sayfada aşağı çekince yenile.
  const [cardMenu, setCardMenu] = useState<CardRef | null>(null);
  useCardLongPress(setCardMenu);
  const pullIndicatorRef = useRef<HTMLDivElement>(null);
  usePullToRefresh(activeTab === "home", () => loadHome(true), pullIndicatorRef);

  const iosTabBar = isIOS() ? (
    <>
      <div
        ref={pullIndicatorRef}
        aria-hidden
        className="pull-indicator pointer-events-none fixed left-1/2 top-[calc(env(safe-area-inset-top)+0.75rem)] z-40 flex h-9 w-9 -translate-x-1/2 items-center justify-center rounded-full bg-surface/90 opacity-0 shadow-lg ring-1 ring-white/10"
      >
        <RefreshCw className="h-4 w-4 text-accent" />
      </div>
      <IosTabBar
        primary={navItems.filter((n) => ["home", "discover", "list", "calendar"].includes(n.id))}
        more={[profileItem, ...navItems.filter((n) => !["home", "discover", "list", "calendar"].includes(n.id))]}
        active={activeTab}
        moreLabel={t.navMore}
        settingsLabel={t.settingsTitle}
        onSelect={goTab}
        onOpenSettings={() => setSettingsOpen(true)}
      />
      {cardMenu && (
        <IosCardActions
          card={cardMenu}
          onClose={() => setCardMenu(null)}
          onOpen={(c) => openMedia({ type: c.type, id: c.id })}
        />
      )}
    </>
  ) : null;

  const cinemaHome = (
            <div className="pb-10">
              {trending.length > 0 ? (
                <HeroBanner items={trending} onSelect={openMedia} onPlay={quickPlayCard} />
              ) : (
                <div className="h-6" />
              )}

              <div className={`relative z-10 space-y-3 ${trending.length > 0 ? "-mt-[7vw]" : ""}`}>
                {continueWatching.length > 0 && (
                  <MediaRow title={t.continueWatching} onSeeAll={() => goTab("list")}>
                    {continueWatching.map((item) => {
                      const k = itemKey(item.type, item.id);
                      const prog = tracker.progress[k];
                      const ratio =
                        prog && prog.duration > 0 ? prog.position / prog.duration : undefined;
                      const sub =
                        item.type === "tv" && prog?.season
                          ? `S${prog.season}:B${prog.episode}`
                          : item.year;
                      return (
                        <MediaCard
                          key={k}
                          item={item}
                          variant="landscape"
                          subtitle={sub}
                          progressRatio={ratio ?? 0.02}
                          onSelect={openMedia}
                          onQuickPlay={quickPlayCard}
                        />
                      );
                    })}
                  </MediaRow>
                )}

                {freshShows.length > 0 && (
                  <MediaRow
                    title={t.newThisWeek}
                    onSeeAll={() => goTab("calendar")}
                    seeAllLabel={t.navCalendar}
                    itemClassName="w-[80vw] sm:w-[46vw] md:w-[34vw] lg:w-[26vw] xl:w-[22vw]"
                  >
                    {freshShows.map(renderEpisodeCard)}
                  </MediaRow>
                )}

                {upNextShows.length > 0 && (
                  <MediaRow
                    title={t.upNext}
                    onSeeAll={() => goTab("calendar")}
                    seeAllLabel={t.navCalendar}
                    itemClassName="w-[80vw] sm:w-[46vw] md:w-[34vw] lg:w-[26vw] xl:w-[22vw]"
                  >
                    {upNextShows.map(renderEpisodeCard)}
                  </MediaRow>
                )}

                {loadingHome && trending.length === 0 ? (
                  <div className="py-16 text-center">
                    <Loader2 className="mx-auto h-7 w-7 animate-spin text-accent" />
                  </div>
                ) : (
                  <>
                    {trending.length > 0 && (
                      <MediaRow title="Bu hafta İlk 10" itemClassName="w-auto">
                        {trending.slice(0, 10).map((item, n) => (
                          <RankedCard
                            key={`top:${item.type}:${item.id}`}
                            item={item}
                            rank={n + 1}
                            onSelect={openMedia}
                          />
                        ))}
                      </MediaRow>
                    )}

                    {trending.length > 10 && (
                      <MediaRow title={t.trendingWeek} onSeeAll={() => goTab("discover")}>
                        {trending.slice(10).map((item) => (
                          <MediaCard
                            key={`${item.type}:${item.id}`}
                            item={item}
                            variant="landscape"
                            onSelect={openMedia}
                          />
                        ))}
                      </MediaRow>
                    )}

                    {forYou.length > 0 && (
                      <MediaRow title={t.forYou}>
                        {forYou.map(({ item, reason }) => (
                          <MediaCard
                            key={`rec:${item.type}:${item.id}`}
                            item={item}
                            subtitle={reason}
                            variant="landscape"
                            onSelect={openMedia}
                          />
                        ))}
                      </MediaRow>
                    )}

                    {popularTv.length > 0 && (
                      <MediaRow
                        title="Popüler diziler"
                        onSeeAll={() => {
                          setDiscovery((prev) => ({ ...prev, tur: "tv", kategori: undefined, sayfa: 1 }));
                          goTab("discover");
                        }}
                      >
                        {popularTv.map((item) => (
                          <MediaCard
                            key={`ptv:${item.id}`}
                            item={item}
                            variant="landscape"
                            onSelect={openMedia}
                          />
                        ))}
                      </MediaRow>
                    )}

                    {popularMovies.length > 0 && (
                      <MediaRow
                        title="Popüler filmler"
                        onSeeAll={() => {
                          setDiscovery((prev) => ({ ...prev, tur: "movie", kategori: undefined, sayfa: 1 }));
                          goTab("discover");
                        }}
                        itemClassName="w-[30vw] sm:w-[22vw] md:w-[16vw] xl:w-[13.5vw]"
                      >
                        {popularMovies.map((item) => (
                          <MediaCard
                            key={`pmv:${item.id}`}
                            item={item}
                            onSelect={openMedia}
                          />
                        ))}
                      </MediaRow>
                    )}

                    {scraperPopular.length > 0 && (
                      <MediaRow
                        title={t.localPopular}
                        itemClassName="w-[30vw] sm:w-[22vw] md:w-[16vw] xl:w-[13.5vw]"
                      >
                        {scraperPopular.map((item) => (
                          <button
                            key={`${item.providerId}:${item.url}`}
                            type="button"
                            onClick={() =>
                              setPlayReq({
                                title: item.title,
                                originalTitle: item.originalTitle ?? undefined,
                                mediaType: item.mediaType === "series" ? "tv" : "movie",
                                scraperItem: item,
                              })
                            }
                            className="group flex w-full flex-col text-left"
                          >
                            <div className="relative aspect-[2/3] overflow-hidden rounded-md bg-surface-2 shadow-lg transition duration-300 group-hover:scale-[1.04]">
                              {item.poster && (
                                <img
                                  src={item.poster}
                                  alt={item.title}
                                  loading="lazy"
                                  className="h-full w-full object-cover"
                                />
                              )}
                              <span className="absolute left-2 top-2 rounded-sm bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-fg">
                                {item.providerName}
                              </span>
                            </div>
                            <p className="mt-2 line-clamp-1 text-sm font-medium text-fg/90 group-hover:text-fg">
                              {item.title}
                            </p>
                            <p className="text-xs text-muted">{item.year || "—"}</p>
                          </button>
                        ))}
                      </MediaRow>
                    )}

                    {trending.length === 0 && scraperPopular.length === 0 && (
                      <div className="px-gutter py-16">
                        <h2 className="max-w-3xl text-5xl font-black leading-[0.95] tracking-tight text-fg">
                          mozkantracker Desktop’a <span className="text-accent">hoş geldin.</span>
                        </h2>
                        <p className="mt-4 max-w-xl text-lg text-fg/80">
                          Başlamak için Ayarlar’dan ücretsiz TMDB Read Token’ını gir; hem Türkiye’deki
                          platformları ve yayın takvimini gör, hem de yerel kaynaklardan reklamsız
                          HLS oynatıcıyla izle.
                        </p>
                        <button
                          type="button"
                          onClick={() => setSettingsOpen(true)}
                          className="mt-8 rounded bg-accent px-7 py-3 text-lg font-bold text-accent-ink transition hover:bg-[#f6121d]"
                        >
                          TMDB Anahtarını Ayarla
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
  );

  const classicHome = (
            <div className="mx-auto max-w-6xl space-y-10 px-6 py-6">
              {trending.length > 0 && (
                <ClassicHeroBanner items={trending} onSelect={openMedia} onPlay={quickPlayCard} />
              )}

              {upNextShows.length > 0 && (
                <section>
                  <h2 className="font-display text-3xl text-fg">{t.upNext}</h2>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {upNextShows.map(({ show, next, resumeAt }) => (
                      <div
                        key={`next:${show.id}`}
                        className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-2.5 transition hover:border-accent/50"
                      >
                        <button
                          type="button"
                          onClick={() => openMedia(cardFromTracked(show))}
                          className="flex min-w-0 flex-1 items-center gap-3 text-left"
                        >
                          {show.poster ? (
                            <img
                              src={show.poster}
                              alt={show.title}
                              className="h-16 w-11 shrink-0 rounded-lg object-cover"
                            />
                          ) : (
                            <div className="h-16 w-11 shrink-0 rounded-lg bg-surface-2" />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-fg">{show.title}</p>
                            <p className="mt-0.5 font-mono text-xs font-semibold text-accent">
                              S{next.season}E{next.episode}
                            </p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPlayReq({
                              title: show.title,
                              originalTitle: show.originalTitle,
                              tmdbId: show.id,
                              mediaType: "tv",
                              season: next.season,
                              episode: next.episode,
                              resumeAt,
                              poster: show.poster,
                              runtime: show.runtime,
                            })
                          }
                          className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-accent px-3 py-2 text-xs font-semibold text-accent-ink hover:brightness-110"
                          title={`S${next.season}E${next.episode} Oynat`}
                        >
                          <Play className="h-3.5 w-3.5 fill-current" /> İzle
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {continueWatching.length > 0 && (
                <section>
                  <h2 className="font-display text-3xl text-fg">{t.continueWatching}</h2>
                  <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-6">
                    {continueWatching.map((item) => {
                      const k = itemKey(item.type, item.id);
                      const prog = tracker.progress[k];
                      const ratio =
                        prog && prog.duration > 0 ? prog.position / prog.duration : undefined;
                      const sub =
                        item.type === "tv" && prog?.season
                          ? `S${prog.season}E${prog.episode}`
                          : item.year;
                      return (
                        <MediaCard
                          key={k}
                          item={item}
                          subtitle={sub}
                          progressRatio={ratio}
                          onSelect={openMedia}
                          onQuickPlay={quickPlayCard}
                        />
                      );
                    })}
                  </div>
                </section>
              )}

              {loadingHome ? (
                <div className="py-16 text-center">
                  <Loader2 className="mx-auto h-7 w-7 animate-spin text-accent" />
                </div>
              ) : (
                <>
                  {trending.length > 0 && (
                    <section>
                      <h2 className="font-display text-3xl text-fg">{t.trendingWeek}</h2>
                      <div className={`mt-4 ${gridClass}`}>
                        {trending.map((item) => (
                          <MediaCard
                            key={`${item.type}:${item.id}`}
                            item={item}
                            onSelect={openMedia}
                          />
                        ))}
                      </div>
                    </section>
                  )}

                  {forYou.length > 0 && (
                    <section>
                      <h2 className="font-display text-3xl text-fg">{t.forYou}</h2>
                      <div className={`mt-4 ${gridClass}`}>
                        {forYou.map(({ item, reason }) => (
                          <MediaCard
                            key={`rec:${item.type}:${item.id}`}
                            item={item}
                            subtitle={reason}
                            onSelect={openMedia}
                          />
                        ))}
                      </div>
                    </section>
                  )}

                  {scraperPopular.length > 0 && (
                    <section>
                      <h2 className="font-display text-3xl text-fg">
                        {t.localPopular}
                      </h2>
                      <div className={`mt-4 ${gridClass}`}>
                        {scraperPopular.map((item) => (
                          <button
                            key={`${item.providerId}:${item.url}`}
                            type="button"
                            onClick={() =>
                              setPlayReq({
                                title: item.title,
                                originalTitle: item.originalTitle ?? undefined,
                                mediaType: item.mediaType === "series" ? "tv" : "movie",
                                scraperItem: item,
                              })
                            }
                            className="group flex flex-col text-left"
                          >
                            <div className="relative aspect-[2/3] overflow-hidden rounded-xl border border-line bg-surface">
                              {item.poster && (
                                <img
                                  src={item.poster}
                                  alt={item.title}
                                  loading="lazy"
                                  className="h-full w-full object-cover transition group-hover:scale-105"
                                />
                              )}
                              <span className="absolute right-2 top-2 rounded bg-black/75 px-1.5 py-0.5 text-[10px] text-accent">
                                {item.providerName}
                              </span>
                            </div>
                            <p className="mt-2 line-clamp-1 text-sm font-medium text-fg group-hover:text-accent">
                              {item.title}
                            </p>
                            <p className="text-xs text-muted">{item.year || "—"}</p>
                          </button>
                        ))}
                      </div>
                    </section>
                  )}

                  {trending.length === 0 && scraperPopular.length === 0 && (
                    <div className="rounded-2xl border border-line bg-surface p-8 text-center">
                      <h2 className="font-display text-3xl text-fg">
                        mozkantracker Desktop’a Hoş Geldin
                      </h2>
                      <p className="mx-auto mt-2 max-w-lg text-sm text-muted">
                        Başlamak için Ayarlar’dan ücretsiz TMDB Read Token’ını gir; hem Türkiye’deki
                        platformları ve yayın takvimini gör, hem de yerel kaynaklardan reklamsız
                        HLS oynatıcıyla izle.
                      </p>
                      <button
                        type="button"
                        onClick={() => setSettingsOpen(true)}
                        className="mt-5 rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink"
                      >
                        TMDB Anahtarını Ayarla
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
  );

  const mainArea = (
        <main key={profile.id} data-swipe-page className="flex-1 bg-bg">
          <Suspense
            fallback={
              <div className="flex min-h-[50vh] items-center justify-center">
                <Loader2 className="h-7 w-7 animate-spin text-accent" />
              </div>
            }
          >
          {selected ? (
            design === "classic" ? (
              <ClassicDetailView
                type={selected.type}
                id={selected.id}
                onBack={goBack}
                onSelectMedia={openMedia}
                onPlay={setPlayReq}
              />
            ) : (
              <DetailView
                type={selected.type}
                id={selected.id}
                onBack={goBack}
                onSelectMedia={openMedia}
                onPlay={setPlayReq}
              />
            )
          ) : searchResults !== null ? (
            <SearchResultsView
              query={searchQuery}
              searching={searching}
              tmdbResults={searchResults}
              scraperResults={scraperSearch}
              onSelectMedia={openMedia}
              onPlayScraper={setPlayReq}
            />
          ) : tab === "list" ? (
            <MyListView
              onSelectMedia={openMedia}
              onOpenRoulette={() => setRouletteOpen(true)}
            />
          ) : tab === "profile" ? (
            <ProfileView
              onSelectMedia={openMedia}
              onOpenList={() => goTab("list")}
              onDiscover={() => goTab("discover")}
              onOpenAccount={() => setSettingsOpen(true)}
            />
          ) : tab === "stats" ? (
            <StatsView onSelectMedia={openMedia} />
          ) : tab === "calendar" ? (
            <CalendarView onSelectMedia={openMedia} />
          ) : tab === "robot" ? (
            <RobotView onSelectMedia={openMedia} />
          ) : tab === "live" ? (
            <LiveTvView onPlay={setPlayReq} />
          ) : tab === "downloads" ? (
            <DownloadsView onPlay={setPlayReq} />
          ) : tab === "discover" ? (
            <DiscoverView
              tmdbReady={tmdbReady}
              onOpenSettings={() => setSettingsOpen(true)}
              key={tmdbTick}
              filters={discovery}
              onChange={setDiscovery}
              onSelectMedia={openMedia}
            />
          ) : (
            design === "classic" ? classicHome : cinemaHome
          )}
          </Suspense>
        </main>
  );

  const modals = (
      <Suspense fallback={null}>
        {playReq && (
          <HlsPlayerModal
            request={playReq}
            onClose={() => setPlayReq(null)}
            onSwitchRequest={(next) => setPlayReq(next)}
          />
        )}
        {settingsOpen && (
          <SettingsModal
            key={profile.id}
            onClose={() => setSettingsOpen(false)}
            onTmdbUpdated={() => setTmdbTick((n) => n + 1)}
            onOpenOnboarding={() => {
              setSettingsOpen(false);
              setOnboardingOpen(true);
            }}
            initialUpdate={availableUpdate}
            onUpdateFound={setAvailableUpdate}
          />
        )}
        {onboardingOpen && (
          <OnboardingModal
            onClose={() => setOnboardingOpen(false)}
            onConfigUpdated={() => setTmdbTick((n) => n + 1)}
          />
        )}
        {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}
        {paletteOpen && (
          <CommandPaletteModal
            onClose={() => setPaletteOpen(false)}
            onNavigate={(nextTab) => {
              clearHistory();
              setSearchResults(null);
              setTab(nextTab);
            }}
            onSelectMedia={(card) => {
              setSearchResults(null);
              openMedia(card);
            }}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenRoulette={() => setRouletteOpen(true)}
          />
        )}
        {rouletteOpen && (
          <RouletteModal
            onClose={() => setRouletteOpen(false)}
            onSelectMedia={openMedia}
            onPlay={setPlayReq}
          />
        )}
      </Suspense>
  );

  // Klasik tasarım: orijinal yan menü + üst arama çubuğu
  if (design === "classic") {
    return (
      <div className="flex min-h-screen bg-bg text-fg">
      <aside data-tauri-drag-region className="sticky top-0 flex h-screen w-56 shrink-0 flex-col border-r border-line bg-surface/60 p-4 ios:hidden">
        <button
          type="button"
          onClick={() => {
            clearHistory();
            setSearchResults(null);
            setTab("home");
          }}
          className="px-2 text-left font-display text-3xl leading-none tracking-tight"
        >
          mozkan<span className="text-accent">tracker</span>
          <span className="mt-1 block font-sans text-[10px] uppercase tracking-[0.2em] text-muted">
            Desktop
          </span>
        </button>

        <nav className="mt-7 flex-1 space-y-1">
          {[...navItems, profileItem].map(({ id, label, icon: Icon }) => {
            const active = !selected && searchResults === null && tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  clearHistory();
                  setSearchResults(null);
                  setTab(id);
                }}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? "bg-accent/15 text-accent"
                    : "text-muted hover:bg-surface-2 hover:text-fg"
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            );
          })}
        </nav>

        <div className="space-y-2 border-t border-line pt-4">
          {availableUpdate && (
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="flex w-full items-center gap-2 rounded-xl border border-accent/50 bg-accent/15 px-3 py-2 text-xs font-medium text-accent transition hover:bg-accent/25"
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{t.newVersion}: v{availableUpdate.version}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShortcutsOpen(true)}
            className="flex w-full items-center justify-between rounded-xl px-3 py-1.5 text-xs text-muted transition hover:bg-surface-2 hover:text-fg"
          >
            <span className="inline-flex items-center gap-2">
              <Keyboard className="h-3.5 w-3.5" /> {t.shortcuts}
            </span>
            <kbd className="rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[10px]">
              ?
            </kbd>
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="flex w-full items-center gap-2.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs text-fg transition hover:border-accent/50"
          >
            <span
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-black"
              style={{ backgroundColor: profile.color }}
            >
              {profile.name.slice(0, 1).toUpperCase()}
            </span>
            <span className="flex-1 truncate text-left">{profile.name}</span>
            <Settings className="h-3.5 w-3.5 text-muted" />
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header data-tauri-drag-region className="tauri-inset sticky top-0 z-20 flex items-center gap-4 border-b border-line bg-bg/85 px-6 py-3 backdrop-blur max-sm:flex-wrap max-sm:gap-2 max-sm:px-4">
          <ClassicSearchBar
            key={profile.id}
            value={searchQuery}
            onChange={setSearchQuery}
            onSubmitQuery={(q) => void runSearch(q)}
            onClear={() => {
              setSearchQuery("");
              setSearchResults(null);
              setScraperSearch([]);
            }}
            onSelectSuggestion={(card) => {
              setSearchResults(null);
              openMedia(card);
            }}
            inputRef={searchInputRef}
          />

          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="hidden items-center gap-1.5 rounded-xl border border-line bg-surface px-2.5 py-1.5 text-xs text-muted hover:border-accent/50 hover:text-fg sm:inline-flex"
            title="Komut Paleti"
          >
            <span>Komut</span>
            <kbd className="rounded border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] text-fg/80">
              Ctrl+K
            </kbd>
          </button>

          {!tmdbReady && (
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="rounded-xl border border-accent/40 bg-accent/10 px-3 py-1.5 text-xs font-medium text-accent hover:bg-accent/20"
            >
              TMDB Anahtarı Ekle
            </button>
          )}

          <WindowControls className="-my-3 ml-auto" />
        </header>

        {mainArea}
        </div>
        {iosTabBar}
        {modals}
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-bg text-fg">
      <div className="flex min-w-0 flex-1 flex-col">
        <header
          data-tauri-drag-region
          className={`tauri-inset sticky top-0 z-30 flex h-16 items-center gap-6 px-gutter transition-colors duration-500 max-sm:h-auto max-sm:flex-wrap max-sm:gap-x-2.5 max-sm:gap-y-2 max-sm:py-2 lg:gap-8 ${
            headerSolid || !onHome
              ? "bg-bg shadow-[0_1px_0_rgba(255,255,255,0.04)]"
              : "bg-gradient-to-b from-black/80 via-black/40 to-transparent"
          }`}
        >
          <button
            type="button"
            onClick={() => goTab("home")}
            className="shrink-0 text-2xl font-black uppercase leading-none tracking-tight text-accent max-sm:text-base ios:mr-auto"
          >
            mozkan<span className="font-semibold text-fg/90">tracker</span>
          </button>

          <nav aria-label="Ana menü" className="flex min-w-0 items-center text-sm max-sm:mr-auto ios:hidden">
            <ul className="hidden items-center gap-4 whitespace-nowrap min-[1440px]:flex 2xl:gap-5">
              {navItems.map(({ id, label }) => {
                const active = activeTab === id;
                return (
                  <li key={id}>
                    <button
                      type="button"
                      onClick={() => goTab(id)}
                      aria-current={active ? "page" : undefined}
                      className={
                        active
                          ? "font-semibold text-fg"
                          : "text-fg/75 transition-colors hover:text-fg/50"
                      }
                    >
                      {label}
                    </button>
                  </li>
                );
              })}
            </ul>

            <div className="relative min-w-0 min-[1440px]:hidden">
              <button
                type="button"
                onClick={() => setBrowseOpen((o) => !o)}
                aria-expanded={browseOpen}
                className="inline-flex min-w-0 items-center gap-1 font-semibold text-fg max-sm:max-w-[7.5rem]"
              >
                <span className="truncate">{activeLabel}</span>
                <ChevronDown className={`h-4 w-4 transition-transform ${browseOpen ? "rotate-180" : ""}`} />
              </button>
              {browseOpen && (
                <>
                  {/* Telefonda menü ekranın ortasında bir panel; arkası karartılır, dokununca kapanır */}
                  <button
                    type="button"
                    aria-label="Menüyü kapat"
                    onClick={() => setBrowseOpen(false)}
                    className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm sm:hidden"
                  />
                  <ul className="absolute left-0 top-full z-50 mt-4 w-56 border-t-2 border-fg bg-black/95 py-2 shadow-2xl max-sm:fixed max-sm:left-1/2 max-sm:top-1/2 max-sm:mt-0 max-sm:grid max-sm:w-[min(22rem,calc(100vw-2rem))] max-sm:-translate-x-1/2 max-sm:-translate-y-1/2 max-sm:grid-cols-2 max-sm:gap-2 max-sm:rounded-2xl max-sm:border max-sm:border-white/10 max-sm:bg-surface max-sm:p-3">
                    {navItems.map(({ id, label, icon: Icon }) => (
                      <li key={id}>
                        <button
                          type="button"
                          onClick={() => goTab(id)}
                          aria-current={activeTab === id ? "page" : undefined}
                          className={`flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-white/5 max-sm:flex-col max-sm:justify-center max-sm:gap-2 max-sm:rounded-xl max-sm:px-2 max-sm:py-4 max-sm:text-center max-sm:text-sm ${
                            activeTab === id
                              ? "font-semibold text-fg max-sm:bg-accent/20 max-sm:ring-1 max-sm:ring-accent/60"
                              : "text-fg/70 max-sm:bg-white/5"
                          }`}
                        >
                          <Icon className={`h-4 w-4 max-sm:h-6 max-sm:w-6 ${activeTab === id ? "max-sm:text-accent" : ""}`} />
                          {label}
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          </nav>

          <div className="ml-auto flex min-w-0 items-center gap-4 max-sm:contents">
            <SearchBar
              key={profile.id}
              value={searchQuery}
              onChange={setSearchQuery}
              onSubmitQuery={(q) => void runSearch(q)}
              onClear={() => {
                setSearchQuery("");
                setSearchResults(null);
                setScraperSearch([]);
              }}
              onSelectSuggestion={(card) => {
                setSearchResults(null);
                openMedia(card);
              }}
              inputRef={searchInputRef}
            />

            {!tmdbReady && (
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="rounded-sm bg-accent px-3 py-1.5 text-xs font-bold text-accent-ink hover:bg-[#f6121d]"
              >
                TMDB Anahtarı Ekle
              </button>
            )}

            <button
              type="button"
              onClick={() => goTab("downloads")}
              className={`transition hover:text-fg max-sm:hidden ${activeTab === "downloads" ? "text-fg" : "text-fg/85"}`}
              title={t.navDownloads}
              aria-label={t.navDownloads}
            >
              <Download className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="hidden text-fg/85 hover:text-fg 2xl:block"
              title="Komut Paleti (Ctrl+K)"
              aria-label="Komut Paleti"
            >
              <Sparkles className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              className="hidden text-fg/85 hover:text-fg 2xl:block"
              title={`${t.shortcuts} (?)`}
              aria-label={t.shortcuts}
            >
              <Keyboard className="h-5 w-5" />
            </button>

            <ProfileMenu onOpenAccount={() => setSettingsOpen(true)} onOpenProfile={() => goTab("profile")} />

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="relative text-fg/85 transition hover:text-fg"
              title={availableUpdate ? `Ayarlar · ${t.newVersion}: v${availableUpdate.version}` : "Ayarlar"}
              aria-label="Ayarlar"
            >
              <Settings className="h-5 w-5" />
              {availableUpdate && (
                <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-accent" />
              )}
            </button>
          </div>

          <WindowControls />
        </header>

        {mainArea}
      </div>
      {iosTabBar}
      {modals}
    </div>
  );
}
