import { Calendar, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { hasTmdbKey, tmdbDetail, type TmdbCard } from "@/lib/tmdb";
import { useTracker } from "@/lib/tracker";

interface UpcomingEntry {
  show: TmdbCard;
  airDate: string;
  season: number;
  episode: number;
  episodeName: string;
}

interface CalendarViewProps {
  onSelectMedia: (card: TmdbCard) => void;
}

export function CalendarView({ onSelectMedia }: CalendarViewProps) {
  const { list } = useTracker();
  const [entries, setEntries] = useState<UpcomingEntry[]>([]);
  const [loading, setLoading] = useState(false);

  const trackedShows = Object.values(list).filter(
    (i) => i.type === "tv" && (i.status === "watching" || i.status === "plan"),
  );
  const trackedKey = trackedShows
    .map((s) => s.id)
    .sort((a, b) => a - b)
    .join(",");

  useEffect(() => {
    if (!hasTmdbKey() || !trackedKey) {
      setEntries([]);
      return;
    }
    const ids = trackedKey.split(",").map(Number);
    let alive = true;
    setLoading(true);
    Promise.allSettled(ids.map((id) => tmdbDetail("tv", id)))
      .then((results) => {
        if (!alive) return;
        const upcoming: UpcomingEntry[] = [];
        for (const r of results) {
          if (r.status === "fulfilled" && r.value.nextEpisodeToAir) {
            const next = r.value.nextEpisodeToAir;
            upcoming.push({
              show: {
                id: r.value.id,
                type: "tv",
                title: r.value.title,
                year: r.value.year,
                poster: r.value.poster,
                rating: r.value.rating,
              },
              airDate: next.air_date,
              season: next.season_number,
              episode: next.episode_number,
              episodeName: next.name,
            });
          }
        }
        upcoming.sort((a, b) => a.airDate.localeCompare(b.airDate));
        setEntries(upcoming);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [trackedKey]);

  return (
    <div className="mx-auto max-w-4xl px-6 py-6">
      <h1 className="font-display text-4xl text-fg">Yayın Takvimi</h1>
      <p className="mt-1 text-xs text-muted">
        Listende “İzliyorum” veya “İzleyeceğim” olarak işaretli dizilerin yaklaşan bölümleri.
      </p>

      {loading ? (
        <div className="py-16 text-center text-muted">
          <Loader2 className="mx-auto h-7 w-7 animate-spin text-accent" />
        </div>
      ) : entries.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-line p-12 text-center text-sm text-muted">
          <Calendar className="mx-auto mb-3 h-8 w-8 text-muted/60" />
          Yaklaşan yeni bölümü olan takip ettiğin bir dizi bulunamadı.
        </div>
      ) : (
        <div className="mt-6 space-y-3">
          {entries.map((e) => (
            <button
              key={`${e.show.id}-${e.airDate}`}
              type="button"
              onClick={() => onSelectMedia(e.show)}
              className="flex w-full items-center gap-4 rounded-xl border border-line bg-surface p-3 text-left transition hover:border-accent/50"
            >
              {e.show.poster && (
                <img
                  src={e.show.poster}
                  alt={e.show.title}
                  className="h-16 w-11 rounded-lg object-cover"
                />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-fg">{e.show.title}</p>
                <p className="truncate text-xs text-muted">
                  S{e.season}E{e.episode} · {e.episodeName}
                </p>
              </div>
              <span className="rounded-lg bg-accent/15 px-3 py-1.5 text-xs font-semibold text-accent">
                {e.airDate}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
