"use client";

import { WatchLogButton } from "./watch-log";
import { CollectionActions } from "./collections";
import { ReviewButton } from "./review";

import {
  STATUS_LABEL,
  epKey,
  itemKey,
  requestRemoval,
  setEpisodes,
  setStatus,
  useTracker,
  type Card,
  type Status,
} from "@/lib/tracker";

export function StatusPicker({ card }: { card: Card }) {
  const { list } = useTracker();
  const current = list[itemKey(card.type, card.id)]?.status;
  const statuses: Status[] = ["plan", "watching", "done"];

  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Liste durumu">
      {statuses.map((s) => {
        const active = current === s;
        return (
          <button
            key={s}
            type="button"
            aria-pressed={active}
            onClick={() =>
              active ? requestRemoval(card) : setStatus(card, s)
            }
            className={
              active
                ? "rounded bg-fg/90 px-4 py-2.5 text-sm font-bold text-black transition hover:bg-fg classic:rounded-full classic:bg-accent classic:py-2 classic:font-medium classic:text-accent-ink classic:hover:bg-accent"
                : "rounded bg-[rgba(109,109,110,0.7)] px-4 py-2.5 text-sm font-semibold text-fg transition hover:bg-[rgba(109,109,110,0.45)] classic:rounded-full classic:border classic:border-line classic:bg-surface classic:py-2 classic:font-normal classic:hover:border-accent classic:hover:bg-surface"
            }
          >
            {active ? "✓ " : "+ "}
            {STATUS_LABEL[s]}
          </button>
        );
      })}
      <CollectionActions card={card} />
      <ReviewButton card={card} />
      <WatchLogButton card={card} />
    </div>
  );
}

export function TvProgress({
  card,
  total,
  className = "",
}: {
  card: Pick<Card, "type" | "id">;
  total: number;
  className?: string;
}) {
  const { watched } = useTracker();
  const count = watched[itemKey(card.type, card.id)]?.length ?? 0;
  if (!total) return null;
  const pct = Math.min(100, Math.round((count / total) * 100));
  return (
    <div className={className}>
      <div className="flex justify-between text-xs text-muted">
        <span>
          {count} / {total} bölüm
        </span>
        <span className="tabular-nums">%{pct}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2">
        <div
          className="h-full rounded-full bg-accent transition-[width]"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function SeasonCount({
  card,
  season,
  total,
}: {
  card: Pick<Card, "type" | "id">;
  season: number;
  total: number;
}) {
  const { watched } = useTracker();
  const prefix = `s${season}e`;
  const count = (watched[itemKey(card.type, card.id)] ?? []).filter((k) =>
    k.startsWith(prefix),
  ).length;
  if (!count) return null;
  return (
    <span className={count >= total ? "text-good" : "text-accent"}>
      {count >= total ? "✓ Tamamlandı" : `${count}/${total} izlendi`}
    </span>
  );
}

export function EpisodeToggle({
  card,
  season,
  episode,
}: {
  card: Card;
  season: number;
  episode: number;
}) {
  const { watched } = useTracker();
  const k = epKey(season, episode);
  const on = (watched[itemKey(card.type, card.id)] ?? []).includes(k);
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? "İzlenmedi olarak işaretle" : "İzlendi olarak işaretle"}
      onClick={() => setEpisodes(card, [k], !on)}
      className={
        on
          ? "flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-good text-bg"
          : "flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-fg/40 text-fg/70 transition hover:border-fg hover:text-fg classic:border classic:border-line classic:text-muted classic:hover:border-good classic:hover:text-good"
      }
    >
      ✓
    </button>
  );
}

export function SeasonMarkAll({
  card,
  season,
  episodes,
}: {
  card: Card;
  season: number;
  episodes: number[];
}) {
  const { watched } = useTracker();
  const set = new Set(watched[itemKey(card.type, card.id)] ?? []);
  const keys = episodes.map((e) => epKey(season, e));
  if (!keys.length) return null;
  const all = keys.every((k) => set.has(k));
  return (
    <button
      type="button"
      onClick={() => setEpisodes(card, keys, !all, true)}
      className="rounded bg-[rgba(109,109,110,0.7)] px-4 py-2 text-sm font-semibold transition hover:bg-[rgba(109,109,110,0.45)] classic:rounded-full classic:border classic:border-line classic:bg-surface classic:font-normal classic:hover:border-good classic:hover:bg-surface"
    >
      {all ? "Sezonu izlenmedi yap" : "Tüm sezonu izledim"}
    </button>
  );
}
