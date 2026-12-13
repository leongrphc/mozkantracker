import { episodeLabel } from "../../../shared/watch-events";
import { BarChart3, Calendar, Check, Copy, Film, Sparkles, Star, Tv } from "lucide-react";
import { useMemo, useState } from "react";
import { cardFromTracked, computeWatchStats, formatWrappedSummaryText } from "@/lib/stats";
import { mediaGridClass, useCardDensity } from "@/lib/theme";
import type { TmdbCard } from "@/lib/tmdb";
import { itemKey, useTracker } from "@/lib/tracker";
import { MediaCard } from "./MediaCard";

interface StatsViewProps {
  onSelectMedia: (card: TmdbCard) => void;
}

export function StatsView({ onSelectMedia }: StatsViewProps) {
  const tracker = useTracker();
  const density = useCardDensity();
  const stats = useMemo(() => computeWatchStats(tracker), [tracker]);
  const [copied, setCopied] = useState(false);

  const maxMonth = Math.max(1, ...stats.monthlyActivity.map((m) => m.count));
  const maxRating = Math.max(1, ...stats.ratingBuckets.map((b) => b.count));
  const maxGenre = Math.max(1, ...stats.topGenres.map((g) => g.count));

  const copySummary = async () => {
    try {
      await navigator.clipboard.writeText(formatWrappedSummaryText(stats));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Pano erişimi reddedilirse sessiz geç
    }
  };

  return (
    <div className="px-gutter space-y-8  py-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl text-fg">İzleme İstatistikleri & Wrapped</h1>
          <p className="mt-1 text-xs text-muted">
            İzleme alışkanlıkların, puan dağılımın, favori türlerin ve izleme günlüğün.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void copySummary()}
          className="inline-flex items-center gap-1.5 rounded-md border border-accent/40 bg-accent/10 px-4 py-2 text-xs font-medium text-accent transition hover:bg-accent/20"
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "Özet Kopyalandı" : "Özeti Kopyala (Wrapped)"}
        </button>
      </div>

      {/* KPI Kartları */}
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          { label: "Tahmini süre", value: `${stats.totalHours} sa`, icon: Sparkles },
          { label: "Biten Film", value: String(stats.finishedMovies), icon: Film },
          { label: "Biten Dizi", value: String(stats.finishedShows), icon: Tv },
          { label: "İzlenen Bölüm", value: String(stats.totalEpisodes), icon: BarChart3 },
          {
            label: "Ortalama Puan",
            value: stats.avgUserRating !== null ? `${stats.avgUserRating}/10` : "—",
            icon: Star,
          },
        ].map(({ label, value, icon: Icon }) => (
          <div
            key={label}
            className="rounded-md border border-line bg-surface p-4"
          >
            <dt className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-muted">
              <Icon className="h-3.5 w-3.5 text-accent" /> {label}
            </dt>
            <dd className="mt-2 font-display text-3xl text-fg tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      {stats.totalTracked === 0 ? (
        <div className="rounded-md border border-line bg-surface p-8 text-center text-sm text-muted">
          Henüz takip ettiğin içerik yok. Film veya dizi ekleyip puanladıkça grafikler ve günlüğün burada oluşacak.
        </div>
      ) : (
        <>
          {/* Son 12 Ay Aktivite & Puan Dağılımı */}
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-md border border-line bg-surface p-5">
              <h2 className="font-display text-2xl text-fg">Son 12 Ay Aktivitesi</h2>
              <p className="mt-0.5 text-xs text-muted">Tarihli yapımlar, bölümler ve tekrarlar ayrı sayılır</p>
              <div className="mt-6 flex h-40 items-end gap-2">
                {stats.monthlyActivity.map((m) => {
                  const pct = m.count > 0 ? Math.max(10, Math.round((m.count / maxMonth) * 100)) : 4;
                  return (
                    <div
                      key={m.month}
                      className="group flex flex-1 flex-col items-center gap-1.5"
                      title={`${m.month}: ${m.count} içerik`}
                    >
                      <span className="text-[10px] tabular-nums text-muted opacity-0 transition group-hover:opacity-100">
                        {m.count}
                      </span>
                      <div className="flex w-full flex-1 items-end">
                        <div
                          className={`w-full rounded-t-md transition-all ${
                            m.count > 0 ? "bg-accent group-hover:brightness-110" : "bg-surface-2"
                          }`}
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                      <span className="text-[10px] text-muted">{m.label}</span>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="rounded-md border border-line bg-surface p-5">
              <h2 className="font-display text-2xl text-fg">Puan Dağılımım</h2>
              <p className="mt-0.5 text-xs text-muted">1–10 arası kişisel puanların</p>
              <div className="mt-4 space-y-1.5">
                {stats.ratingBuckets.map((b) => (
                  <div key={b.rating} className="flex items-center gap-2.5 text-xs">
                    <span className="w-6 text-right font-mono text-muted">{b.rating}</span>
                    <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                      <div
                        className="h-full rounded-full bg-accent transition-all"
                        style={{ width: b.count > 0 ? `${Math.round((b.count / maxRating) * 100)}%` : "0%" }}
                      />
                    </div>
                    <span className="w-6 text-right tabular-nums text-muted">{b.count}</span>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Favori Türler */}
          {stats.topGenres.length > 0 && (
            <section className="rounded-md border border-line bg-surface p-5">
              <h2 className="font-display text-2xl text-fg">Listemdeki Türler</h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {stats.topGenres.map((g) => (
                  <div
                    key={g.name}
                    className="rounded-md border border-line bg-surface-2/60 p-3"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-fg">{g.name}</span>
                      <span className="tabular-nums text-accent">{g.count} yapım</span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface">
                      <div
                        className="h-full rounded-full bg-accent"
                        style={{ width: `${Math.round((g.count / maxGenre) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* En Yüksek Puan Verdiklerim */}
          {stats.topRated.length > 0 && (
            <section>
              <h2 className="font-display text-2xl text-fg">En Yüksek Puan Verdiklerin</h2>
              <div className={`mt-4 ${mediaGridClass(density)}`}>
                {stats.topRated.map((item) => (
                  <MediaCard
                    key={itemKey(item.type, item.id)}
                    item={cardFromTracked(item)}
                    onSelect={onSelectMedia}
                  />
                ))}
              </div>
            </section>
          )}

          {/* İzleme Günlüğü (Watch Diary) */}
          <section>
            <h2 className="font-display text-2xl text-fg">İzleme Günlüğü</h2>
            <p className="mt-0.5 text-xs text-muted">
              İzleme tarihlerin, tekrarların ve kişisel notların
            </p>
            {stats.diaryEntries.length === 0 ? (
              <p className="mt-3 rounded-md border border-line bg-surface p-4 text-xs text-muted">
                Henüz günlük kaydın yok. Bir film/dizi detayında izleme tarihi veya not ekleyebilirsin.
              </p>
            ) : (
              <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
                {stats.diaryEntries.map((item) => (
                  <button
                    key={item.eventId ?? itemKey(item.type, item.id)}
                    type="button"
                    onClick={() => onSelectMedia(cardFromTracked(item))}
                    className="flex items-start gap-3 rounded-md border border-line bg-surface p-3 text-left transition hover:border-accent/50"
                  >
                    {item.poster && (
                      <img
                        src={item.poster}
                        alt={item.title}
                        className="h-16 w-11 shrink-0 rounded-lg object-cover"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-medium text-fg">{item.title}</p>
                        {item.userRating && (
                          <span className="shrink-0 rounded bg-accent/15 px-1.5 py-0.5 text-[11px] font-semibold text-accent">
                            ★ {item.userRating}
                          </span>
                        )}
                      </div>
                      {item.watchedDate && (
                        <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-muted">
                          <Calendar className="h-3 w-3" /> {item.watchedDate}
                          {item.episodeKey && <span>· {episodeLabel(item.episodeKey)}</span>}
                        </p>
                      )}
                      {item.note && (
                        <p className="mt-1 line-clamp-2 text-xs text-fg/80">{item.note}</p>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
