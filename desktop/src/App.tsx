import { listen } from "@tauri-apps/api/event";
import {
  Bookmark,
  Calendar,
  Compass,
  Home,
  Keyboard,
  Loader2,
  Play,
  Radio,
  Settings,
  Sparkles,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarView } from "./components/CalendarView";
import { DetailView } from "./components/DetailView";
import { HeroBanner } from "./components/HeroBanner";
import { HlsPlayerModal, type PlayRequest } from "./components/HlsPlayerModal";
import { LiveTvView } from "./components/LiveTvView";
import { MediaCard } from "./components/MediaCard";
import { MyListView } from "./components/MyListView";
import { RobotView } from "./components/RobotView";
import { SearchBar } from "./components/SearchBar";
import { SettingsModal } from "./components/SettingsModal";
import { ShortcutsModal } from "./components/ShortcutsModal";
import { checkNewEpisodeNotifications } from "./lib/notifications";
import { useProfiles } from "./lib/profiles";
import {
  desktopApi,
  isTauriRuntime,
  type ScraperMediaItem,
} from "./lib/tauri-api";
import {
  TMDB_GENRES,
  TURKEY_PLATFORMS,
  hasTmdbKey,
  tmdbDiscover,
  tmdbSearch,
  tmdbTrending,
  type TmdbCard,
  type TmdbMediaType,
} from "./lib/tmdb";
import { itemKey, useTracker } from "./lib/tracker";

type NavTab = "home" | "discover" | "list" | "calendar" | "robot" | "live";

export function App() {
  const { active: profile } = useProfiles();
  const tracker = useTracker();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchSeqRef = useRef(0);

  const [tab, setTab] = useState<NavTab>("home");
  const [selected, setSelected] = useState<{ type: TmdbMediaType; id: number } | null>(null);
  const [playReq, setPlayReq] = useState<PlayRequest | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [tmdbTick, setTmdbTick] = useState(0);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<TmdbCard[] | null>(null);
  const [scraperSearch, setScraperSearch] = useState<ScraperMediaItem[]>([]);
  const [searching, setSearching] = useState(false);

  const [trending, setTrending] = useState<TmdbCard[]>([]);
  const [scraperPopular, setScraperPopular] = useState<ScraperMediaItem[]>([]);
  const [loadingHome, setLoadingHome] = useState(false);

  // Keşfet filtreleri + sayfalama
  const [discType, setDiscType] = useState<TmdbMediaType>("movie");
  const [discGenre, setDiscGenre] = useState<number | undefined>(undefined);
  const [discProvider, setDiscProvider] = useState<number | undefined>(undefined);
  const [discSort, setDiscSort] = useState("popularity.desc");
  const [discPage, setDiscPage] = useState(1);
  const [discItems, setDiscItems] = useState<TmdbCard[]>([]);
  const [loadingDisc, setLoadingDisc] = useState(false);
  const [loadingMoreDisc, setLoadingMoreDisc] = useState(false);

  const tmdbReady = hasTmdbKey();

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlisten: (() => void) | undefined;
    void listen<boolean>("panic", (evt) => {
      if (evt.payload) setPlayReq(null);
    }).then((fn) => {
      unlisten = fn;
    });
    return () => unlisten?.();
  }, []);

  const loadHome = useCallback(async () => {
    setLoadingHome(true);
    const tmdbTask = hasTmdbKey()
      ? tmdbTrending("all").then((items) => setTrending(items))
      : Promise.resolve().then(() => setTrending([]));
    const scraperTask = isTauriRuntime()
      ? desktopApi.popular(false).then((pop) => setScraperPopular(pop.slice(0, 24)))
      : Promise.resolve();

    await Promise.allSettled([tmdbTask, scraperTask]);
    setLoadingHome(false);
  }, []);

  useEffect(() => {
    void loadHome();
  }, [loadHome, tmdbTick]);

  // Takip edilen dizilerin bugün yayınlanan bölümleri için masaüstü bildirimi
  useEffect(() => {
    void checkNewEpisodeNotifications(Object.values(tracker.list));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tmdbTick]);

  // Global klavye kısayolları (/, ?, 1-6, Esc)
  useEffect(() => {
    const tabOrder: NavTab[] = ["home", "discover", "list", "calendar", "robot", "live"];
    const onKey = (e: KeyboardEvent) => {
      if (playReq) return;
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;

      if (e.key === "Escape") {
        if (shortcutsOpen) setShortcutsOpen(false);
        else if (settingsOpen) setSettingsOpen(false);
        else if (selected) setSelected(null);
        return;
      }

      if (inInput) return;

      if (e.key === "/") {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === "?") {
        e.preventDefault();
        setShortcutsOpen((o) => !o);
      } else if (e.key >= "1" && e.key <= "6") {
        const next = tabOrder[Number(e.key) - 1];
        if (next) {
          setSelected(null);
          setSearchResults(null);
          setTab(next);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [playReq, shortcutsOpen, settingsOpen, selected]);

  useEffect(() => {
    if (tab !== "discover" || !hasTmdbKey()) return;
    let alive = true;
    const resolvedSort =
      discSort === "newest"
        ? discType === "tv"
          ? "first_air_date.desc"
          : "primary_release_date.desc"
        : discSort;
    setLoadingDisc(true);
    setDiscPage(1);
    tmdbDiscover({
      type: discType,
      genreId: discGenre,
      providerId: discProvider,
      sortBy: resolvedSort,
      page: 1,
    })
      .then((res) => {
        if (alive) setDiscItems(res);
      })
      .finally(() => {
        if (alive) setLoadingDisc(false);
      });
    return () => {
      alive = false;
    };
  }, [tab, discType, discGenre, discProvider, discSort, tmdbTick]);

  const loadMoreDiscover = async () => {
    if (loadingMoreDisc || !hasTmdbKey()) return;
    const nextPage = discPage + 1;
    const resolvedSort =
      discSort === "newest"
        ? discType === "tv"
          ? "first_air_date.desc"
          : "primary_release_date.desc"
        : discSort;
    setLoadingMoreDisc(true);
    try {
      const more = await tmdbDiscover({
        type: discType,
        genreId: discGenre,
        providerId: discProvider,
        sortBy: resolvedSort,
        page: nextPage,
      });
      setDiscPage(nextPage);
      setDiscItems((prev) => {
        const seen = new Set(prev.map((x) => `${x.type}:${x.id}`));
        return [...prev, ...more.filter((x) => !seen.has(`${x.type}:${x.id}`))];
      });
    } finally {
      setLoadingMoreDisc(false);
    }
  };

  const runSearch = async (query: string) => {
    const q = query.trim();
    const seq = ++searchSeqRef.current;
    if (!q) {
      setSearchResults(null);
      setScraperSearch([]);
      setSearching(false);
      return;
    }
    setSelected(null);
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

  const openMedia = (card: TmdbCard) => {
    setSelected({ type: card.type, id: card.id });
  };

  const quickPlayCard = (card: TmdbCard) => {
    const prog = tracker.progress[itemKey(card.type, card.id)];
    setPlayReq({
      title: card.title,
      originalTitle: card.originalTitle,
      tmdbId: card.id,
      mediaType: card.type,
      season: card.type === "tv" ? (prog?.season ?? 1) : undefined,
      episode: card.type === "tv" ? (prog?.episode ?? 1) : undefined,
      poster: card.poster,
      resumeAt: prog?.position,
    });
  };

  const continueWatching = Object.values(tracker.list)
    .filter((i) => i.status === "watching")
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 6);

  const navItems: { id: NavTab; label: string; icon: typeof Home }[] = [
    { id: "home", label: "Ana Sayfa", icon: Home },
    { id: "discover", label: "Keşfet", icon: Compass },
    { id: "list", label: "Listem", icon: Bookmark },
    { id: "calendar", label: "Takvim", icon: Calendar },
    { id: "robot", label: "Öneri Robotu", icon: Sparkles },
    { id: "live", label: "Canlı TV", icon: Radio },
  ];

  return (
    <div className="flex min-h-screen bg-bg text-fg">
      <aside className="sticky top-0 flex h-screen w-56 shrink-0 flex-col border-r border-line bg-surface/60 p-4">
        <button
          type="button"
          onClick={() => {
            setSelected(null);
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
          {navItems.map(({ id, label, icon: Icon }) => {
            const active = !selected && searchResults === null && tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setSelected(null);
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
          <button
            type="button"
            onClick={() => setShortcutsOpen(true)}
            className="flex w-full items-center justify-between rounded-xl px-3 py-1.5 text-xs text-muted transition hover:bg-surface-2 hover:text-fg"
          >
            <span className="inline-flex items-center gap-2">
              <Keyboard className="h-3.5 w-3.5" /> Kısayollar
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
        <header className="sticky top-0 z-20 flex items-center gap-4 border-b border-line bg-bg/85 px-6 py-3 backdrop-blur">
          <SearchBar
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
              className="rounded-xl border border-accent/40 bg-accent/10 px-3 py-1.5 text-xs font-medium text-accent hover:bg-accent/20"
            >
              TMDB Anahtarı Ekle
            </button>
          )}
        </header>

        <main className="flex-1">
          {selected ? (
            <DetailView
              type={selected.type}
              id={selected.id}
              onBack={() => setSelected(null)}
              onSelectMedia={openMedia}
              onPlay={setPlayReq}
            />
          ) : searchResults !== null ? (
            <div className="mx-auto max-w-6xl px-6 py-6">
              <h1 className="font-display text-3xl text-fg">
                “{searchQuery}” Arama Sonuçları
              </h1>

              {searching ? (
                <div className="py-16 text-center">
                  <Loader2 className="mx-auto h-7 w-7 animate-spin text-accent" />
                </div>
              ) : (
                <>
                  {searchResults.length > 0 && (
                    <section className="mt-6">
                      <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
                        TMDB Katalogu
                      </h2>
                      <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4 md:grid-cols-6">
                        {searchResults.map((item) => (
                          <MediaCard
                            key={`${item.type}:${item.id}`}
                            item={item}
                            onSelect={openMedia}
                          />
                        ))}
                      </div>
                    </section>
                  )}

                  {scraperSearch.length > 0 && (
                    <section className="mt-10">
                      <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
                        Doğrudan İzlenebilir Yerel Kaynaklar ({scraperSearch.length})
                      </h2>
                      <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4 md:grid-cols-6">
                        {scraperSearch.map((item) => (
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
                                  className="h-full w-full object-cover transition group-hover:scale-105"
                                />
                              )}
                              <span className="absolute right-2 top-2 rounded bg-black/75 px-1.5 py-0.5 text-[10px] text-accent">
                                {item.providerName}
                              </span>
                              <span className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition group-hover:opacity-100">
                                <Play className="h-9 w-9 fill-accent text-accent" />
                              </span>
                            </div>
                            <p className="mt-2 line-clamp-1 text-sm font-medium text-fg group-hover:text-accent">
                              {item.title}
                            </p>
                            <p className="text-xs text-muted">{item.year || "Yerel Kaynak"}</p>
                          </button>
                        ))}
                      </div>
                    </section>
                  )}

                  {searchResults.length === 0 && scraperSearch.length === 0 && (
                    <p className="mt-10 text-sm text-muted">Sonuç bulunamadı.</p>
                  )}
                </>
              )}
            </div>
          ) : tab === "list" ? (
            <MyListView onSelectMedia={openMedia} />
          ) : tab === "calendar" ? (
            <CalendarView onSelectMedia={openMedia} />
          ) : tab === "robot" ? (
            <RobotView onSelectMedia={openMedia} />
          ) : tab === "live" ? (
            <LiveTvView onPlay={setPlayReq} />
          ) : tab === "discover" ? (
            <div className="mx-auto max-w-6xl px-6 py-6">
              <h1 className="font-display text-4xl text-fg">Keşfet</h1>
              {!tmdbReady ? (
                <div className="mt-6 rounded-2xl border border-line bg-surface p-6 text-sm text-muted">
                  Keşfet ve Türkiye platform filtreleri için{" "}
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    className="text-accent underline"
                  >
                    Ayarlar’dan TMDB anahtarınızı
                  </button>{" "}
                  ekleyin.
                </div>
              ) : (
                <>
                  <div className="mt-4 flex flex-wrap items-center gap-2.5">
                    <div className="flex rounded-xl border border-line bg-surface p-1">
                      {(["movie", "tv"] as TmdbMediaType[]).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setDiscType(t)}
                          className={`rounded-lg px-3 py-1 text-xs font-medium ${
                            discType === t
                              ? "bg-accent text-accent-ink"
                              : "text-muted hover:text-fg"
                          }`}
                        >
                          {t === "movie" ? "Filmler" : "Diziler"}
                        </button>
                      ))}
                    </div>

                    <select
                      value={discProvider ?? ""}
                      onChange={(e) =>
                        setDiscProvider(e.target.value ? Number(e.target.value) : undefined)
                      }
                      className="rounded-xl border border-line bg-surface px-3 py-2 text-xs text-fg"
                    >
                      <option value="">Tüm Platformlar (TR)</option>
                      {TURKEY_PLATFORMS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>

                    <select
                      value={discGenre ?? ""}
                      onChange={(e) =>
                        setDiscGenre(e.target.value ? Number(e.target.value) : undefined)
                      }
                      className="rounded-xl border border-line bg-surface px-3 py-2 text-xs text-fg"
                    >
                      <option value="">Tüm Türler</option>
                      {TMDB_GENRES.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>

                    <select
                      value={discSort}
                      onChange={(e) => setDiscSort(e.target.value)}
                      className="rounded-xl border border-line bg-surface px-3 py-2 text-xs text-fg"
                    >
                      <option value="popularity.desc">En Popüler</option>
                      <option value="vote_average.desc">En Yüksek Puanlı</option>
                      <option value="newest">En Yeni</option>
                    </select>
                  </div>

                  {loadingDisc ? (
                    <div className="py-16 text-center">
                      <Loader2 className="mx-auto h-7 w-7 animate-spin text-accent" />
                    </div>
                  ) : (
                    <>
                      <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4 md:grid-cols-6">
                        {discItems.map((item) => (
                          <MediaCard
                            key={`${item.type}:${item.id}`}
                            item={item}
                            onSelect={openMedia}
                          />
                        ))}
                      </div>
                      {discItems.length > 0 && (
                        <div className="mt-8 flex justify-center">
                          <button
                            type="button"
                            onClick={() => void loadMoreDiscover()}
                            disabled={loadingMoreDisc}
                            className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-6 py-2.5 text-xs font-medium text-fg transition hover:border-accent disabled:opacity-60"
                          >
                            {loadingMoreDisc && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                            Daha Fazla Yükle (Sayfa {discPage + 1})
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className="mx-auto max-w-6xl space-y-10 px-6 py-6">
              {trending.length > 0 && (
                <HeroBanner items={trending} onSelect={openMedia} onPlay={quickPlayCard} />
              )}

              {continueWatching.length > 0 && (
                <section>
                  <h2 className="font-display text-3xl text-fg">Kaldığın Yerden Devam Et</h2>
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
                      <h2 className="font-display text-3xl text-fg">Haftanın Trendleri</h2>
                      <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4 md:grid-cols-6">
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

                  {scraperPopular.length > 0 && (
                    <section>
                      <h2 className="font-display text-3xl text-fg">
                        Yerel Kaynaklardan Popülerler (Reklamsız)
                      </h2>
                      <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4 md:grid-cols-6">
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
                        platformları ve yayın takvimini gör, hem de 18 yerel kaynaktan reklamsız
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
          )}
        </main>
      </div>

      {playReq && (
        <HlsPlayerModal
          request={playReq}
          onClose={() => setPlayReq(null)}
          onSwitchRequest={(next) => setPlayReq(next)}
        />
      )}
      {settingsOpen && (
        <SettingsModal
          onClose={() => setSettingsOpen(false)}
          onTmdbUpdated={() => setTmdbTick((n) => n + 1)}
        />
      )}
      {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}
    </div>
  );
}
