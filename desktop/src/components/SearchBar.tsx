import { Clock, Search, Star, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n";
import {
  addRecentSearch,
  getRecentSearches,
  removeRecentSearch,
} from "@/lib/recent-searches";
import { hasTmdbKey, tmdbSearch, type TmdbCard } from "@/lib/tmdb";

interface SearchBarProps {
  value: string;
  onChange: (val: string) => void;
  onSubmitQuery: (query: string) => void;
  onClear: () => void;
  onSelectSuggestion: (card: TmdbCard) => void;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}

export function SearchBar({
  value,
  onChange,
  onSubmitQuery,
  onClear,
  onSelectSuggestion,
  inputRef,
}: SearchBarProps) {
  const t = useT();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<TmdbCard[]>([]);
  const [recents, setRecents] = useState<string[]>(() => getRecentSearches());
  const [activeIdx, setActiveIdx] = useState(-1);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  useEffect(() => {
    setActiveIdx(-1);
    const q = value.trim();
    if (q.length < 2 || !hasTmdbKey()) {
      setSuggestions([]);
      return;
    }
    let alive = true;
    const timer = window.setTimeout(() => {
      tmdbSearch(q)
        .then((res) => {
          if (alive) setSuggestions(res.slice(0, 6));
        })
        .catch(() => {
          if (alive) setSuggestions([]);
        });
    }, 260);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [value]);

  const showingRecents = !value.trim() && recents.length > 0;
  const itemCount = showingRecents ? recents.length : suggestions.length;
  const dropdownVisible = open && (suggestions.length > 0 || showingRecents);

  const submit = (q: string) => {
    const clean = q.trim();
    if (!clean) {
      onClear();
      setOpen(false);
      return;
    }
    setRecents(addRecentSearch(clean));
    setOpen(false);
    setActiveIdx(-1);
    onSubmitQuery(clean);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      setOpen(false);
      setActiveIdx(-1);
      return;
    }
    if (!dropdownVisible || itemCount === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => (i + 1) % itemCount);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => (i <= 0 ? itemCount - 1 : i - 1));
    } else if (e.key === "Enter" && activeIdx >= 0) {
      e.preventDefault();
      if (showingRecents) {
        const picked = recents[activeIdx];
        if (picked) {
          onChange(picked);
          submit(picked);
        }
      } else {
        const picked = suggestions[activeIdx];
        if (picked) {
          setOpen(false);
          setActiveIdx(-1);
          onSelectSuggestion(picked);
        }
      }
    }
  };

  return (
    <div ref={wrapRef} className="relative w-52 min-w-28 shrink max-sm:order-last max-sm:w-full max-sm:basis-full 2xl:w-72">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(value);
        }}
      >
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg/80" />
        <input
          ref={inputRef}
          value={value}
          onFocus={() => setOpen(true)}
          onKeyDown={handleKeyDown}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          placeholder={t.searchPlaceholder}
          className="w-full rounded-sm border border-fg/25 bg-black/60 py-1.5 pl-9 pr-8 text-sm text-fg placeholder:text-fg/50 transition focus:border-fg/80 focus:bg-black/85 focus:outline-none"
        />
        {value && (
          <button
            type="button"
            onClick={() => {
              onClear();
              setSuggestions([]);
              setActiveIdx(-1);
            }}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-fg/60 hover:text-fg"
            aria-label={t.clearBtn}
            title={t.clearBtn}
          >
            <X className="h-4 w-4" />
          </button>
        )}
        <button
          type="submit"
          className="sr-only"
        >
          {t.searchBtn}
        </button>
      </form>

      {dropdownVisible && (
        <div className="absolute right-0 top-full z-40 mt-2 w-[22rem] overflow-hidden max-sm:left-0 max-sm:w-auto rounded border border-line bg-black/95 shadow-2xl">
          {showingRecents ? (
            <div className="p-2">
              <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                {t.recentSearches}
              </p>
              {recents.map((r, idx) => (
                <div
                  key={r}
                  className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs ${
                    idx === activeIdx ? "bg-surface-2" : "hover:bg-surface-2"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onChange(r);
                      submit(r);
                    }}
                    className="flex flex-1 items-center gap-2 text-left text-fg"
                  >
                    <Clock className="h-3.5 w-3.5 text-muted" />
                    {r}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRecents(removeRecentSearch(r))}
                    className="p-0.5 text-muted hover:text-danger"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="divide-y divide-line/60">
              {suggestions.map((s, idx) => (
                <button
                  key={`${s.type}:${s.id}`}
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    setActiveIdx(-1);
                    onSelectSuggestion(s);
                  }}
                  className={`flex w-full items-center gap-3 px-3 py-2 text-left transition ${
                    idx === activeIdx ? "bg-surface-2" : "hover:bg-surface-2"
                  }`}
                >
                  <div className="h-11 w-8 shrink-0 overflow-hidden rounded bg-bg">
                    {s.poster && (
                      <img src={s.poster} alt={s.title} className="h-full w-full object-cover" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-fg">{s.title}</p>
                    <p className="text-[11px] text-muted">
                      {s.type === "tv" ? "Dizi" : "Film"} {s.year ? `· ${s.year}` : ""}
                    </p>
                  </div>
                  {s.rating ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-good">
                      <Star className="h-3 w-3 fill-good" />
                      {s.rating.toFixed(1)}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
