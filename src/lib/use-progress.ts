"use client";

import { useEffect, useMemo, useState } from "react";
import { loadProgress, type ShowProgress } from "@/lib/progress";
import { parseEpKey, useTracker, type ListItem, type Status } from "@/lib/tracker";

export interface ShowRow {
  item: ListItem;
  progress: ShowProgress;
  /** izlenmemiş ilk yayınlanmış bölüm */
  nextUp: { season: number; episode: number } | null;
  remaining: number;
}

export function showHref(item: Pick<ListItem, "type" | "id">) {
  return `/${item.type}/${item.id}`;
}

export function episodeHref(
  item: Pick<ListItem, "type" | "id">,
  season: number,
  episode: number,
) {
  return `/${item.type}/${item.id}/season/${season}#e${episode}`;
}

/** Takip edilen dizilerin yayın durumunu sunucudan çekip izlenenlerle birleştirir. */
export function useShowProgress(statuses: Status[]) {
  const { list, watched } = useTracker();
  const statusKey = statuses.join(",");
  const items = useMemo(
    () =>
      Object.values(list)
        .filter((i) => i.type !== "movie" && statusKey.split(",").includes(i.status))
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [list, statusKey],
  );
  const keysParam = items
    .map((i) => `${i.type}:${i.id}`)
    .sort()
    .join(",");

  const [data, setData] = useState<{
    keys: string;
    rows: ShowProgress[];
    loading: boolean;
  } | null>(null);
  const current = data?.keys === keysParam ? data : null;
  const loading = Boolean(keysParam) && (!current || current.loading);

  useEffect(() => {
    if (!loading) return;
    const controller = new AbortController();
    const known = current?.rows ?? [];
    const loaded = new Set(known.map((row) => row.key));
    const keys = keysParam.split(",").filter((key) => !loaded.has(key));
    loadProgress(keys, controller.signal).then((batch) => {
      if (!controller.signal.aborted) {
        setData({ keys: keysParam, rows: [...known, ...batch], loading: false });
      }
    });
    return () => controller.abort();
  }, [current, keysParam, loading]);

  const rows: ShowRow[] = useMemo(() => {
    if (!current) return [];
    const byKey = new Map(current.rows.map((r) => [r.key, r]));
    return items.flatMap((item) => {
      const k = `${item.type}:${item.id}`;
      const progress = byKey.get(k);
      if (!progress) return [];
      const seen = new Set(watched[k] ?? []);
      const unwatched = progress.aired.filter((e) => !seen.has(e));
      const first = unwatched[0] ? parseEpKey(unwatched[0]) : null;
      return [{ item, progress, nextUp: first, remaining: unwatched.length }];
    });
  }, [current, items, watched]);

  const retry = () => {
    if (current) setData({ ...current, loading: true });
  };
  return { rows, loading, empty: items.length === 0, missing: items.length - rows.length, retry };
}
