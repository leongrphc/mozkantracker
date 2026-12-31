"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { viewingHistory } from "../../../shared/activity";
import { topGenres, topRated, watchCalendar, yearSummaries } from "../../../shared/profile-insights";
import { collections, FAVORITES, type ListItem, type TrackerState } from "@/lib/tracker";
import { useGenres } from "@/lib/use-genres";
import { formatHours, watchStats } from "@/lib/watch-stats";
import { secondary } from "./ui";
import { amounts } from "./year-card";
import { YearDialog } from "./year-dialog";

const MONTHS = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
/** Bundan az yapımla tür sıralaması bir şey söylemez. */
const MIN_TITLES_FOR_GENRES = 3;
const strong = "font-bold text-fg";

const shade = (count: number) =>
  count === 0 ? "bg-white/[0.07]" : count === 1 ? "bg-accent/40" : count === 2 ? "bg-accent/60" : count <= 4 ? "bg-accent/80" : "bg-accent";
const longDate = (date: string) =>
  new Date(date).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

function Panel({ title, action, className = "", children }: {
  title: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`min-w-0 rounded-lg bg-surface p-5 sm:p-7 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 className="text-lg font-bold sm:text-xl">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Calendar({ dates, partial }: { dates: string[]; partial: boolean }) {
  const { days, months, activeDays, longest, current } = useMemo(() => watchCalendar(dates), [dates]);
  const scroller = useRef<HTMLDivElement>(null);
  // Dar ekranda en yeni günler görünsün.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, []);
  const summary = `Son bir yılda ${activeDays} gün izledin. En uzun serin ${longest} gün${current > 1 ? `, şu anki serin ${current} gün` : ""}.`;

  // Bomboş bir yıl göstermek yerine nasıl dolacağını söyle.
  if (!activeDays) {
    return (
      <Panel title="İzleme takvimin">
        <p className="mt-2 max-w-2xl leading-relaxed text-muted">
          Bölümleri izledikçe tek tek işaretle. İzlediğin günler ve serilerin burada görünür.
        </p>
      </Panel>
    );
  }

  return (
    <Panel title="İzleme takvimin">
      <p className="mt-2 max-w-3xl leading-relaxed text-muted">{summary}</p>
      <div ref={scroller} className="scroll-row mt-5 overflow-x-auto">
        <div role="img" aria-label={summary} className="min-w-[46rem]">
          <div className="grid grid-cols-[repeat(53,minmax(0,1fr))] gap-[3px] text-[11px] leading-5 text-muted">
            {months.filter(({ week }) => week <= 50).map(({ week, month }) => (
              <span key={week} style={{ gridColumn: `${week + 1} / span 3` }} className="row-start-1">{MONTHS[month]}</span>
            ))}
          </div>
          <div className="grid grid-flow-col grid-cols-[repeat(53,minmax(0,1fr))] grid-rows-7 gap-[3px]">
            {days.map(({ date, count }) => (
              <span key={date} title={`${longDate(date)}: ${count ? `${count} izleme` : "izleme yok"}`}
                className={`aspect-square rounded-[2px] ${shade(count)}`} />
            ))}
          </div>
        </div>
      </div>
      {partial && (
        <p className="mt-3 max-w-3xl text-xs leading-relaxed text-muted">
          Toplu işaretlediğin sezonların ve izleme tarihi girmediğin filmlerin günü bilinmediği için burada ve yıl özetinde yoklar.
        </p>
      )}
    </Panel>
  );
}

/** Favoriler ve yüksek puanlar tek listede; aynı yapım iki kez çıkmaz. */
function favourites(state: TrackerState, list: Record<string, ListItem>) {
  const picked = new Set(collections(state).find((group) => group.id === FAVORITES)?.items);
  const items = Object.entries(list)
    .filter(([key, item]) => picked.has(key) || (item.userRating ?? 0) >= 6)
    .map(([, item]) => item);
  const rated = topRated(items, items.length);
  return [...rated, ...items.filter((item) => !rated.includes(item))].slice(0, 5);
}

function Favourites({ items, className }: { items: ListItem[]; className: string }) {
  return (
    <Panel title="En sevdiklerin" className={className}
      action={items.length > 0 && <Link href="/listem" prefetch={false} className="text-sm text-muted hover:text-fg">Listeme git</Link>}>
      {items.length ? (
        <ol className="mt-4 divide-y divide-line">
          {items.map((item) => (
            <li key={`${item.type}-${item.id}`}>
              <Link href={`/${item.type}/${item.id}`} prefetch={false} className="group flex items-center gap-4 py-3">
                <span className="relative h-[4.5rem] w-12 shrink-0 overflow-hidden rounded bg-surface-2">
                  {item.poster && <Image src={item.poster} alt="" fill sizes="48px" className="object-cover" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 font-bold leading-snug underline-offset-4 group-hover:underline sm:text-lg">{item.title}</span>
                  <span className="mt-0.5 block text-sm text-muted">
                    {item.type === "movie" ? "Film" : "Dizi"}{item.year && `, ${item.year}`}
                  </span>
                </span>
                {item.userRating != null && (
                  <span className="shrink-0 text-2xl font-black tabular-nums">
                    {item.userRating.toLocaleString("tr-TR")}<span className="text-sm font-normal text-muted">/10</span>
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-2 max-w-md leading-relaxed text-muted">
          Yapım sayfasındaki “Puan ve not” ile puan ver ya da favorilerine ekle. En sevdiklerin burada sıralanır.
        </p>
      )}
    </Panel>
  );
}

export function Insights({ tracker, userName }: { tracker: TrackerState; userName: string }) {
  const list = useGenres(tracker.list);
  const { watchEvents } = tracker;
  const dates = useMemo(() => viewingHistory(list, watchEvents).map((entry) => entry.watchedDate), [list, watchEvents]);
  const years = useMemo(() => yearSummaries(list, watchEvents), [list, watchEvents]);
  const [picked, setPicked] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const year = years.find((entry) => entry.year === picked) ?? years[0];
  const items = Object.values(list);
  if (!items.length) return null;

  const known = items.filter((item) => item.status !== "plan" && item.genres?.length);
  const genres = known.length >= MIN_TITLES_FOR_GENRES ? topGenres(known) : [];
  const totals = watchStats(tracker);
  const dated = years.reduce((sum, entry) => sum + entry.episodes + entry.movies, 0);
  const best = favourites(tracker, list);
  const side = Boolean(year) || genres.length > 0;
  // Kısa liste iki kutunun yanında yarı boş kalırdı; o zaman kutular alta, yan yana iner.
  const stacked = Boolean(year) && genres.length > 0 && best.length < 4;

  return (
    <div className="grid gap-4 sm:gap-5 lg:grid-cols-3">
      <Favourites items={best} className={side && !stacked ? "lg:col-span-2" : "lg:col-span-3"} />

      {side && (
        <div className={`flex min-w-0 flex-col gap-4 sm:gap-5 ${stacked ? "lg:col-span-3 lg:flex-row" : ""}`}>
          {year && (
            <Panel title={`${year.year} özetin`} className="flex-1"
              action={years.length > 1 && (
                <select aria-label="Yıl seç" value={year.year} onChange={(event) => setPicked(event.target.value)}
                  className="min-h-9 rounded bg-surface-2 px-2 text-sm tabular-nums">
                  {years.map((entry) => <option key={entry.year}>{entry.year}</option>)}
                </select>
              )}>
              <p className="mt-3 text-2xl font-black leading-tight tracking-tight">{amounts(year)}</p>
              <p className="mt-1 text-muted">yaklaşık {formatHours(year.minutes)}</p>
              {year.top && (
                <p className="mt-3 leading-relaxed text-muted">
                  En çok <Link href={`/${year.top.type}/${year.top.id}`} prefetch={false} className={`${strong} underline-offset-4 hover:underline`}>{year.top.title}</Link> izledin.
                </p>
              )}
              <button type="button" className={`${secondary} mt-5 w-full`} onClick={() => setSharing(true)}>Paylaşım resmi hazırla</button>
            </Panel>
          )}
          {genres.length > 0 && (
            <Panel title="En çok izlediğin türler" className={year && !stacked ? "" : "flex-1"}>
              <ol className="mt-3 space-y-1.5">
                {genres.map(({ name, count }) => (
                  <li key={name} className="flex items-baseline justify-between gap-4">
                    {/* Büyüklük sıraya değil sayıya bağlı: eşit türler eşit görünür. */}
                    <span className={count === genres[0].count ? "font-display text-2xl leading-tight" : "text-fg/80"}>{name}</span>
                    <span className="shrink-0 text-sm tabular-nums text-muted">{count} yapım</span>
                  </li>
                ))}
              </ol>
            </Panel>
          )}
        </div>
      )}

      <div className="min-w-0 lg:col-span-3">
        <Calendar dates={dates} partial={dated < totals.episodes + totals.movies} />
      </div>

      {sharing && year && <YearDialog summary={year} userName={userName} onClose={() => setSharing(false)} />}
    </div>
  );
}
