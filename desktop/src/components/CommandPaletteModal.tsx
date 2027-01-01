import {
  BarChart3,
  Bookmark,
  Calendar,
  Compass,
  Dices,
  Download,
  EyeOff,
  Home,
  Loader2,
  Radio,
  Search,
  Settings,
  Sparkles,
  UserRound,
  User,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { getSpoilerGuard, setSpoilerGuard } from "@/lib/player-prefs";
import { switchProfile, useProfiles } from "@/lib/profiles";
import { cardFromTracked } from "@/lib/stats";
import { hasTmdbKey, tmdbSearch, type TmdbCard } from "@/lib/tmdb";
import { itemKey, resetTrackerCache, useTracker } from "@/lib/tracker";

export type CommandNavTab =
  | "profile"
  | "home"
  | "discover"
  | "list"
  | "stats"
  | "calendar"
  | "robot"
  | "live"
  | "downloads";

interface CommandItem {
  id: string;
  section: string;
  label: string;
  hint?: string;
  poster?: string | null;
  icon?: typeof Home;
  run: () => void;
}

interface CommandPaletteModalProps {
  onClose: () => void;
  onNavigate: (tab: CommandNavTab) => void;
  onSelectMedia: (card: TmdbCard) => void;
  onOpenSettings: () => void;
  onOpenRoulette?: () => void;
}

export function CommandPaletteModal({
  onClose,
  onNavigate,
  onSelectMedia,
  onOpenSettings,
  onOpenRoulette,
}: CommandPaletteModalProps) {
  const tracker = useTracker();
  const { profiles, active } = useProfiles();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const [tmdbHits, setTmdbHits] = useState<TmdbCard[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2 || !hasTmdbKey()) {
      setTmdbHits([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    let alive = true;
    const timer = window.setTimeout(() => {
      void tmdbSearch(q)
        .then((res) => {
          if (alive) setTmdbHits(res.slice(0, 6));
        })
        .catch(() => {
          if (alive) setTmdbHits([]);
        })
        .finally(() => {
          if (alive) setSearching(false);
        });
    }, 280);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [query]);

  const items = useMemo<CommandItem[]>(() => {
    const q = query.trim().toLocaleLowerCase("tr-TR");
    const spoilerOn = getSpoilerGuard();

    const actions: CommandItem[] = [
      { id: "nav-home", section: "Gezinme", label: "Ana Sayfaya Git", hint: "1", icon: Home, run: () => onNavigate("home") },
      { id: "nav-disc", section: "Gezinme", label: "Keşfet", hint: "2", icon: Compass, run: () => onNavigate("discover") },
      { id: "nav-list", section: "Gezinme", label: "Listem ve Koleksiyonlar", hint: "3", icon: Bookmark, run: () => onNavigate("list") },
      { id: "nav-stats", section: "Gezinme", label: "İzleme İstatistikleri & Wrapped", hint: "4", icon: BarChart3, run: () => onNavigate("stats") },
      { id: "nav-cal", section: "Gezinme", label: "Yayın Takvimi", hint: "5", icon: Calendar, run: () => onNavigate("calendar") },
      { id: "nav-bot", section: "Gezinme", label: "İçerik Öneri Robotu", hint: "6", icon: Sparkles, run: () => onNavigate("robot") },
      { id: "nav-live", section: "Gezinme", label: "Canlı TV & IPTV", hint: "7", icon: Radio, run: () => onNavigate("live") },
      { id: "nav-dl", section: "Gezinme", label: "Çevrimdışı İndirilenler", hint: "8", icon: Download, run: () => onNavigate("downloads") },
      { id: "nav-profile", section: "Gezinme", label: "Profilim", icon: UserRound, run: () => onNavigate("profile") },
      { id: "act-settings", section: "Eylemler", label: "Ayarları Aç", icon: Settings, run: onOpenSettings },
      ...(onOpenRoulette
        ? [{ id: "act-roulette", section: "Eylemler", label: "Ne İzlesem? Çarkını Aç", icon: Dices, run: onOpenRoulette }]
        : []),
      {
        id: "act-spoiler",
        section: "Eylemler",
        label: `Spoiler Korumasını ${spoilerOn ? "Kapat" : "Aç"}`,
        hint: spoilerOn ? "Açık" : "Kapalı",
        icon: EyeOff,
        run: () => setSpoilerGuard(!spoilerOn),
      },
      ...profiles
        .filter((p) => p.id !== active.id)
        .map((p) => ({
          id: `prof-${p.id}`,
          section: "Profil Değiştir",
          label: `Profil: ${p.name}`,
          icon: User,
          run: () => {
            switchProfile(p.id);
            resetTrackerCache();
          },
        })),
    ];

    const filteredActions = q
      ? actions.filter(
          (a) =>
            a.label.toLocaleLowerCase("tr-TR").includes(q) ||
            a.section.toLocaleLowerCase("tr-TR").includes(q),
        )
      : actions;

    const trackedMatches: CommandItem[] = Object.values(tracker.list)
      .filter((item) => {
        if (!q) return false;
        return (
          item.title.toLocaleLowerCase("tr-TR").includes(q) ||
          (item.originalTitle?.toLocaleLowerCase("tr-TR").includes(q) ?? false)
        );
      })
      .slice(0, 6)
      .map((item) => ({
        id: `local-${itemKey(item.type, item.id)}`,
        section: "Listemden",
        label: item.title,
        hint: item.type === "tv" ? "Dizi" : "Film",
        poster: item.poster,
        run: () => onSelectMedia(cardFromTracked(item)),
      }));

    const localIds = new Set(trackedMatches.map((m) => m.id.replace("local-", "")));
    const tmdbItems: CommandItem[] = tmdbHits
      .filter((c) => !localIds.has(itemKey(c.type, c.id)))
      .map((c) => ({
        id: `tmdb-${c.type}:${c.id}`,
        section: "TMDB Sonuçları",
        label: c.title,
        hint: [c.type === "tv" ? "Dizi" : "Film", c.year].filter(Boolean).join(" · "),
        poster: c.poster,
        run: () => onSelectMedia(c),
      }));

    return [...filteredActions, ...trackedMatches, ...tmdbItems];
  }, [query, profiles, active.id, tracker.list, tmdbHits, onNavigate, onOpenSettings, onOpenRoulette, onSelectMedia]);

  useEffect(() => {
    setActiveIdx(0);
  }, [items.length, query]);

  const executeItem = (item?: CommandItem) => {
    if (!item) return;
    item.run();
    onClose();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 px-4 pt-20 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl overflow-hidden rounded-md border border-line bg-bg shadow-2xl"
      >
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-accent" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                onClose();
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIdx((i) => Math.min(items.length - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIdx((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                executeItem(items[activeIdx]);
              }
            }}
            placeholder="Film, dizi, sekme veya komut ara…"
            className="flex-1 bg-transparent text-sm text-fg placeholder:text-muted focus:outline-none"
          />
          {searching && <Loader2 className="h-4 w-4 animate-spin text-accent" />}
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-muted hover:bg-surface hover:text-fg"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2">
          {items.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted">Eşleşen sonuç veya komut bulunamadı.</p>
          ) : (
            items.map((item, idx) => {
              const Icon = item.icon;
              const selected = idx === activeIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => executeItem(item)}
                  className={`flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-xs transition ${
                    selected ? "bg-accent/15 text-fg" : "text-fg/85 hover:bg-surface"
                  }`}
                >
                  {item.poster ? (
                    <img
                      src={item.poster}
                      alt=""
                      className="h-9 w-6 shrink-0 rounded object-cover"
                    />
                  ) : Icon ? (
                    <Icon className={`h-4 w-4 shrink-0 ${selected ? "text-accent" : "text-muted"}`} />
                  ) : null}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{item.label}</p>
                    <p className="text-[10px] text-muted">{item.section}</p>
                  </div>
                  {item.hint && (
                    <span className="shrink-0 rounded border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] text-muted">
                      {item.hint}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
