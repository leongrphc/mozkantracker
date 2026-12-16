import {
  Heart,
  Loader2,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Trash2,
  Tv,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useT } from "@/lib/i18n";
import {
  desktopApi,
  isTauriRuntime,
  type IptvList,
  type IptvSourceInput,
  type LiveChannel,
  type Programme,
} from "@/lib/tauri-api";
import type { PlayRequest } from "./HlsPlayerModal";

interface SavedIptvSource {
  id: string;
  name: string;
  input: IptvSourceInput;
}

const IPTV_SOURCES_KEY = "mozkantracker.desktop.iptv_sources";
const LIVE_FAVS_KEY = "mozkantracker.desktop.live_favs";
const PAGE_SIZE = 80;

function readSources(): SavedIptvSource[] {
  try {
    const raw = localStorage.getItem(IPTV_SOURCES_KEY);
    return raw ? (JSON.parse(raw) as SavedIptvSource[]) : [];
  } catch {
    return [];
  }
}

function readFavs(): string[] {
  try {
    const raw = localStorage.getItem(LIVE_FAVS_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

interface LiveTvViewProps {
  onPlay: (req: PlayRequest) => void;
}

export function LiveTvView({ onPlay }: LiveTvViewProps) {
  const t = useT();
  const [savedSources, setSavedSources] = useState<SavedIptvSource[]>(readSources);
  const [activeSourceId, setActiveSourceId] = useState<string>("public");
  const [channels, setChannels] = useState<LiveChannel[]>([]);
  const [account, setAccount] = useState<IptvList["account"]>(null);
  const [epgUrl, setEpgUrl] = useState<string>("");
  const [epg, setEpg] = useState<Record<string, Programme[]>>({});
  const [favs, setFavs] = useState<string[]>(readFavs);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("Tümü");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const epgFetchedIdsRef = useRef<Set<string>>(new Set());
  const epgForceRef = useRef(false);
  const sentinelRef = useRef<HTMLDivElement>(null);

  // IPTV ekleme formu
  const [addOpen, setAddOpen] = useState(false);
  const [kind, setKind] = useState<"m3u" | "m3u_text" | "xtream">("m3u");
  const [srcName, setSrcName] = useState("");
  const [m3uUrl, setM3uUrl] = useState("");
  const [m3uText, setM3uText] = useState("");
  const [xtServer, setXtServer] = useState("");
  const [xtUser, setXtUser] = useState("");
  const [xtPass, setXtPass] = useState("");

  const loadChannels = async (sourceId: string, force = false) => {
    if (!isTauriRuntime()) return;
    setLoading(true);
    setError(null);
    setAccount(null);
    setEpgUrl("");
    setEpg({});
    epgFetchedIdsRef.current = new Set();
    epgForceRef.current = force;
    setGroup("Tümü");
    setVisibleCount(PAGE_SIZE);
    try {
      if (sourceId === "public") {
        const list = await desktopApi.liveChannels(force);
        setChannels(list);
      } else {
        const found = savedSources.find((s) => s.id === sourceId);
        if (!found) return;
        const res = await desktopApi.iptvLoad(found.input, force);
        setChannels(res.channels);
        setAccount(res.account);
        setEpgUrl(res.epgUrl);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Kanallar yüklenemedi.");
      setChannels([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadChannels(activeSourceId, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSourceId]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [group, query, activeSourceId]);

  const toggleFav = (id: string) => {
    setFavs((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [id, ...prev];
      localStorage.setItem(LIVE_FAVS_KEY, JSON.stringify(next));
      return next;
    });
  };

  const handleAddSource = (e: React.FormEvent) => {
    e.preventDefault();
    const input: IptvSourceInput =
      kind === "m3u"
        ? { kind: "m3u", url: m3uUrl.trim() }
        : kind === "m3u_text"
          ? { kind: "m3u", text: m3uText.trim() }
          : {
              kind: "xtream",
              server: xtServer.trim(),
              username: xtUser.trim(),
              password: xtPass.trim(),
            };
    const item: SavedIptvSource = {
      id: `iptv_${Date.now().toString(36)}`,
      name: srcName.trim() || (kind === "xtream" ? "Xtream Listem" : "M3U Listem"),
      input,
    };
    const next = [...savedSources, item];
    setSavedSources(next);
    localStorage.setItem(IPTV_SOURCES_KEY, JSON.stringify(next));
    setAddOpen(false);
    setSrcName("");
    setM3uUrl("");
    setM3uText("");
    setXtServer("");
    setXtUser("");
    setXtPass("");
    setActiveSourceId(item.id);
  };

  const removeSource = (id: string) => {
    const next = savedSources.filter((s) => s.id !== id);
    setSavedSources(next);
    localStorage.setItem(IPTV_SOURCES_KEY, JSON.stringify(next));
    if (activeSourceId === id) setActiveSourceId("public");
  };

  const groupCounts = useMemo(() => {
    const counts = new Map<string, number>();
    counts.set("Tümü", channels.length);
    let favCount = 0;
    const favSet = new Set(favs);
    for (const c of channels) {
      if (favSet.has(c.id)) favCount += 1;
      if (c.group) counts.set(c.group, (counts.get(c.group) ?? 0) + 1);
    }
    counts.set("Favoriler", favCount);
    return counts;
  }, [channels, favs]);

  const groups = useMemo(() => {
    const ordered = ["Tümü", "Favoriler"];
    for (const key of groupCounts.keys()) {
      if (key !== "Tümü" && key !== "Favoriler") ordered.push(key);
    }
    return ordered;
  }, [groupCounts]);

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("tr-TR");
    const favSet = new Set(favs);
    return channels.filter((c) => {
      if (group === "Favoriler" && !favSet.has(c.id)) return false;
      if (group !== "Tümü" && group !== "Favoriler" && c.group !== group) return false;
      return !q || c.name.toLocaleLowerCase("tr-TR").includes(q);
    });
  }, [channels, group, query, favs]);

  const visibleChannels = useMemo(
    () => filtered.slice(0, visibleCount),
    [filtered, visibleCount],
  );

  // Görünür kanallar için EPG'yi talep üzerine çek
  useEffect(() => {
    if (!epgUrl || visibleChannels.length === 0 || !isTauriRuntime()) return;
    const pending = visibleChannels.filter((c) => !epgFetchedIdsRef.current.has(c.id));
    if (pending.length === 0) return;

    let alive = true;
    const timer = window.setTimeout(() => {
      const batch = pending.slice(0, PAGE_SIZE);
      for (const c of batch) epgFetchedIdsRef.current.add(c.id);
      const queries = batch.map((c) => ({
        id: c.id,
        tvgId: c.tvgId,
        names: [c.tvgName, c.name].filter(Boolean),
      }));
      const force = epgForceRef.current;
      epgForceRef.current = false;
      void desktopApi
        .iptvEpg(epgUrl, queries, force)
        .then((res) => {
          if (alive && res) {
            setEpg((prev) => ({ ...prev, ...res }));
          }
        })
        .catch(() => {});
    }, 250);

    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [epgUrl, visibleChannels]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || visibleCount >= filtered.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisibleCount((n) => Math.min(filtered.length, n + PAGE_SIZE));
        }
      },
      { rootMargin: "240px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visibleCount, filtered.length]);

  return (
    <div className="px-gutter py-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <Radio className="h-6 w-6 text-accent" />
          <h1 className="font-display text-4xl text-fg">{t.liveTitle}</h1>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3.5 py-2 text-xs font-semibold text-accent-ink"
          >
            <Plus className="h-3.5 w-3.5" /> IPTV Ekle (M3U / Xtream)
          </button>
          <button
            type="button"
            onClick={() => void loadChannels(activeSourceId, true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-3 py-2 text-xs text-muted hover:text-fg"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Yenile
          </button>
        </div>
      </div>

      {/* Kaynak sekmeleri */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveSourceId("public")}
          className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
            activeSourceId === "public"
              ? "bg-accent text-accent-ink"
              : "border border-line bg-surface text-muted hover:text-fg"
          }`}
        >
          Genel Kanallar
        </button>
        {savedSources.map((s) => (
          <div key={s.id} className="inline-flex items-center">
            <button
              type="button"
              onClick={() => setActiveSourceId(s.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                activeSourceId === s.id
                  ? "bg-accent text-accent-ink"
                  : "border border-line bg-surface text-muted hover:text-fg"
              }`}
            >
              {s.name}
            </button>
            <button
              type="button"
              onClick={() => removeSource(s.id)}
              className="ml-1 text-muted hover:text-danger"
              title="Listeyi sil"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>

      {account && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-md border border-line bg-surface px-4 py-2.5 text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-fg">
            Durum:
            <span className="rounded bg-good/20 px-2 py-0.5 text-[11px] font-semibold text-good">
              {account.status || "Aktif"}
            </span>
          </span>
          {account.expiresAt ? (
            <span className="text-muted">
              Bitiş:{" "}
              <strong className="text-fg">
                {new Date(account.expiresAt * 1000).toLocaleDateString("tr-TR")}
              </strong>
            </span>
          ) : null}
          {account.maxConnections !== null && (
            <span className="text-muted">
              Bağlantı:{" "}
              <strong className="text-fg">
                {account.activeConnections ?? 0} / {account.maxConnections}
              </strong>
            </span>
          )}
          <span className="ml-auto text-muted">{channels.length.toLocaleString("tr-TR")} kanal</span>
        </div>
      )}

      {!isTauriRuntime() ? (
        <div className="mt-10 rounded-md border border-dashed border-line p-10 text-center text-sm text-muted">
          Canlı TV ve IPTV akışları yerel Rust proxy’si üzerinden çalışır. Tauri masaüstü
          uygulamasını <code className="rounded bg-surface-2 px-1.5 py-0.5 text-fg">npm run tauri:dev</code>{" "}
          ile başlatın.
        </div>
      ) : (
        <>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Kanal ara…"
                className="w-full rounded-md border border-line bg-surface py-2 pl-9 pr-3 text-sm text-fg placeholder:text-muted focus:border-accent focus:outline-none"
              />
            </div>

            {groups.length > 10 && (
              <select
                value={group}
                onChange={(e) => setGroup(e.target.value)}
                className="max-w-[240px] rounded-md border border-line bg-surface px-3 py-2 text-xs text-fg focus:border-accent focus:outline-none"
              >
                {groups.map((g) => (
                  <option key={g} value={g}>
                    {g} ({groupCounts.get(g) ?? 0})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
            {groups.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGroup(g)}
                className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  group === g
                    ? "bg-accent text-accent-ink"
                    : "border border-line bg-surface text-muted hover:text-fg"
                }`}
              >
                {g} ({groupCounts.get(g) ?? 0})
              </button>
            ))}
          </div>

          {error && <p className="mt-4 text-xs text-danger">{error}</p>}

          {loading ? (
            <div className="py-16 text-center text-muted">
              <Loader2 className="mx-auto h-7 w-7 animate-spin text-accent" />
            </div>
          ) : (
            <>
              <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                {visibleChannels.map((ch) => {
                  const isFav = favs.includes(ch.id);
                  const nowProg = epg[ch.id]?.[0];
                  return (
                    <div
                      key={ch.id}
                      className="group relative flex items-center gap-3 rounded-md border border-line bg-surface p-3 transition hover:border-accent/60"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onPlay({
                            title: ch.name,
                            directUrl: ch.url,
                            directLabel: ch.group || "Canlı TV",
                          })
                        }
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface-2">
                          {ch.logo ? (
                            <img src={ch.logo} alt={ch.name} loading="lazy" className="h-9 w-9 object-contain" />
                          ) : (
                            <Tv className="h-5 w-5 text-muted" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-fg group-hover:text-accent">
                            {ch.name}
                          </p>
                          <p className="truncate text-[11px] text-muted">
                            {nowProg ? `Şu an: ${nowProg.title}` : ch.group || "Genel"}
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleFav(ch.id)}
                        className={`p-1.5 ${isFav ? "text-danger" : "text-muted/60 hover:text-fg"}`}
                        title="Favorilere ekle/çıkar"
                      >
                        <Heart className={`h-4 w-4 ${isFav ? "fill-current" : ""}`} />
                      </button>
                    </div>
                  );
                })}
              </div>

              {visibleCount < filtered.length && (
                <div ref={sentinelRef} className="mt-6 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((n) => Math.min(filtered.length, n + PAGE_SIZE))}
                    className="rounded-md border border-line bg-surface px-5 py-2 text-xs font-medium text-fg hover:border-accent"
                  >
                    Daha Fazla Göster ({visibleChannels.length} / {filtered.length})
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}

      {addOpen && (
        <div data-sheet className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div data-sheet-panel className="w-full max-w-md rounded-md border border-line bg-bg p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl text-fg">IPTV Listesi Ekle</h3>
              <button
                data-sheet-close
                type="button"
                onClick={() => setAddOpen(false)}
                className="rounded-lg p-1 text-muted hover:text-fg"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-1 rounded-md border border-line bg-surface p-1">
              {(
                [
                  ["m3u", "M3U URL"],
                  ["m3u_text", "M3U Metin"],
                  ["xtream", "Xtream"],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setKind(k)}
                  className={`rounded-lg py-1.5 text-xs font-medium ${
                    kind === k ? "bg-accent text-accent-ink" : "text-muted hover:text-fg"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <form onSubmit={handleAddSource} className="mt-4 space-y-3">
              <input
                value={srcName}
                onChange={(e) => setSrcName(e.target.value)}
                placeholder="Liste adı (örn. Ev IPTV)"
                className="w-full rounded-md border border-line bg-surface px-3 py-2 text-xs text-fg focus:border-accent focus:outline-none"
              />
              {kind === "m3u" ? (
                <input
                  required
                  value={m3uUrl}
                  onChange={(e) => setM3uUrl(e.target.value)}
                  placeholder="https://.../playlist.m3u8"
                  className="w-full rounded-md border border-line bg-surface px-3 py-2 text-xs text-fg focus:border-accent focus:outline-none"
                />
              ) : kind === "m3u_text" ? (
                <textarea
                  required
                  rows={5}
                  value={m3uText}
                  onChange={(e) => setM3uText(e.target.value)}
                  placeholder="#EXTM3U&#10;#EXTINF:-1,Kanal Adı&#10;https://..."
                  className="w-full rounded-md border border-line bg-surface px-3 py-2 font-mono text-[11px] text-fg focus:border-accent focus:outline-none"
                />
              ) : (
                <>
                  <input
                    required
                    value={xtServer}
                    onChange={(e) => setXtServer(e.target.value)}
                    placeholder="Sunucu URL (http://host:port)"
                    className="w-full rounded-md border border-line bg-surface px-3 py-2 text-xs text-fg focus:border-accent focus:outline-none"
                  />
                  <input
                    required
                    value={xtUser}
                    onChange={(e) => setXtUser(e.target.value)}
                    placeholder="Kullanıcı adı"
                    className="w-full rounded-md border border-line bg-surface px-3 py-2 text-xs text-fg focus:border-accent focus:outline-none"
                  />
                  <input
                    required
                    type="password"
                    value={xtPass}
                    onChange={(e) => setXtPass(e.target.value)}
                    placeholder="Şifre"
                    className="w-full rounded-md border border-line bg-surface px-3 py-2 text-xs text-fg focus:border-accent focus:outline-none"
                  />
                </>
              )}
              <button
                type="submit"
                className="w-full rounded-md bg-accent py-2.5 text-xs font-semibold text-accent-ink"
              >
                Kaydet ve Yükle
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
