"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { viewingHistory } from "../../../shared/activity";
import { topGenres, topRated, watchCalendar, yearSummaries } from "../../../shared/profile-insights";
import { PosterCard } from "@/components/poster-card";
import type { TrackerState } from "@/lib/tracker";
import { useGenres } from "@/lib/use-genres";
import { formatHours, watchStats } from "@/lib/watch-stats";
import { secondary } from "./ui";
import { amounts } from "./year-card";
import { YearDialog } from "./year-dialog";

const MONTHS = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
const heading = "text-lg font-bold sm:text-xl lg:text-2xl";
const strong = "font-bold text-fg";

const shade = (count: number) =>
  count === 0 ? "bg-white/[0.07]" : count === 1 ? "bg-accent/40" : count === 2 ? "bg-accent/60" : count <= 4 ? "bg-accent/80" : "bg-accent";
const longDate = (date: string) =>
  new Date(date).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

function Calendar({ dates, partial }: { dates: string[]; partial: boolean }) {
  const { days, months, activeDays, longest, current } = useMemo(() => watchCalendar(dates), [dates]);
  const scroller = useRef<HTMLDivElement>(null);
  // Dar ekranda en yeni günler görünsün.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, []);
  const summary = activeDays
    ? `Son bir yılda ${activeDays} gün izledin. En uzun serin ${longest} gün${current > 1 ? `, şu anki serin ${current} gün` : ""}.`
    : "Son bir yılda tarihi kayıtlı izlemen yok. İzlediğin bölümü işaretle, o gün burada parlasın.";

  return (
    <section className="px-gutter py-6">
      <h2 className={heading}>İzleme takvimin</h2>
      <p className="mt-2 max-w-3xl leading-relaxed text-muted">{summary}</p>
      <div ref={scroller} className="scroll-row mt-5 max-w-5xl overflow-x-auto">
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
    </section>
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
  const genres = topGenres(items);
  const rated = topRated(items);
  const totals = watchStats(tracker);
  const dated = years.reduce((sum, entry) => sum + entry.episodes + entry.movies, 0);

  // Hiç izleme yokken boş takvim göstermenin anlamı yok; üstteki cümle zaten yol gösteriyor.
  if (!dates.length && !totals.episodes && !totals.movies && !genres.length && !rated.length) return null;

  return (
    <>
      <Calendar dates={dates} partial={dated < totals.episodes + totals.movies} />

      {year && (
        <section className="px-gutter py-6">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <h2 className={heading}>{year.year} özetin</h2>
            {years.length > 1 && (
              <div role="group" aria-label="Yıl seç" className="flex flex-wrap gap-1">
                {years.map((entry) => (
                  <button key={entry.year} type="button" aria-pressed={entry === year} onClick={() => setPicked(entry.year)}
                    className="min-h-11 rounded px-3 text-sm tabular-nums text-muted transition hover:text-fg aria-pressed:bg-white/10 aria-pressed:font-bold aria-pressed:text-fg">
                    {entry.year}
                  </button>
                ))}
              </div>
            )}
          </div>
          <p className="mt-3 max-w-3xl text-lg leading-relaxed text-fg/70 sm:text-xl">
            <strong className={strong}>{amounts(year)}</strong> izledin, yaklaşık <strong className={strong}>{formatHours(year.minutes)}</strong>.
            {year.top && <> En çok vakti <Link href={`/${year.top.type}/${year.top.id}`} prefetch={false} className={`${strong} underline-offset-4 hover:underline`}>{year.top.title}</Link> ile geçirdin.</>}
            {year.genre && <> En sevdiğin tür <strong className={strong}>{year.genre}</strong>.</>}
          </p>
          <button type="button" className={`${secondary} mt-5`} onClick={() => setSharing(true)}>Paylaşım resmi hazırla</button>
        </section>
      )}

      {(genres.length > 0 || rated.length > 0) && (
        <section className="px-gutter py-6">
          <h2 className={heading}>Zevkin</h2>
          <div className="mt-4 grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-14">
            <div>
              <h3 className="text-sm text-muted">En çok izlediğin türler</h3>
              {genres.length ? (
                <ol className="mt-3 space-y-1">
                  {genres.map(({ name, count }, i) => (
                    <li key={name} className={`font-display flex items-baseline gap-3 leading-tight tracking-tight ${
                      ["text-4xl sm:text-5xl", "text-3xl sm:text-4xl", "text-2xl sm:text-3xl"][i] ?? "text-xl text-fg/70"}`}>
                      {name}
                      <span className="font-sans text-sm font-normal tracking-normal text-muted">{count} yapım</span>
                    </li>
                  ))}
                </ol>
              ) : <p className="mt-3 text-sm text-muted">Bir şeyler izledikçe türlerin burada sıralanır.</p>}
            </div>
            <div>
              <h3 className="text-sm text-muted">En yüksek puanların</h3>
              {rated.length ? (
                <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5 sm:gap-3">
                  {rated.map((item) => (
                    <li key={`${item.type}-${item.id}`}>
                      <PosterCard item={item} />
                      <p className="mt-2 text-sm font-bold tabular-nums">
                        {item.userRating!.toLocaleString("tr-TR")}<span className="font-normal text-muted">/10</span>
                      </p>
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-3 text-sm text-muted">Yapım sayfasındaki “Puan ve not” ile puan ver, en sevdiklerin burada dursun.</p>}
            </div>
          </div>
        </section>
      )}

      {sharing && year && <YearDialog summary={year} userName={userName} onClose={() => setSharing(false)} />}
    </>
  );
}
