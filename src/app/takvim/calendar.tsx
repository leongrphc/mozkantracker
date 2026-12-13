"use client";

import { useState } from "react";
import { ViewSwitch } from "@/components/view-switch";
import { itemKey, parseEpKey, useTracker } from "@/lib/tracker";
import { episodeLabel } from "../../../shared/watch-events";
import { viewingHistory } from "../../../shared/activity";
import Image from "next/image";
import Link from "next/link";
import { NextUpCard } from "@/components/continue-watching";
import { episodeHref, showHref, useShowProgress, type ShowRow } from "@/lib/use-progress";

function dayLabel(date: string) {
  const d = new Date(date + "T00:00:00");
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((d.getTime() - today.getTime()) / 86_400_000);
  const pretty = d.toLocaleDateString("tr-TR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  if (diff === 0) return `Bugün · ${pretty}`;
  if (diff === 1) return `Yarın · ${pretty}`;
  if (diff < 7) return pretty;
  return `${pretty} · ${diff} gün sonra`;
}

const VIEWS = { aired: "Yayınlananlar", upcoming: "Yaklaşanlar", history: "İzleme geçmişi" };

function WatchHistory() {
  const { list, watchEvents } = useTracker();
  const items = viewingHistory(list, watchEvents);
  const formatter = new Intl.DateTimeFormat("tr-TR", { dateStyle: "long", timeZone: "UTC" });
  if (!items.length) return (
    <p className="mt-8 text-muted">
      Geçmişini görmek için <Link href="/listem" className="underline">Listem</Link> sayfasında
      bir filme veya diziye izleme tarihi ekle.
    </p>
  );
  return (
    <ol aria-label="İzleme geçmişi" className="mt-6 divide-y divide-line">
      {items.map((item) => {
        const ep = item.episodeKey && parseEpKey(item.episodeKey);
        return (
          <li key={item.eventId ?? itemKey(item.type, item.id)}>
            <Link href={ep ? episodeHref(item, ep.season, ep.episode) : showHref(item)} prefetch={false}
              className="flex flex-wrap items-center gap-x-5 gap-y-1 py-4 hover:bg-surface">
              <time dateTime={item.watchedDate} className="w-36 text-sm text-muted tabular-nums">
                {formatter.format(new Date(item.watchedDate))}
              </time>
              <span className="min-w-0 flex-1 basis-40 font-semibold wrap-anywhere">{item.title}</span>
              <span className="text-sm text-muted">{item.episodeKey ? episodeLabel(item.episodeKey) : item.type === "movie" ? "Film" : "Dizi"}</span>
              {item.userRating && <span className="text-sm text-good">{item.userRating}/10</span>}
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

function AiredEpisodes({ rows }: { rows: ShowRow[] }) {
  const { watched } = useTracker();
  const shows = rows.filter(({ progress }) => progress.aired.length);
  if (!shows.length) return null;
  return (
    <section className="mt-8">
      <h2 className="mb-3 font-display text-2xl">Yayınlanan bölümler</h2>
      {shows.map((row) => (
        <EpisodeLinks key={row.progress.key} row={row} seen={watched[row.progress.key] ?? []} />
      ))}
    </section>
  );
}

function EpisodeLinks({ row, seen }: { row: ShowRow; seen: string[] }) {
  const [open, setOpen] = useState(false);
  const watched = new Set(seen);
  const { item, progress } = row;
  return (
    <details className="border-b border-line py-3" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer">
        {item.title} <span className="text-sm text-muted">· {progress.aired.length} bölüm</span>
      </summary>
      {open && <ul className="mt-3 flex flex-wrap gap-2">
        {progress.aired.slice().reverse().map((key) => {
          const ep = parseEpKey(key);
          if (!ep) return null;
          return (
            <li key={key}>
              <Link prefetch={false} href={episodeHref(item, ep.season, ep.episode)}
                className="block rounded-md border border-line px-3 py-2 text-sm hover:border-fg">
                S{ep.season} B{ep.episode}
                {watched.has(key) && <span className="text-good"> ✓<span className="sr-only"> İzlendi</span></span>}
              </Link>
            </li>
          );
        })}
      </ul>}
    </details>
  );
}

export function Calendar() {
  const schedule = useShowProgress(["watching", "plan"]);
  const [view, setView] = useState<keyof typeof VIEWS>("aired");
  return (
    <>
      <ViewSwitch label="Takvim görünümü" options={VIEWS} value={view} onChange={setView} />
      {view === "history" ? <WatchHistory /> : <Schedule view={view} schedule={schedule} />}
    </>
  );
}

function Schedule({ view, schedule }: {
  view: "aired" | "upcoming";
  schedule: ReturnType<typeof useShowProgress>;
}) {
  const { rows, loading, empty, missing, retry } = schedule;

  if (empty) {
    return (
      <div className="mt-8 rounded-md border border-dashed border-line p-10 text-center">
        <p className="text-lg">Takvim boş.</p>
        <p className="mt-1 text-sm text-muted">
          Dizileri &quot;İzliyorum&quot; ya da &quot;İzleyeceğim&quot; listene
          ekle, yeni bölümler burada görünsün.
        </p>
        <Link
          href="/"
          className="mt-4 inline-block rounded-full bg-accent px-5 py-2 text-sm font-medium text-accent-ink"
        >
          Dizi ara
        </Link>
      </div>
    );
  }

  if (loading && rows.length === 0) {
    return (
      <div className="mt-8 space-y-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-20 animate-pulse rounded-md bg-surface-2" />
        ))}
      </div>
    );
  }

  const warning = missing > 0 && (
    <div role="status" className="mt-6 flex flex-wrap items-center gap-3 rounded-md border border-line bg-surface p-4">
      <p>{loading ? "Eksik bilgiler yükleniyor…" : `${missing} dizinin yayın bilgileri alınamadı.`}</p>
      <button type="button" disabled={loading} onClick={retry}
        className="rounded-full bg-fg px-4 py-2 text-sm font-medium text-bg disabled:opacity-50">
        Tekrar dene
      </button>
    </div>
  );
  if (!rows.length) return warning;

  const nextUp = rows.filter((r) => r.item.status === "watching" && r.nextUp);
  const upcoming = rows
    .filter((r) => r.progress.next)
    .sort((a, b) => a.progress.next!.date.localeCompare(b.progress.next!.date));

  const groups = new Map<string, typeof upcoming>();
  for (const r of upcoming) {
    const d = r.progress.next!.date;
    groups.set(d, [...(groups.get(d) ?? []), r]);
  }

  return (
    <>
      {warning}
      {view === "aired" ? (<>
        <section className="mt-8">
          <h2 className="mb-3 font-display text-2xl">Sıradaki bölümlerin</h2>
          {nextUp.length ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {nextUp.map((r) => (
                <NextUpCard key={`${r.item.type}-${r.item.id}`} row={r} className="" />
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted">
              {missing ? "Bilgisi alınan dizilerde bekleyen bölüm yok."
                : "İzlediğin dizilerde yayınlanmış ve izlenmemiş bölüm yok. Hepsine yetiştin."}
            </p>
          )}
        </section>

        <AiredEpisodes rows={rows} />
      </>) : (
        <section className="mt-8">
          <h2 className="mb-3 font-display text-2xl">Yaklaşan bölümler</h2>
          {groups.size ? (
            <ol className="space-y-6">
              {[...groups.entries()].map(([date, list]) => (
                <li key={date}>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-accent">
                    {dayLabel(date)}
                  </p>
                  <ul className="space-y-2">
                    {list.map(({ item, progress }) => {
                      const n = progress.next!;
                      return (
                        <li key={`${item.type}-${item.id}`}>
                          <Link
                            href={episodeHref(item, n.season, n.episode)}
                            prefetch={false}
                            className="flex items-center gap-3 rounded-md border border-line bg-surface/60 p-2 pr-4 hover:border-fg/60"
                          >
                            <div className="relative aspect-[2/3] w-10 shrink-0 overflow-hidden rounded bg-surface-2">
                              {item.poster ? (
                                <Image
                                  src={item.poster}
                                  alt=""
                                  fill
                                  sizes="40px"
                                  className="object-cover"
                                />
                              ) : null}
                            </div>
                            <div className="min-w-0">
                              <p className="truncate font-medium">{item.title}</p>
                              <p className="truncate text-sm text-muted">
                                S{n.season} B{n.episode} · {n.name}
                              </p>
                            </div>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted">
              {missing ? "Bilgisi alınan dizilerde duyurulmuş yeni bölüm yok."
                : "Listendeki diziler için duyurulmuş yeni bölüm yok."}
            </p>
          )}
        </section>
      )}
    </>
  );
}
