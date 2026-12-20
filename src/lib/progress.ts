export interface ShowProgress {
  key: string;
  aired: string[];
  next: { season: number; episode: number; name: string; date: string } | null;
  /** Son 7 günde yayınlanan son bölüm ("Bu hafta yeni bölüm" rafı). */
  recent?: { season: number; episode: number; date: string } | null;
  status: "running" | "ended";
}

export const MAX_PROGRESS_KEYS = 60;

// Both home designs can request the same set of shows at once.
const pending = new Map<string, Promise<ShowProgress[]>>();

function loadBatch(keys: string[]) {
  const url = `/api/progress?keys=${encodeURIComponent(keys.join(","))}`;
  const current = pending.get(url);
  if (current) return current;
  const request = fetch(url, { signal: AbortSignal.timeout(30_000) })
    .then(async (res): Promise<ShowProgress[]> => {
      if (!res.ok) return [];
      const rows = await res.json();
      return Array.isArray(rows)
        ? rows.filter((row) => keys.includes(row?.key) && Array.isArray(row.aired))
        : [];
    })
    .catch(() => [])
    .finally(() => pending.delete(url));
  pending.set(url, request);
  return request;
}

export async function loadProgress(keys: string[], signal: AbortSignal) {
  const rows: ShowProgress[] = [];
  for (let i = 0; i < keys.length && !signal.aborted; i += MAX_PROGRESS_KEYS) {
    rows.push(...await loadBatch(keys.slice(i, i + MAX_PROGRESS_KEYS)));
  }
  return rows;
}

